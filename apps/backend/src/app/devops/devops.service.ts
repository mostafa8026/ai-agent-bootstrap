import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { spawn } from 'child_process';
import { createReadStream, promises as fs } from 'fs';
import { tmpdir } from 'os';
import { dirname, join, relative } from 'path';
import type { Response } from 'express';
import { Repository } from 'typeorm';
import { Setting } from '../settings/entities/setting.entity';

type StorageStat = {
  key: string;
  label: string;
  path: string;
  bytes: number;
};

type BackupJobStatus = 'queued' | 'running' | 'completed' | 'failed';

type BackupJob = {
  id: string;
  status: BackupJobStatus;
  progress: number;
  message: string;
  error?: string;
  filename: string;
  outputPath: string | null;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  bytes?: number;
  estimatedBytes?: number;
};

export type BackupJobSummary = {
  id: string;
  status: BackupJobStatus;
  progress: number;
  message: string;
  filename: string;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  bytes?: number;
};

export type BackupMaintenanceLog = {
  id: string;
  ranAt: string;
  retentionDays: number;
  scannedFiles: number;
  staleFiles: number;
  deletedFiles: number;
  skippedActiveFiles: number;
  durationMs: number;
  status: 'ok' | 'error';
  message: string;
  errors: string[];
};

export type BackupMaintenanceStatus = {
  retentionDays: number;
  running: boolean;
  lastRunAt: string | null;
  logs: BackupMaintenanceLog[];
};

export type SlowQueryItem = {
  id: string;
  dbId: number | null;
  userId: number | null;
  queryId: string | null;
  query: string;
  calls: number;
  rows: number;
  totalTimeMs: number;
  avgTimeMs: number;
  minTimeMs: number | null;
  maxTimeMs: number | null;
};

export type SlowQueryListResponse = {
  enabled: boolean;
  refreshedAt: string;
  message: string | null;
  items: SlowQueryItem[];
};

export type SlowQueryExecutionPlan = {
  query: string;
  planText: string;
  generatedAt: string;
};

type SlowQueryRawRow = {
  dbId?: string | number | null;
  userId?: string | number | null;
  queryId?: string | number | null;
  query?: string | null;
  calls?: string | number | null;
  rows?: string | number | null;
  totalTimeMs?: string | number | null;
  avgTimeMs?: string | number | null;
  minTimeMs?: string | number | null;
  maxTimeMs?: string | number | null;
};

@Injectable()
export class DevopsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DevopsService.name);
  private readonly backupJobs = new Map<string, BackupJob>();
  private readonly fileBackupJobs = new Map<string, BackupJob>();
  private activeBackupJobId: string | null = null;
  private activeFileBackupJobId: string | null = null;
  private maintenanceTimer?: NodeJS.Timeout;
  private maintenanceRunning = false;
  private readonly maintenanceIntervalMs = 24 * 60 * 60 * 1000;
  private readonly defaultRetentionDays: number;
  private readonly maxMaintenanceLogs = 50;
  private readonly maintenanceRetentionKey = 'devopsBackupStaleDays';
  private readonly maintenanceLogsKey = 'devopsBackupMaintenanceLogs';
  private readonly managedBackupFileMatchers = [
    /^backup-.*\.dump$/i,
    /^files-backup-.*\.zip$/i,
  ];

  constructor(
    private readonly config: ConfigService,
    @InjectRepository(Setting)
    private readonly settingsRepository: Repository<Setting>,
  ) {
    const defaultRetentionRaw = this.config.get<string>('DEVOPS_BACKUP_STALE_DAYS', '7');
    const parsed = Number.parseInt(defaultRetentionRaw ?? '7', 10);
    this.defaultRetentionDays = Number.isFinite(parsed) && parsed > 0 ? parsed : 7;
  }

  onModuleInit() {
    const runDaily = () => {
      void this.runBackupMaintenance();
    };
    runDaily();
    this.maintenanceTimer = setInterval(runDaily, this.maintenanceIntervalMs);
  }

  onModuleDestroy() {
    if (this.maintenanceTimer) {
      clearInterval(this.maintenanceTimer);
      this.maintenanceTimer = undefined;
    }
  }

  async getStorageStats() {
    const cwd = process.cwd();
    const logFile =
      this.config.get<string>('BACKEND_LOG_FILE') ||
      this.config.get<string>('LOG_FILE_PATH') ||
      join(cwd, 'logs', 'backend.log');
    const logDir = dirname(logFile);
    const entries: Array<Omit<StorageStat, 'bytes'>> = [
      {
        key: 'tickets',
        label: 'Ticket attachments',
        path:
          this.config.get<string>('TICKET_ATTACHMENTS_DIR') ||
          join(cwd, 'uploads', 'tickets'),
      },
      {
        key: 'outbound',
        label: 'Outbound attachments',
        path:
          this.config.get<string>('OUTBOUND_ATTACHMENTS_DIR') ||
          join(cwd, 'uploads', 'outbound'),
      },
      {
        key: 'logs',
        label: 'Backend logs',
        path: logDir,
      },
    ];

    const items = await Promise.all(
      entries.map(async (entry) => ({
        ...entry,
        bytes: await this.getPathSize(entry.path),
      })),
    );
    const totalBytes = items.reduce((sum, item) => sum + item.bytes, 0);

    return {
      updatedAt: new Date().toISOString(),
      totalBytes,
      items,
    };
  }

  async getBackupMaintenanceStatus(): Promise<BackupMaintenanceStatus> {
    const retentionDays = await this.getRetentionDays();
    const logs = await this.getMaintenanceLogs();
    return {
      retentionDays,
      running: this.maintenanceRunning,
      lastRunAt: logs[0]?.ranAt ?? null,
      logs,
    };
  }

  async updateBackupMaintenanceRetentionDays(retentionDays: number) {
    const safeDays = this.clampRetentionDays(retentionDays);
    await this.setNumberSetting(this.maintenanceRetentionKey, safeDays);
    return this.getBackupMaintenanceStatus();
  }

  async listSlowQueries(options?: {
    limit?: number;
    minAvgMs?: number;
  }): Promise<SlowQueryListResponse> {
    const refreshedAt = new Date().toISOString();
    const safeLimit = this.clampQueryLimit(options?.limit);
    const safeMinAvgMs = this.clampMinAvgMs(options?.minAvgMs);

    let columns: Set<string>;
    try {
      columns = await this.getPgStatStatementsColumns();
    } catch (error) {
      const message = (error as Error).message || 'Unable to inspect pg_stat_statements.';
      this.logger.warn(`Slow queries are unavailable: ${message}`);
      return {
        enabled: false,
        refreshedAt,
        message: 'Unable to inspect pg_stat_statements.',
        items: [],
      };
    }

    if (!columns.size) {
      return {
        enabled: false,
        refreshedAt,
        message: 'pg_stat_statements extension is not enabled.',
        items: [],
      };
    }

    const totalTimeColumn = columns.has('total_exec_time')
      ? 'total_exec_time'
      : columns.has('total_time')
        ? 'total_time'
        : null;
    const avgTimeColumn = columns.has('mean_exec_time')
      ? 'mean_exec_time'
      : columns.has('mean_time')
        ? 'mean_time'
        : null;
    const minTimeColumn = columns.has('min_exec_time')
      ? 'min_exec_time'
      : columns.has('min_time')
        ? 'min_time'
        : null;
    const maxTimeColumn = columns.has('max_exec_time')
      ? 'max_exec_time'
      : columns.has('max_time')
        ? 'max_time'
        : null;

    if (!totalTimeColumn || !avgTimeColumn || !columns.has('calls')) {
      return {
        enabled: false,
        refreshedAt,
        message:
          'pg_stat_statements is available but missing timing columns on this server version.',
        items: [],
      };
    }

    const queryIdExpr = columns.has('queryid') ? 'queryid::text' : 'NULL::text';
    const dbIdExpr = columns.has('dbid') ? 'dbid::bigint' : 'NULL::bigint';
    const userIdExpr = columns.has('userid') ? 'userid::bigint' : 'NULL::bigint';
    const rowsExpr = columns.has('rows') ? 'rows::double precision' : '0::double precision';
    const minTimeExpr = minTimeColumn
      ? `${minTimeColumn}::double precision`
      : 'NULL::double precision';
    const maxTimeExpr = maxTimeColumn
      ? `${maxTimeColumn}::double precision`
      : 'NULL::double precision';

    const params: number[] = [safeLimit];
    const minAvgCondition = safeMinAvgMs > 0 ? `AND ${avgTimeColumn} >= $2` : '';
    if (safeMinAvgMs > 0) {
      params.push(safeMinAvgMs);
    }

    const rows = (await this.settingsRepository.query(
      `
        SELECT
          ${dbIdExpr} AS "dbId",
          ${userIdExpr} AS "userId",
          ${queryIdExpr} AS "queryId",
          query,
          calls::double precision AS "calls",
          ${rowsExpr} AS "rows",
          ${totalTimeColumn}::double precision AS "totalTimeMs",
          ${avgTimeColumn}::double precision AS "avgTimeMs",
          ${minTimeExpr} AS "minTimeMs",
          ${maxTimeExpr} AS "maxTimeMs"
        FROM pg_stat_statements
        WHERE query IS NOT NULL
          AND btrim(query) <> ''
          AND calls > 0
          AND query NOT ILIKE '%pg_stat_statements%'
          AND query !~* '^\\s*EXPLAIN\\b'
          ${minAvgCondition}
        ORDER BY ${avgTimeColumn} DESC, ${totalTimeColumn} DESC, calls DESC
        LIMIT $1
      `,
      params,
    )) as SlowQueryRawRow[];

    return {
      enabled: true,
      refreshedAt,
      message: null,
      items: rows.map((row) => this.toSlowQueryItem(row)),
    };
  }

  async getSlowQueryExecutionPlan(query: string): Promise<SlowQueryExecutionPlan> {
    const normalizedQuery = this.normalizeQueryForExplain(query);
    const keyword = this.extractLeadingSqlKeyword(normalizedQuery);
    if (
      !keyword ||
      !['select', 'with', 'insert', 'update', 'delete'].includes(keyword)
    ) {
      throw new ConflictException(
        'Only SELECT, WITH, INSERT, UPDATE, and DELETE statements are supported.',
      );
    }

    try {
      const planText = await this.runExplainAndFormat(normalizedQuery);
      return {
        query: normalizedQuery,
        planText,
        generatedAt: new Date().toISOString(),
      };
    } catch (error) {
      const rawMessage = (error as Error).message || 'Unknown error';
      if (!this.isMissingBoundParameterError(rawMessage)) {
        throw new ConflictException(`Execution plan failed: ${rawMessage}`);
      }

      const fallbackQuery =
        this.replacePositionalParametersWithNull(normalizedQuery);
      if (fallbackQuery === normalizedQuery) {
        throw new ConflictException(
          'Execution plan failed because this statement requires bound parameters.',
        );
      }

      try {
        const planText = await this.runExplainAndFormat(fallbackQuery);
        return {
          query: normalizedQuery,
          planText,
          generatedAt: new Date().toISOString(),
        };
      } catch (fallbackError) {
        const fallbackMessage =
          (fallbackError as Error).message || 'Unknown fallback error';
        throw new ConflictException(
          `Execution plan failed: ${fallbackMessage}`,
        );
      }
    }
  }

  async streamDatabaseBackup(res: Response): Promise<void> {
    const host = this.config.get<string>('DB_HOST', 'localhost');
    const port = this.config.get<string>('DB_PORT', '5432');
    const username = this.config.get<string>('DB_USERNAME', 'postgres');
    const password = this.config.get<string>('DB_PASSWORD', 'postgres');
    const database = this.config.get<string>('DB_NAME', 'appdb');
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `backup-${timestamp}.dump`;
    const tempPath = join(tmpdir(), `backup-${randomUUID()}.dump`);

    try {
      await this.generateDatabaseBackup({
        host,
        port,
        username,
        password,
        database,
        outputPath: tempPath,
      });

      const stat = await fs.stat(tempPath);
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Length', String(stat.size));

      await new Promise<void>((resolve, reject) => {
        const fileStream = createReadStream(tempPath);
        let settled = false;
        const settle = (callback: () => void) => {
          if (settled) return;
          settled = true;
          callback();
        };
        fileStream.on('error', (error) => settle(() => reject(error)));
        res.on('error', (error) => settle(() => reject(error)));
        res.on('finish', () => settle(resolve));
        res.on('close', () => {
          if (!res.writableEnded) {
            fileStream.destroy();
          }
          settle(resolve);
        });
        fileStream.pipe(res);
      });
    } catch (error) {
      const message = (error as Error).message ?? 'Backup failed.';
      this.logger.error(message);
      if (!res.headersSent) {
        res.status(500).json({ message: 'Backup failed.' });
      } else if (!res.writableEnded) {
        res.end();
      }
    } finally {
      await fs.unlink(tempPath).catch(() => undefined);
    }
  }

  async startDatabaseBackup(): Promise<BackupJobSummary> {
    await this.cleanupExpiredBackupJobs();
    const active = this.getActiveBackupJob();
    if (active) {
      return this.toBackupJobSummary(active);
    }

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const job: BackupJob = {
      id: randomUUID(),
      status: 'queued',
      progress: 0,
      message: 'Backup request queued.',
      filename: `backup-${timestamp}.dump`,
      outputPath: null,
      createdAt: new Date().toISOString(),
    };
    this.backupJobs.set(job.id, job);
    this.activeBackupJobId = job.id;
    void this.runBackupJob(job.id);
    return this.toBackupJobSummary(job);
  }

  async listDatabaseBackups(limit = 10): Promise<BackupJobSummary[]> {
    await this.cleanupExpiredBackupJobs();
    return this.listBackupJobs(this.backupJobs, limit);
  }

  async getDatabaseBackupStatus(jobId: string): Promise<BackupJobSummary> {
    await this.cleanupExpiredBackupJobs();
    const job = this.backupJobs.get(jobId);
    if (!job) {
      throw new NotFoundException('Backup job not found.');
    }
    return this.toBackupJobSummary(job);
  }

  async downloadDatabaseBackup(jobId: string, res: Response): Promise<void> {
    await this.cleanupExpiredBackupJobs();
    const job = this.backupJobs.get(jobId);
    if (!job) {
      throw new NotFoundException('Backup job not found.');
    }
    if (job.status === 'failed') {
      throw new ConflictException(job.error || 'Backup failed.');
    }
    if (job.status !== 'completed' || !job.outputPath) {
      throw new ConflictException('Backup is not ready yet.');
    }

    const stat = await fs.stat(job.outputPath).catch(() => null);
    if (!stat?.isFile()) {
      job.status = 'failed';
      job.error = 'Backup file is no longer available.';
      job.message = job.error;
      job.finishedAt = new Date().toISOString();
      job.outputPath = null;
      throw new NotFoundException(job.error);
    }

    job.bytes = stat.size;
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${job.filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Length', String(stat.size));
    await this.streamFileToResponse(job.outputPath, res);
  }

  async startImportantFilesBackup(): Promise<BackupJobSummary> {
    await this.cleanupExpiredBackupJobs();
    const active = this.getActiveFileBackupJob();
    if (active) {
      return this.toBackupJobSummary(active);
    }

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const job: BackupJob = {
      id: randomUUID(),
      status: 'queued',
      progress: 0,
      message: 'Files backup request queued.',
      filename: `files-backup-${timestamp}.zip`,
      outputPath: null,
      createdAt: new Date().toISOString(),
    };
    this.fileBackupJobs.set(job.id, job);
    this.activeFileBackupJobId = job.id;
    void this.runImportantFilesBackupJob(job.id);
    return this.toBackupJobSummary(job);
  }

  async listImportantFilesBackups(limit = 10): Promise<BackupJobSummary[]> {
    await this.cleanupExpiredBackupJobs();
    return this.listBackupJobs(this.fileBackupJobs, limit);
  }

  async getImportantFilesBackupStatus(jobId: string): Promise<BackupJobSummary> {
    await this.cleanupExpiredBackupJobs();
    const job = this.fileBackupJobs.get(jobId);
    if (!job) {
      throw new NotFoundException('Files backup job not found.');
    }
    return this.toBackupJobSummary(job);
  }

  async downloadImportantFilesBackup(jobId: string, res: Response): Promise<void> {
    await this.cleanupExpiredBackupJobs();
    const job = this.fileBackupJobs.get(jobId);
    if (!job) {
      throw new NotFoundException('Files backup job not found.');
    }
    if (job.status === 'failed') {
      throw new ConflictException(job.error || 'Files backup failed.');
    }
    if (job.status !== 'completed' || !job.outputPath) {
      throw new ConflictException('Files backup is not ready yet.');
    }

    const stat = await fs.stat(job.outputPath).catch(() => null);
    if (!stat?.isFile()) {
      job.status = 'failed';
      job.error = 'Backup archive is no longer available.';
      job.message = job.error;
      job.finishedAt = new Date().toISOString();
      job.outputPath = null;
      throw new NotFoundException(job.error);
    }

    job.bytes = stat.size;
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${job.filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Length', String(stat.size));
    await this.streamFileToResponse(job.outputPath, res);
  }

  private async generateDatabaseBackup(params: {
    host: string;
    port: string;
    username: string;
    password: string;
    database: string;
    outputPath: string;
  }): Promise<void> {
    const { host, port, username, password, database, outputPath } = params;
    await new Promise<void>((resolve, reject) => {
      const child = spawn(
        'pg_dump',
        [
          '--format=custom',
          '--no-owner',
          '--no-privileges',
          '--host',
          host,
          '--port',
          port,
          '--username',
          username,
          '--file',
          outputPath,
          database,
        ],
        {
          env: {
            ...process.env,
            PGPASSWORD: password ?? '',
          },
        },
      );
      let stderr = '';
      child.stderr.on('data', (chunk) => {
        stderr += chunk.toString();
      });
      child.on('error', (error) => {
        reject(new Error(`Backup failed to start: ${error.message}`));
      });
      child.on('close', (code) => {
        if (code !== 0) {
          reject(
            new Error(
              stderr.trim() || `Backup failed with exit code ${code ?? 'unknown'}.`,
            ),
          );
          return;
        }
        resolve();
      });
    });
  }

  private getActiveBackupJob(): BackupJob | null {
    if (!this.activeBackupJobId) return null;
    const active = this.backupJobs.get(this.activeBackupJobId);
    if (!active) {
      this.activeBackupJobId = null;
      return null;
    }
    if (active.status === 'queued' || active.status === 'running') {
      return active;
    }
    this.activeBackupJobId = null;
    return null;
  }

  private getActiveFileBackupJob(): BackupJob | null {
    if (!this.activeFileBackupJobId) return null;
    const active = this.fileBackupJobs.get(this.activeFileBackupJobId);
    if (!active) {
      this.activeFileBackupJobId = null;
      return null;
    }
    if (active.status === 'queued' || active.status === 'running') {
      return active;
    }
    this.activeFileBackupJobId = null;
    return null;
  }

  private async runBackupJob(jobId: string): Promise<void> {
    const job = this.backupJobs.get(jobId);
    if (!job) return;

    const host = this.config.get<string>('DB_HOST', 'localhost');
    const port = this.config.get<string>('DB_PORT', '5432');
    const username = this.config.get<string>('DB_USERNAME', 'postgres');
    const password = this.config.get<string>('DB_PASSWORD', 'postgres');
    const database = this.config.get<string>('DB_NAME', 'appdb');
    const outputPath = join(tmpdir(), `backup-${job.id}.dump`);
    job.outputPath = outputPath;
    job.status = 'running';
    job.startedAt = new Date().toISOString();
    job.progress = 5;
    job.message = 'Preparing backup...';

    job.estimatedBytes = await this.estimateDatabaseSize({
      host,
      port,
      username,
      password,
      database,
    });

    let progressTimer: NodeJS.Timeout | null = null;
    if (job.estimatedBytes && job.estimatedBytes > 0) {
      progressTimer = setInterval(() => {
        void this.updateBackupJobProgressFromSize(job);
      }, 1000);
    } else {
      progressTimer = setInterval(() => {
        if (job.status !== 'running') return;
        if (job.progress < 90) {
          job.progress = Math.min(90, job.progress + 1);
        }
      }, 1000);
    }

    try {
      job.message = 'Generating backup data...';
      await this.generateDatabaseBackup({
        host,
        port,
        username,
        password,
        database,
        outputPath,
      });
      const stat = await fs.stat(outputPath);
      job.bytes = stat.size;
      job.progress = 100;
      job.status = 'completed';
      job.message = 'Backup is ready for download.';
      job.finishedAt = new Date().toISOString();
    } catch (error) {
      const message = (error as Error).message ?? 'Backup failed.';
      this.logger.error(message);
      job.status = 'failed';
      job.error = message;
      job.message = message;
      job.finishedAt = new Date().toISOString();
      await fs.unlink(outputPath).catch(() => undefined);
      job.outputPath = null;
    } finally {
      if (progressTimer) {
        clearInterval(progressTimer);
      }
      if (this.activeBackupJobId === job.id) {
        this.activeBackupJobId = null;
      }
    }
  }

  private async runImportantFilesBackupJob(jobId: string): Promise<void> {
    const job = this.fileBackupJobs.get(jobId);
    if (!job) return;

    const cwd = process.cwd();
    const uploadsPath =
      this.config.get<string>('UPLOADS_DATA_DIR') || join(cwd, 'uploads');
    const envPath = this.config.get<string>('ENV_FILE_PATH') || join(cwd, '.env');
    const outputPath = join(tmpdir(), `files-backup-${job.id}.zip`);
    job.outputPath = outputPath;
    job.status = 'running';
    job.startedAt = new Date().toISOString();
    job.progress = 5;
    job.message = 'Collecting files for backup...';

    try {
      const zipPlan = await this.buildImportantFilesZipPlan({
        cwd,
        uploadsPath,
        envPath,
      });
      if (!zipPlan.targets.length) {
        throw new Error('No backup targets were found (uploads/.env).');
      }

      if (!zipPlan.hasEnvFile) {
        job.message = '.env not found on server. Backing up uploads only...';
      } else {
        job.message = 'Creating archive...';
      }

      let processedBytes = 0;
      await this.createImportantFilesZip({
        cwd,
        outputPath,
        targets: zipPlan.targets,
        sizeByEntry: zipPlan.sizeByEntry,
        onFileProcessed: (size) => {
          processedBytes += size;
          const total = zipPlan.totalBytes || 1;
          const ratio = Math.min(processedBytes / total, 0.95);
          const progress = Math.max(5, Math.floor(ratio * 100));
          if (progress > job.progress) {
            job.progress = progress;
          }
        },
      });

      const stat = await fs.stat(outputPath);
      job.bytes = stat.size;
      job.progress = 100;
      job.status = 'completed';
      job.message = zipPlan.hasEnvFile
        ? 'Files backup is ready for download.'
        : 'Files backup is ready (uploads only, .env not found).';
      job.finishedAt = new Date().toISOString();
    } catch (error) {
      const message = (error as Error).message ?? 'Files backup failed.';
      this.logger.error(message);
      job.status = 'failed';
      job.error = message;
      job.message = message;
      job.finishedAt = new Date().toISOString();
      await fs.unlink(outputPath).catch(() => undefined);
      job.outputPath = null;
    } finally {
      if (this.activeFileBackupJobId === job.id) {
        this.activeFileBackupJobId = null;
      }
    }
  }

  private async updateBackupJobProgressFromSize(job: BackupJob): Promise<void> {
    if (job.status !== 'running' || !job.outputPath || !job.estimatedBytes) return;
    const stat = await fs.stat(job.outputPath).catch(() => null);
    if (!stat?.isFile()) return;
    job.bytes = stat.size;
    const ratio = Math.min(stat.size / job.estimatedBytes, 0.95);
    const nextProgress = Math.max(5, Math.floor(ratio * 100));
    if (nextProgress > job.progress) {
      job.progress = nextProgress;
    }
  }

  private async estimateDatabaseSize(params: {
    host: string;
    port: string;
    username: string;
    password: string;
    database: string;
  }): Promise<number | undefined> {
    const { host, port, username, password, database } = params;
    const safeDatabase = database.replace(/'/g, "''");
    return await new Promise<number | undefined>((resolve) => {
      const child = spawn(
        'psql',
        [
          '--host',
          host,
          '--port',
          port,
          '--username',
          username,
          '--dbname',
          database,
          '--no-align',
          '--tuples-only',
          '--command',
          `SELECT pg_database_size('${safeDatabase}');`,
        ],
        {
          env: {
            ...process.env,
            PGPASSWORD: password ?? '',
          },
        },
      );
      let stdout = '';
      child.stdout.on('data', (chunk) => {
        stdout += chunk.toString();
      });
      child.on('error', () => resolve(undefined));
      child.on('close', (code) => {
        if (code !== 0) {
          resolve(undefined);
          return;
        }
        const parsed = Number(stdout.trim().split(/\s+/)[0]);
        if (!Number.isFinite(parsed) || parsed <= 0) {
          resolve(undefined);
          return;
        }
        resolve(parsed);
      });
    });
  }

  private async buildImportantFilesZipPlan(params: {
    cwd: string;
    uploadsPath: string;
    envPath: string;
  }): Promise<{
    targets: string[];
    sizeByEntry: Map<string, number>;
    totalBytes: number;
    hasEnvFile: boolean;
  }> {
    const { cwd, uploadsPath, envPath } = params;
    const sizeByEntry = new Map<string, number>();
    const targets: string[] = [];
    let totalBytes = 0;

    if (await this.pathExists(uploadsPath)) {
      const uploadsTarget = this.getRelativeTargetPath(cwd, uploadsPath);
      targets.push(uploadsTarget);
      const uploadsEntries = await this.collectFileEntries(uploadsPath, uploadsTarget);
      for (const entry of uploadsEntries) {
        totalBytes += entry.bytes;
        sizeByEntry.set(entry.entry, entry.bytes);
      }
    }

    let hasEnvFile = false;
    if (await this.pathExists(envPath)) {
      const envTarget = this.getRelativeTargetPath(cwd, envPath);
      targets.push(envTarget);
      const envEntries = await this.collectFileEntries(envPath, envTarget);
      for (const entry of envEntries) {
        totalBytes += entry.bytes;
        sizeByEntry.set(entry.entry, entry.bytes);
      }
      hasEnvFile = true;
    }

    return { targets, sizeByEntry, totalBytes, hasEnvFile };
  }

  private async createImportantFilesZip(params: {
    cwd: string;
    outputPath: string;
    targets: string[];
    sizeByEntry: Map<string, number>;
    onFileProcessed: (bytes: number) => void;
  }): Promise<void> {
    const { cwd, outputPath, targets, sizeByEntry, onFileProcessed } = params;
    await new Promise<void>((resolve, reject) => {
      const child = spawn('zip', ['-r', outputPath, ...targets], {
        cwd,
      });
      let stderr = '';
      let stdoutBuffer = '';
      const processedEntries = new Set<string>();

      const handleLine = (raw: string) => {
        const line = raw.trim();
        if (!line) return;
        const match = line.match(/adding:\s+(.+?)\s+\(/i);
        if (!match?.[1]) return;
        const entry = match[1].trim().replace(/\\/g, '/');
        if (processedEntries.has(entry)) return;
        const bytes = sizeByEntry.get(entry);
        if (!Number.isFinite(bytes) || !bytes || bytes <= 0) return;
        processedEntries.add(entry);
        onFileProcessed(bytes);
      };

      const consumeOutput = (chunk: Buffer | string) => {
        stdoutBuffer += chunk.toString();
        let newlineIndex = stdoutBuffer.indexOf('\n');
        while (newlineIndex >= 0) {
          const line = stdoutBuffer.slice(0, newlineIndex);
          handleLine(line);
          stdoutBuffer = stdoutBuffer.slice(newlineIndex + 1);
          newlineIndex = stdoutBuffer.indexOf('\n');
        }
      };

      child.stdout.on('data', consumeOutput);
      child.stderr.on('data', (chunk) => {
        stderr += chunk.toString();
      });
      child.on('error', (error) => {
        reject(new Error(`Zip command failed to start: ${error.message}`));
      });
      child.on('close', (code) => {
        if (stdoutBuffer.trim()) {
          handleLine(stdoutBuffer);
        }
        if (code !== 0) {
          reject(
            new Error(stderr.trim() || `Zip command failed with exit code ${code}.`),
          );
          return;
        }
        resolve();
      });
    });
  }

  private async collectFileEntries(
    fullPath: string,
    entryPath: string,
  ): Promise<Array<{ entry: string; bytes: number }>> {
    const stat = await fs.lstat(fullPath);
    if (stat.isSymbolicLink()) {
      return [];
    }
    if (stat.isFile()) {
      return [{ entry: entryPath.replace(/\\/g, '/'), bytes: stat.size }];
    }
    if (!stat.isDirectory()) {
      return [];
    }
    const entries = await fs.readdir(fullPath, { withFileTypes: true });
    const nested = await Promise.all(
      entries.map((entry) =>
        this.collectFileEntries(
          join(fullPath, entry.name),
          join(entryPath, entry.name),
        ),
      ),
    );
    return nested.flat();
  }

  private getRelativeTargetPath(cwd: string, path: string): string {
    const rel = relative(cwd, path);
    if (!rel || rel.startsWith('..') || rel.includes(':')) {
      throw new Error(`Backup path is outside the backend working directory: ${path}`);
    }
    return rel.replace(/\\/g, '/');
  }

  private async pathExists(path: string): Promise<boolean> {
    try {
      await fs.access(path);
      return true;
    } catch {
      return false;
    }
  }

  private async runBackupMaintenance(): Promise<void> {
    if (this.maintenanceRunning) {
      return;
    }
    this.maintenanceRunning = true;
    const startedAt = Date.now();
    const ranAt = new Date().toISOString();
    const errors: string[] = [];
    let retentionDays = this.defaultRetentionDays;
    let scannedFiles = 0;
    let staleFiles = 0;
    let deletedFiles = 0;
    let skippedActiveFiles = 0;

    try {
      try {
        retentionDays = await this.getRetentionDays();
        const cutoffTs = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
        const backupCandidates = await this.listManagedBackupFiles();
        scannedFiles = backupCandidates.length;
        const activePaths = this.getActiveBackupOutputPaths();

        for (const candidate of backupCandidates) {
          const stat = await fs.stat(candidate.path).catch(() => null);
          if (!stat?.isFile()) continue;
          if (stat.mtimeMs >= cutoffTs) continue;
          staleFiles += 1;
          if (activePaths.has(candidate.path)) {
            skippedActiveFiles += 1;
            continue;
          }
          try {
            await fs.unlink(candidate.path);
            deletedFiles += 1;
          } catch (error) {
            errors.push(
              `Failed to delete ${candidate.name}: ${(error as Error).message}`,
            );
          }
        }

        await this.cleanupExpiredBackupJobs(retentionDays);
      } catch (error) {
        errors.push((error as Error).message ?? 'Maintenance failed');
      }

      const durationMs = Date.now() - startedAt;
      const logEntry: BackupMaintenanceLog = {
        id: randomUUID(),
        ranAt,
        retentionDays,
        scannedFiles,
        staleFiles,
        deletedFiles,
        skippedActiveFiles,
        durationMs,
        status: errors.length ? 'error' : 'ok',
        message: errors.length
          ? 'Backup maintenance completed with errors.'
          : 'Backup maintenance completed successfully.',
        errors,
      };

      try {
        await this.appendMaintenanceLog(logEntry);
      } catch (error) {
        this.logger.warn(
          `Failed to save backup maintenance log: ${(error as Error).message}`,
        );
      }
      if (errors.length) {
        this.logger.warn(
          `Backup maintenance finished with errors: ${errors.join(' | ')}`,
        );
      } else {
        this.logger.log(
          `Backup maintenance finished: deleted=${deletedFiles}, stale=${staleFiles}, scanned=${scannedFiles}, retentionDays=${retentionDays}.`,
        );
      }
    } finally {
      this.maintenanceRunning = false;
    }
  }

  private async listManagedBackupFiles(): Promise<Array<{ name: string; path: string }>> {
    const dir = tmpdir();
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    return entries
      .filter((entry) => {
        if (!entry.isFile()) return false;
        return this.managedBackupFileMatchers.some((pattern) =>
          pattern.test(entry.name),
        );
      })
      .map((entry) => ({
        name: entry.name,
        path: join(dir, entry.name),
      }));
  }

  private getActiveBackupOutputPaths(): Set<string> {
    const paths = new Set<string>();
    for (const job of this.backupJobs.values()) {
      if (
        (job.status === 'queued' || job.status === 'running') &&
        job.outputPath
      ) {
        paths.add(job.outputPath);
      }
    }
    for (const job of this.fileBackupJobs.values()) {
      if (
        (job.status === 'queued' || job.status === 'running') &&
        job.outputPath
      ) {
        paths.add(job.outputPath);
      }
    }
    return paths;
  }

  private async getRetentionDays(): Promise<number> {
    const saved = await this.getNumberSetting(
      this.maintenanceRetentionKey,
      this.defaultRetentionDays,
    );
    return this.clampRetentionDays(saved);
  }

  private clampRetentionDays(value: number): number {
    const parsed = Number.parseInt(String(value), 10);
    if (!Number.isFinite(parsed)) return this.defaultRetentionDays;
    return Math.min(365, Math.max(1, parsed));
  }

  private async getMaintenanceLogs(): Promise<BackupMaintenanceLog[]> {
    const logs = await this.getJsonSetting<BackupMaintenanceLog[]>(
      this.maintenanceLogsKey,
      [],
    );
    if (!Array.isArray(logs)) return [];
    return logs
      .filter((entry) => entry && typeof entry === 'object')
      .sort((a, b) => {
        const aTimestamp = Date.parse(a?.ranAt ?? '');
        const bTimestamp = Date.parse(b?.ranAt ?? '');
        const aValue = Number.isFinite(aTimestamp) ? aTimestamp : 0;
        const bValue = Number.isFinite(bTimestamp) ? bTimestamp : 0;
        return bValue - aValue;
      })
      .slice(0, this.maxMaintenanceLogs);
  }

  private async appendMaintenanceLog(entry: BackupMaintenanceLog): Promise<void> {
    const current = await this.getMaintenanceLogs();
    const next = [entry, ...current].slice(0, this.maxMaintenanceLogs);
    await this.setJsonSetting(this.maintenanceLogsKey, next);
  }

  private async getNumberSetting(key: string, fallback: number): Promise<number> {
    const setting = await this.settingsRepository.findOne({ where: { key } });
    const value = setting?.value?.value;
    return typeof value === 'number' ? value : fallback;
  }

  private async setNumberSetting(key: string, value: number): Promise<void> {
    let setting = await this.settingsRepository.findOne({ where: { key } });
    if (!setting) {
      setting = this.settingsRepository.create({ key, value: { value } });
    } else {
      setting.value = { value };
    }
    await this.settingsRepository.save(setting);
  }

  private async getJsonSetting<T>(key: string, fallback: T): Promise<T> {
    const setting = await this.settingsRepository.findOne({ where: { key } });
    const value = setting?.value?.value;
    if (value === undefined || value === null) {
      return fallback;
    }
    return value as T;
  }

  private async setJsonSetting<T>(key: string, value: T): Promise<void> {
    let setting = await this.settingsRepository.findOne({ where: { key } });
    if (!setting) {
      setting = this.settingsRepository.create({ key, value: { value } });
    } else {
      setting.value = { value } as Record<string, unknown>;
    }
    await this.settingsRepository.save(setting);
  }

  private toBackupJobSummary(job: BackupJob): BackupJobSummary {
    return {
      id: job.id,
      status: job.status,
      progress: job.progress,
      message: job.message,
      filename: job.filename,
      createdAt: job.createdAt,
      startedAt: job.startedAt,
      finishedAt: job.finishedAt,
      bytes: job.bytes,
    };
  }

  private listBackupJobs(jobs: Map<string, BackupJob>, limit: number): BackupJobSummary[] {
    const safeLimit = Math.min(100, Math.max(1, Number.parseInt(String(limit), 10) || 10));
    return [...jobs.values()]
      .sort((a, b) => {
        const bTs = this.getBackupJobSortTs(b);
        const aTs = this.getBackupJobSortTs(a);
        if (bTs !== aTs) return bTs - aTs;
        return b.id.localeCompare(a.id);
      })
      .slice(0, safeLimit)
      .map((job) => this.toBackupJobSummary(job));
  }

  private getBackupJobSortTs(job: BackupJob): number {
    const createdTs = Date.parse(job.createdAt);
    if (Number.isFinite(createdTs)) return createdTs;
    const startedTs = Date.parse(job.startedAt ?? '');
    if (Number.isFinite(startedTs)) return startedTs;
    const finishedTs = Date.parse(job.finishedAt ?? '');
    if (Number.isFinite(finishedTs)) return finishedTs;
    return 0;
  }

  private async cleanupExpiredBackupJobs(retentionDays?: number): Promise<void> {
    const days = retentionDays ?? (await this.getRetentionDays());
    const retentionMs = days * 24 * 60 * 60 * 1000;
    await this.cleanupExpiredBackupJobsForMap(this.backupJobs, retentionMs, (jobId) => {
      if (this.activeBackupJobId === jobId) {
        this.activeBackupJobId = null;
      }
    });
    await this.cleanupExpiredBackupJobsForMap(
      this.fileBackupJobs,
      retentionMs,
      (jobId) => {
        if (this.activeFileBackupJobId === jobId) {
          this.activeFileBackupJobId = null;
        }
      },
    );
  }

  private async cleanupExpiredBackupJobsForMap(
    jobs: Map<string, BackupJob>,
    retentionMs: number,
    clearActive: (jobId: string) => void,
  ): Promise<void> {
    const now = Date.now();
    const removable: string[] = [];
    const unlinkTargets: string[] = [];
    for (const [jobId, job] of jobs.entries()) {
      if (job.status === 'queued' || job.status === 'running') continue;
      const referenceTime = Date.parse(job.finishedAt || job.createdAt);
      if (!Number.isFinite(referenceTime)) continue;
      if (now - referenceTime < retentionMs) continue;
      removable.push(jobId);
      if (job.outputPath) {
        unlinkTargets.push(job.outputPath);
      }
    }
    if (!removable.length) return;
    await Promise.all(
      unlinkTargets.map((target) => fs.unlink(target).catch(() => undefined)),
    );
    for (const jobId of removable) {
      jobs.delete(jobId);
      clearActive(jobId);
    }
  }

  private async getPgStatStatementsColumns(): Promise<Set<string>> {
    const rows = (await this.settingsRepository.query(
      `
        SELECT column_name
        FROM information_schema.columns
        WHERE table_name = 'pg_stat_statements'
      `,
    )) as Array<{ column_name?: string }>;
    return new Set(
      rows
        .map((row) => String(row.column_name ?? '').toLowerCase().trim())
        .filter((value) => value.length > 0),
    );
  }

  private clampQueryLimit(value?: number): number {
    const parsed = Number.parseInt(String(value ?? 25), 10);
    if (!Number.isFinite(parsed)) return 25;
    return Math.min(100, Math.max(1, parsed));
  }

  private clampMinAvgMs(value?: number): number {
    if (value === undefined || value === null) return 0;
    const parsed = Number.parseFloat(String(value));
    if (!Number.isFinite(parsed) || parsed <= 0) return 0;
    return Math.min(60 * 60 * 1000, parsed);
  }

  private toSlowQueryItem(row: SlowQueryRawRow): SlowQueryItem {
    const queryId = row.queryId === null || row.queryId === undefined ? null : String(row.queryId);
    const dbId = this.toNullableInteger(row.dbId);
    const userId = this.toNullableInteger(row.userId);
    const query = String(row.query ?? '').trim();
    return {
      id: [queryId ?? 'query', dbId ?? 'db', userId ?? 'user', query.slice(0, 64)].join(':'),
      dbId,
      userId,
      queryId,
      query,
      calls: this.toNumber(row.calls),
      rows: this.toNumber(row.rows),
      totalTimeMs: this.toNumber(row.totalTimeMs),
      avgTimeMs: this.toNumber(row.avgTimeMs),
      minTimeMs: this.toNullableNumber(row.minTimeMs),
      maxTimeMs: this.toNullableNumber(row.maxTimeMs),
    };
  }

  private toNumber(value: unknown): number {
    const parsed =
      typeof value === 'number'
        ? value
        : typeof value === 'string'
          ? Number.parseFloat(value)
          : Number.NaN;
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    return parsed;
  }

  private toNullableNumber(value: unknown): number | null {
    const parsed =
      typeof value === 'number'
        ? value
        : typeof value === 'string'
          ? Number.parseFloat(value)
          : Number.NaN;
    if (!Number.isFinite(parsed) || parsed < 0) return null;
    return parsed;
  }

  private toNullableInteger(value: unknown): number | null {
    const parsed =
      typeof value === 'number'
        ? value
        : typeof value === 'string'
          ? Number.parseInt(value, 10)
          : Number.NaN;
    if (!Number.isFinite(parsed)) return null;
    return parsed;
  }

  private normalizeQueryForExplain(value: string): string {
    const trimmed = String(value ?? '').trim().replace(/\u0000/g, '');
    const withoutTrailingSemicolon = trimmed.replace(/;+\s*$/, '');
    if (!withoutTrailingSemicolon) {
      throw new ConflictException('Query text is empty.');
    }
    if (withoutTrailingSemicolon.includes(';')) {
      throw new ConflictException(
        'Only one SQL statement can be explained at a time.',
      );
    }
    return withoutTrailingSemicolon;
  }

  private extractLeadingSqlKeyword(sql: string): string | null {
    const withoutBlockComments = sql.replace(/\/\*[\s\S]*?\*\//g, ' ');
    const withoutLineComments = withoutBlockComments.replace(/--[^\r\n]*/g, ' ');
    const match = withoutLineComments.match(/^\s*(?:\(+\s*)*([a-zA-Z]+)/);
    if (!match?.[1]) return null;
    return match[1].toLowerCase();
  }

  private readQueryPlanLine(row: Record<string, unknown>): string {
    if (typeof row['QUERY PLAN'] === 'string') return row['QUERY PLAN'];
    if (typeof row.query_plan === 'string') return row.query_plan;
    const firstValue = Object.values(row)[0];
    if (firstValue === undefined || firstValue === null) return '';
    return String(firstValue);
  }

  private async runExplainAndFormat(query: string): Promise<string> {
    const explainSql = `EXPLAIN (FORMAT TEXT) ${query}`;
    const rows = (await this.settingsRepository.query(explainSql)) as Array<
      Record<string, unknown>
    >;
    const lines = rows
      .map((row) => this.readQueryPlanLine(row))
      .filter((line) => line.length > 0);
    return lines.join('\n') || 'No plan output was returned.';
  }

  private isMissingBoundParameterError(message: string): boolean {
    return /there is no parameter \$\d+/i.test(message);
  }

  private replacePositionalParametersWithNull(sql: string): string {
    let result = '';
    let index = 0;
    let state:
      | 'normal'
      | 'singleQuote'
      | 'doubleQuote'
      | 'lineComment'
      | 'blockComment'
      | 'dollarQuote' = 'normal';
    let dollarTag = '';

    const startsDollarQuote = (input: string): string | null => {
      const match = input.match(/^\$[A-Za-z_][A-Za-z0-9_]*\$/);
      if (match?.[0]) return match[0];
      if (input.startsWith('$$')) return '$$';
      return null;
    };

    while (index < sql.length) {
      const char = sql[index];
      const next = sql[index + 1] ?? '';

      if (state === 'normal') {
        if (char === "'") {
          result += char;
          index += 1;
          state = 'singleQuote';
          continue;
        }
        if (char === '"') {
          result += char;
          index += 1;
          state = 'doubleQuote';
          continue;
        }
        if (char === '-' && next === '-') {
          result += '--';
          index += 2;
          state = 'lineComment';
          continue;
        }
        if (char === '/' && next === '*') {
          result += '/*';
          index += 2;
          state = 'blockComment';
          continue;
        }
        if (char === '$') {
          const remaining = sql.slice(index);
          const dollarQuoteTag = startsDollarQuote(remaining);
          if (dollarQuoteTag) {
            result += dollarQuoteTag;
            index += dollarQuoteTag.length;
            state = 'dollarQuote';
            dollarTag = dollarQuoteTag;
            continue;
          }
          const parameterMatch = remaining.match(/^\$([1-9][0-9]*)\b/);
          if (parameterMatch?.[0]) {
            result += 'NULL';
            index += parameterMatch[0].length;
            continue;
          }
        }
        result += char;
        index += 1;
        continue;
      }

      if (state === 'singleQuote') {
        result += char;
        index += 1;
        if (char === "'") {
          if (next === "'") {
            result += next;
            index += 1;
          } else {
            state = 'normal';
          }
        }
        continue;
      }

      if (state === 'doubleQuote') {
        result += char;
        index += 1;
        if (char === '"') {
          if (next === '"') {
            result += next;
            index += 1;
          } else {
            state = 'normal';
          }
        }
        continue;
      }

      if (state === 'lineComment') {
        result += char;
        index += 1;
        if (char === '\n') {
          state = 'normal';
        }
        continue;
      }

      if (state === 'blockComment') {
        if (char === '*' && next === '/') {
          result += '*/';
          index += 2;
          state = 'normal';
        } else {
          result += char;
          index += 1;
        }
        continue;
      }

      if (state === 'dollarQuote') {
        if (dollarTag && sql.startsWith(dollarTag, index)) {
          result += dollarTag;
          index += dollarTag.length;
          state = 'normal';
          dollarTag = '';
        } else {
          result += char;
          index += 1;
        }
      }
    }

    return result;
  }

  private async streamFileToResponse(path: string, res: Response): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const fileStream = createReadStream(path);
      let settled = false;
      const settle = (callback: () => void) => {
        if (settled) return;
        settled = true;
        callback();
      };
      fileStream.on('error', (error) => settle(() => reject(error)));
      res.on('error', (error) => settle(() => reject(error)));
      res.on('finish', () => settle(resolve));
      res.on('close', () => {
        if (!res.writableEnded) {
          fileStream.destroy();
        }
        settle(resolve);
      });
      fileStream.pipe(res);
    });
  }

  private async getPathSize(path: string): Promise<number> {
    try {
      const stat = await fs.lstat(path);
      if (stat.isSymbolicLink()) {
        return 0;
      }
      if (stat.isFile()) {
        return stat.size;
      }
      if (!stat.isDirectory()) {
        return 0;
      }
      const entries = await fs.readdir(path, { withFileTypes: true });
      const sizes = await Promise.all(
        entries.map((entry) => this.getPathSize(join(path, entry.name))),
      );
      return sizes.reduce((sum, size) => sum + size, 0);
    } catch {
      return 0;
    }
  }
}
