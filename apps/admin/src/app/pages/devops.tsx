import {
  Alert,
  Box,
  Button,
  Chip,
  type ChipProps,
  CircularProgress,
  Divider,
  LinearProgress,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthProvider';
import { API_BASE } from '../shared/api';
import { useAuthorizedFetch } from '../auth/useAuthorizedFetch';

type StorageItem = {
  key: string;
  label: string;
  path: string;
  bytes: number;
};

type StorageStats = {
  updatedAt: string;
  totalBytes: number;
  items: StorageItem[];
};

type HealthDependency = {
  key: string;
  label: string;
  status?: string;
  healthy?: boolean;
  target?: string;
  message?: string;
};

type SystemHealth = {
  status?: string;
  checkedAt?: string;
  dependencies?: HealthDependency[];
  backendUrl?: string;
};

type HealthStatusKey = 'ok' | 'degraded' | 'down' | 'up' | 'unknown';

type BackupJobStatus = 'queued' | 'running' | 'completed' | 'failed';

type BackupJob = {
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

type BackupMaintenanceLog = {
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

type BackupMaintenanceStatus = {
  retentionDays: number;
  running: boolean;
  lastRunAt: string | null;
  logs: BackupMaintenanceLog[];
};

function formatBytes(value: number) {
  if (!Number.isFinite(value) || value <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1);
  const num = value / 1024 ** index;
  const rounded = index === 0 ? Math.round(num) : Math.round(num * 10) / 10;
  return `${rounded} ${units[index]}`;
}

function normalizeHealthStatus(
  value?: string | null,
  fallbackHealthy?: boolean,
): HealthStatusKey {
  const normalized = value?.toLowerCase().trim();
  if (normalized === 'ok' || normalized === 'healthy') return 'ok';
  if (normalized === 'degraded' || normalized === 'warning') return 'degraded';
  if (normalized === 'down' || normalized === 'error' || normalized === 'unhealthy') return 'down';
  if (normalized === 'up') return 'up';
  if (fallbackHealthy === true) return 'up';
  if (fallbackHealthy === false) return 'down';
  return 'unknown';
}

function healthStatusColor(status: HealthStatusKey): ChipProps['color'] {
  if (status === 'ok' || status === 'up') return 'success';
  if (status === 'degraded') return 'warning';
  if (status === 'down') return 'error';
  return 'default';
}

function isBackupJobActive(status: BackupJobStatus): boolean {
  return status === 'queued' || status === 'running';
}

function backupJobStatusColor(status: BackupJobStatus): ChipProps['color'] {
  if (status === 'completed') return 'success';
  if (status === 'failed') return 'error';
  if (status === 'running') return 'warning';
  return 'default';
}

function toSortableTimestamp(value?: string): number {
  const parsed = Date.parse(value ?? '');
  return Number.isFinite(parsed) ? parsed : 0;
}

function pickLatestBackupJob(current: BackupJob | null, latestEntries: BackupJob[]): BackupJob | null {
  const latestEntry = latestEntries[0] ?? null;
  if (!current) return latestEntry;
  if (!latestEntry) return current;
  return toSortableTimestamp(current.createdAt) >= toSortableTimestamp(latestEntry.createdAt)
    ? current
    : latestEntry;
}

function decodeBase64Url(value: string): string {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padLength = (4 - (base64.length % 4)) % 4;
  return window.atob(base64.padEnd(base64.length + padLength, '='));
}

function tokenExpiresSoon(token: string, thresholdMs = 60_000): boolean {
  try {
    const segments = token.split('.');
    if (segments.length < 2) return false;
    const payloadRaw = decodeBase64Url(segments[1]);
    const payload = JSON.parse(payloadRaw) as { exp?: number };
    if (!payload.exp || !Number.isFinite(payload.exp)) return false;
    return payload.exp * 1000 <= Date.now() + thresholdMs;
  } catch {
    return false;
  }
}

function DevopsPage() {
  const { t } = useTranslation();
  const { token, refresh } = useAuth();
  const apiFetch = useAuthorizedFetch();
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [loadingHealth, setLoadingHealth] = useState(false);
  const [stats, setStats] = useState<StorageStats | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [dbBackupRunning, setDbBackupRunning] = useState(false);
  const [dbBackupJob, setDbBackupJob] = useState<BackupJob | null>(null);
  const [dbBackups, setDbBackups] = useState<BackupJob[]>([]);
  const [loadingDbBackups, setLoadingDbBackups] = useState(false);
  const [downloadedDbBackupJobId, setDownloadedDbBackupJobId] = useState<string | null>(null);
  const [filesBackupRunning, setFilesBackupRunning] = useState(false);
  const [filesBackupJob, setFilesBackupJob] = useState<BackupJob | null>(null);
  const [filesBackups, setFilesBackups] = useState<BackupJob[]>([]);
  const [loadingFilesBackups, setLoadingFilesBackups] = useState(false);
  const [downloadedFilesBackupJobId, setDownloadedFilesBackupJobId] = useState<string | null>(
    null,
  );
  const [maintenance, setMaintenance] = useState<BackupMaintenanceStatus | null>(null);
  const [loadingMaintenance, setLoadingMaintenance] = useState(false);
  const [savingMaintenance, setSavingMaintenance] = useState(false);
  const [retentionDaysInput, setRetentionDaysInput] = useState('7');
  const [error, setError] = useState<string | null>(null);

  const loadHealth = useCallback(async () => {
    setLoadingHealth(true);
    setError(null);
    try {
      const response = await apiFetch(`${API_BASE}/health`);
      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || `Status ${response.status}`);
      }
      const body = (await response.json()) as SystemHealth;
      setHealth(body ?? null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoadingHealth(false);
    }
  }, [apiFetch]);

  const loadStats = useCallback(async () => {
    setLoadingStats(true);
    setError(null);
    try {
      const response = await apiFetch(`${API_BASE}/devops/storage-stats`);
      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || `Status ${response.status}`);
      }
      const body = (await response.json()) as StorageStats;
      setStats(body ?? null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoadingStats(false);
    }
  }, [apiFetch]);

  const loadDbBackups = useCallback(
    async (options?: { silent?: boolean }) => {
      const silent = options?.silent === true;
      if (!silent) {
        setLoadingDbBackups(true);
        setError(null);
      }
      try {
        const response = await apiFetch(`${API_BASE}/devops/db/backups`);
        if (!response.ok) {
          const text = await response.text();
          throw new Error(text || `Status ${response.status}`);
        }
        const body = (await response.json()) as BackupJob[];
        setDbBackups(Array.isArray(body) ? body : []);
      } catch (err) {
        if (!silent) {
          setError((err as Error).message);
        }
      } finally {
        if (!silent) {
          setLoadingDbBackups(false);
        }
      }
    },
    [apiFetch],
  );

  const loadFilesBackups = useCallback(
    async (options?: { silent?: boolean }) => {
      const silent = options?.silent === true;
      if (!silent) {
        setLoadingFilesBackups(true);
        setError(null);
      }
      try {
        const response = await apiFetch(`${API_BASE}/devops/files/backups`);
        if (!response.ok) {
          const text = await response.text();
          throw new Error(text || `Status ${response.status}`);
        }
        const body = (await response.json()) as BackupJob[];
        setFilesBackups(Array.isArray(body) ? body : []);
      } catch (err) {
        if (!silent) {
          setError((err as Error).message);
        }
      } finally {
        if (!silent) {
          setLoadingFilesBackups(false);
        }
      }
    },
    [apiFetch],
  );

  const loadMaintenance = useCallback(async () => {
    setLoadingMaintenance(true);
    setError(null);
    try {
      const response = await apiFetch(`${API_BASE}/devops/backup-maintenance`);
      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || `Status ${response.status}`);
      }
      const body = (await response.json()) as BackupMaintenanceStatus;
      setMaintenance(body ?? null);
      if (body?.retentionDays) {
        setRetentionDaysInput(String(body.retentionDays));
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoadingMaintenance(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadHealth();
    void loadStats();
    void loadDbBackups();
    void loadFilesBackups();
    void loadMaintenance();
  }, [loadDbBackups, loadFilesBackups, loadHealth, loadMaintenance, loadStats]);

  useEffect(() => {
    if (!maintenance?.running) return;
    const timer = window.setInterval(() => {
      void loadMaintenance();
    }, 3000);
    return () => {
      window.clearInterval(timer);
    };
  }, [loadMaintenance, maintenance?.running]);

  useEffect(() => {
    const hasActiveBackups =
      dbBackupRunning ||
      filesBackupRunning ||
      dbBackups.some((entry) => isBackupJobActive(entry.status)) ||
      filesBackups.some((entry) => isBackupJobActive(entry.status));
    if (!hasActiveBackups) return;
    const timer = window.setInterval(() => {
      void loadDbBackups({ silent: true });
      void loadFilesBackups({ silent: true });
    }, 1500);
    return () => {
      window.clearInterval(timer);
    };
  }, [
    dbBackupRunning,
    dbBackups,
    filesBackupRunning,
    filesBackups,
    loadDbBackups,
    loadFilesBackups,
  ]);

  const triggerAuthenticatedDownload = useCallback(
    async (path: string) => {
      let accessToken = token;
      if (!accessToken || tokenExpiresSoon(accessToken)) {
        const refreshedToken = await refresh();
        accessToken = refreshedToken ?? accessToken;
      }
      if (!accessToken) {
        throw new Error('Unauthorized');
      }
      const url = new URL(path, window.location.origin);
      url.searchParams.set('access_token', accessToken);
      const anchor = document.createElement('a');
      anchor.href = url.toString();
      anchor.rel = 'noopener';
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
    },
    [refresh, token],
  );

  const handleDatabaseBackup = useCallback(async () => {
    setDbBackupRunning(true);
    setError(null);
    setDownloadedDbBackupJobId(null);
    try {
      const response = await apiFetch(`${API_BASE}/devops/db/backup`, { method: 'POST' });
      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || `Status ${response.status}`);
      }
      const body = (await response.json()) as BackupJob;
      setDbBackupJob(body ?? null);
      void loadDbBackups({ silent: true });
      if (!body || body.status === 'failed') {
        setDbBackupRunning(false);
      }
    } catch (err) {
      setError((err as Error).message);
      setDbBackupRunning(false);
    }
  }, [apiFetch, loadDbBackups]);

  const handleFilesBackup = useCallback(async () => {
    setFilesBackupRunning(true);
    setError(null);
    setDownloadedFilesBackupJobId(null);
    try {
      const response = await apiFetch(`${API_BASE}/devops/files/backup`, {
        method: 'POST',
      });
      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || `Status ${response.status}`);
      }
      const body = (await response.json()) as BackupJob;
      setFilesBackupJob(body ?? null);
      void loadFilesBackups({ silent: true });
      if (!body || body.status === 'failed') {
        setFilesBackupRunning(false);
      }
    } catch (err) {
      setError((err as Error).message);
      setFilesBackupRunning(false);
    }
  }, [apiFetch, loadFilesBackups]);

  const handleSaveMaintenance = useCallback(async () => {
    const parsed = Number.parseInt(retentionDaysInput, 10);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 365) {
      setError(t('devops.maintenance.validation'));
      return;
    }

    setSavingMaintenance(true);
    setError(null);
    try {
      const response = await apiFetch(`${API_BASE}/devops/backup-maintenance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ retentionDays: parsed }),
      });
      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || `Status ${response.status}`);
      }
      const body = (await response.json()) as BackupMaintenanceStatus;
      setMaintenance(body ?? null);
      if (body?.retentionDays) {
        setRetentionDaysInput(String(body.retentionDays));
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSavingMaintenance(false);
    }
  }, [apiFetch, retentionDaysInput, t]);

  useEffect(() => {
    if (!dbBackupJob?.id) return;
    if (dbBackupJob.status !== 'queued' && dbBackupJob.status !== 'running') return;

    let disposed = false;
    const pollStatus = async () => {
      try {
        const response = await apiFetch(`${API_BASE}/devops/db/backup/${dbBackupJob.id}`);
        if (!response.ok) {
          const text = await response.text();
          throw new Error(text || `Status ${response.status}`);
        }
        const body = (await response.json()) as BackupJob;
        if (disposed) return;
        setDbBackupJob(body ?? null);
        if (body.status === 'failed') {
          setDbBackupRunning(false);
          setError(body.message || t('devops.backup.failed'));
          void loadDbBackups({ silent: true });
        }
        if (body.status === 'completed') {
          setDbBackupRunning(false);
          void loadDbBackups({ silent: true });
        }
      } catch (err) {
        if (disposed) return;
        setDbBackupRunning(false);
        setError((err as Error).message);
      }
    };

    void pollStatus();
    const timer = window.setInterval(() => void pollStatus(), 1500);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [apiFetch, dbBackupJob?.id, dbBackupJob?.status, loadDbBackups, t]);

  useEffect(() => {
    if (!filesBackupJob?.id) return;
    if (filesBackupJob.status !== 'queued' && filesBackupJob.status !== 'running') return;

    let disposed = false;
    const pollStatus = async () => {
      try {
        const response = await apiFetch(
          `${API_BASE}/devops/files/backup/${filesBackupJob.id}`,
        );
        if (!response.ok) {
          const text = await response.text();
          throw new Error(text || `Status ${response.status}`);
        }
        const body = (await response.json()) as BackupJob;
        if (disposed) return;
        setFilesBackupJob(body ?? null);
        if (body.status === 'failed') {
          setFilesBackupRunning(false);
          setError(body.message || t('devops.filesBackup.failed'));
          void loadFilesBackups({ silent: true });
        }
        if (body.status === 'completed') {
          setFilesBackupRunning(false);
          void loadFilesBackups({ silent: true });
        }
      } catch (err) {
        if (disposed) return;
        setFilesBackupRunning(false);
        setError((err as Error).message);
      }
    };

    void pollStatus();
    const timer = window.setInterval(() => void pollStatus(), 1500);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [apiFetch, filesBackupJob?.id, filesBackupJob?.status, loadFilesBackups, t]);

  useEffect(() => {
    if (!dbBackupJob?.id || dbBackupJob.status !== 'completed') return;
    if (downloadedDbBackupJobId === dbBackupJob.id) return;
    setDownloadedDbBackupJobId(dbBackupJob.id);
    void triggerAuthenticatedDownload(`${API_BASE}/devops/db/backup/${dbBackupJob.id}/download`).catch(
      (err) => {
        setError((err as Error).message);
      },
    );
  }, [dbBackupJob?.id, dbBackupJob?.status, downloadedDbBackupJobId, triggerAuthenticatedDownload]);

  useEffect(() => {
    if (!filesBackupJob?.id || filesBackupJob.status !== 'completed') return;
    if (downloadedFilesBackupJobId === filesBackupJob.id) return;
    setDownloadedFilesBackupJobId(filesBackupJob.id);
    void triggerAuthenticatedDownload(
      `${API_BASE}/devops/files/backup/${filesBackupJob.id}/download`,
    ).catch((err) => {
      setError((err as Error).message);
    });
  }, [
    filesBackupJob?.id,
    filesBackupJob?.status,
    downloadedFilesBackupJobId,
    triggerAuthenticatedDownload,
  ]);

  const latestDbBackupJob = useMemo(
    () => pickLatestBackupJob(dbBackupJob, dbBackups),
    [dbBackupJob, dbBackups],
  );

  const latestFilesBackupJob = useMemo(
    () => pickLatestBackupJob(filesBackupJob, filesBackups),
    [filesBackupJob, filesBackups],
  );

  const dbHasActiveBackup = useMemo(
    () =>
      dbBackups.some((entry) => isBackupJobActive(entry.status)) ||
      (dbBackupJob ? isBackupJobActive(dbBackupJob.status) : false),
    [dbBackups, dbBackupJob],
  );

  const filesHasActiveBackup = useMemo(
    () =>
      filesBackups.some((entry) => isBackupJobActive(entry.status)) ||
      (filesBackupJob ? isBackupJobActive(filesBackupJob.status) : false),
    [filesBackups, filesBackupJob],
  );

  const dbBackupProgress = useMemo(() => {
    if (!latestDbBackupJob) return 0;
    if (!Number.isFinite(latestDbBackupJob.progress)) return 0;
    return Math.min(100, Math.max(0, latestDbBackupJob.progress));
  }, [latestDbBackupJob?.progress]);

  const filesBackupProgress = useMemo(() => {
    if (!latestFilesBackupJob) return 0;
    if (!Number.isFinite(latestFilesBackupJob.progress)) return 0;
    return Math.min(100, Math.max(0, latestFilesBackupJob.progress));
  }, [latestFilesBackupJob?.progress]);

  const dbBackupStatusLabel = useMemo(() => {
    if (!latestDbBackupJob) return null;
    if (latestDbBackupJob.status === 'queued') return t('devops.backup.starting');
    if (latestDbBackupJob.status === 'running') return t('devops.backup.progress');
    if (latestDbBackupJob.status === 'completed') return t('devops.backup.ready');
    return latestDbBackupJob.message || t('devops.backup.failed');
  }, [latestDbBackupJob, t]);

  const filesBackupStatusLabel = useMemo(() => {
    if (!latestFilesBackupJob) return null;
    if (latestFilesBackupJob.status === 'queued') return t('devops.filesBackup.starting');
    if (latestFilesBackupJob.status === 'running') return t('devops.filesBackup.progress');
    if (latestFilesBackupJob.status === 'completed') return t('devops.filesBackup.ready');
    return latestFilesBackupJob.message || t('devops.filesBackup.failed');
  }, [latestFilesBackupJob, t]);

  const storageUpdatedAt = useMemo(() => {
    if (!stats?.updatedAt) return null;
    const date = new Date(stats.updatedAt);
    if (Number.isNaN(date.getTime())) return stats.updatedAt;
    return date.toLocaleString();
  }, [stats?.updatedAt]);

  const maintenanceLogs = useMemo(() => {
    if (!Array.isArray(maintenance?.logs) || maintenance.logs.length === 0) return [];
    return [...maintenance.logs].sort(
      (a, b) => toSortableTimestamp(b.ranAt) - toSortableTimestamp(a.ranAt),
    );
  }, [maintenance?.logs]);

  const maintenanceLastRunAt = useMemo(() => {
    const latestRunAt = maintenanceLogs[0]?.ranAt ?? maintenance?.lastRunAt;
    if (!latestRunAt) return null;
    const date = new Date(latestRunAt);
    if (Number.isNaN(date.getTime())) return latestRunAt;
    return date.toLocaleString();
  }, [maintenance?.lastRunAt, maintenanceLogs]);

  const healthCheckedAt = useMemo(() => {
    if (!health?.checkedAt) return null;
    const date = new Date(health.checkedAt);
    if (Number.isNaN(date.getTime())) return health.checkedAt;
    return date.toLocaleString();
  }, [health?.checkedAt]);

  const dependencyHealth = useMemo<HealthDependency[]>(() => {
    if (Array.isArray(health?.dependencies) && health.dependencies.length) {
      return health.dependencies;
    }
    return [];
  }, [health]);

  const overallStatus = normalizeHealthStatus(health?.status);
  const overallStatusKey =
    overallStatus === 'up'
      ? 'up'
      : overallStatus === 'down'
        ? 'down'
        : overallStatus === 'degraded'
          ? 'degraded'
          : overallStatus === 'ok'
            ? 'ok'
            : 'unknown';

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h5" fontWeight={700}>
          {t('devops.title')}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t('devops.subtitle')}
        </Typography>
      </Box>

      {error ? <Alert severity="error">{error}</Alert> : null}

      <Paper variant="outlined" sx={{ p: 3 }}>
        <Stack spacing={2}>
          <Stack direction="row" alignItems="center" justifyContent="space-between">
            <Typography variant="h6">{t('devops.health.title')}</Typography>
            <Button variant="outlined" onClick={() => void loadHealth()} disabled={loadingHealth}>
              {loadingHealth ? t('devops.health.loading') : t('devops.health.refresh')}
            </Button>
          </Stack>
          <Divider />
          {health ? (
            <Stack spacing={1.5}>
              <Stack direction="row" alignItems="center" spacing={1}>
                <Typography variant="subtitle2">{t('devops.health.status')}</Typography>
                <Chip
                  size="small"
                  color={healthStatusColor(overallStatus)}
                  label={t(`devops.health.states.${overallStatusKey}`)}
                />
              </Stack>

              {health.backendUrl ? (
                <Typography variant="body2" color="text.secondary">
                  {t('devops.health.backendUrl', { value: health.backendUrl })}
                </Typography>
              ) : null}

              {healthCheckedAt ? (
                <Typography variant="caption" color="text.secondary">
                  {t('devops.health.checkedAt', { value: healthCheckedAt })}
                </Typography>
              ) : null}

              <Divider sx={{ my: 1 }} />

              <Typography variant="subtitle2">{t('devops.health.dependencies')}</Typography>
              {dependencyHealth.length ? (
                <Stack spacing={1.5}>
                  {dependencyHealth.map((dependency) => {
                    const dependencyStatus = normalizeHealthStatus(
                      dependency.status,
                      dependency.healthy,
                    );
                    const dependencyStatusKey =
                      dependencyStatus === 'ok'
                        ? 'up'
                        : dependencyStatus === 'degraded'
                          ? 'degraded'
                          : dependencyStatus === 'down'
                            ? 'down'
                            : dependencyStatus === 'up'
                              ? 'up'
                              : 'unknown';

                    return (
                      <Box
                        key={dependency.key}
                        sx={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'flex-start',
                          gap: 2,
                        }}
                      >
                        <Box sx={{ flex: 1 }}>
                          <Typography variant="subtitle2" fontWeight={600}>
                            {dependency.label || t('devops.health.dependencyUnknown')}
                          </Typography>
                          {dependency.target ? (
                            <Typography variant="caption" color="text.secondary">
                              {dependency.target}
                            </Typography>
                          ) : null}
                          {dependency.message ? (
                            <Typography variant="caption" color="error.main" sx={{ display: 'block' }}>
                              {dependency.message}
                            </Typography>
                          ) : null}
                        </Box>
                        <Chip
                          size="small"
                          color={healthStatusColor(dependencyStatus)}
                          label={t(`devops.health.states.${dependencyStatusKey}`)}
                        />
                      </Box>
                    );
                  })}
                </Stack>
              ) : (
                <Typography variant="body2" color="text.secondary">
                  {t('devops.health.emptyDependencies')}
                </Typography>
              )}
            </Stack>
          ) : (
            <Typography variant="body2" color="text.secondary">
              {loadingHealth ? t('devops.health.loading') : t('devops.health.empty')}
            </Typography>
          )}
        </Stack>
      </Paper>

      <Paper variant="outlined" sx={{ p: 3 }}>
        <Stack spacing={1.5}>
          <Typography variant="h6">{t('devops.backup.title')}</Typography>
          <Typography variant="body2" color="text.secondary">
            {t('devops.backup.description')}
          </Typography>
          <Box>
            <Button
              variant="contained"
              onClick={() => void handleDatabaseBackup()}
              disabled={dbBackupRunning || dbHasActiveBackup}
              startIcon={dbBackupRunning || dbHasActiveBackup ? <CircularProgress size={18} /> : undefined}
            >
              {dbBackupRunning || dbHasActiveBackup
                ? t('devops.backup.progress')
                : t('devops.backup.action')}
            </Button>
          </Box>
          {latestDbBackupJob ? (
            <Stack spacing={0.75} sx={{ maxWidth: 420 }}>
              <LinearProgress variant="determinate" value={dbBackupProgress} />
              <Typography variant="caption" color="text.secondary">
                {`${Math.round(dbBackupProgress)}%`}
              </Typography>
              {dbBackupStatusLabel ? (
                <Typography variant="caption" color="text.secondary">
                  {dbBackupStatusLabel}
                </Typography>
              ) : null}
            </Stack>
          ) : null}

          <Divider sx={{ my: 0.5 }} />
          <Typography variant="subtitle2">{t('devops.backup.latestTitle')}</Typography>

          {loadingDbBackups ? (
            <Typography variant="body2" color="text.secondary">
              {t('devops.backup.latestLoading')}
            </Typography>
          ) : dbBackups.length ? (
            <Stack spacing={1}>
              {dbBackups.map((entry) => {
                const entryDate = new Date(entry.createdAt);
                const timestamp = Number.isNaN(entryDate.getTime())
                  ? entry.createdAt
                  : entryDate.toLocaleString();
                const entryProgress = Math.min(100, Math.max(0, entry.progress || 0));
                const isActiveEntry = isBackupJobActive(entry.status);
                return (
                  <Box key={entry.id} sx={{ border: 1, borderColor: 'divider', borderRadius: 1, p: 1 }}>
                    <Stack direction="row" alignItems="center" justifyContent="space-between">
                      <Chip
                        size="small"
                        color={backupJobStatusColor(entry.status)}
                        label={t(`devops.backupStates.${entry.status}`)}
                      />
                      <Typography variant="caption" color="text.secondary">
                        {timestamp}
                      </Typography>
                    </Stack>
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ display: 'block', mt: 0.75, wordBreak: 'break-all' }}
                    >
                      {entry.filename}
                    </Typography>
                    {isActiveEntry ? (
                      <Stack spacing={0.5} sx={{ mt: 0.75 }}>
                        <LinearProgress variant="determinate" value={entryProgress} />
                        <Typography variant="caption" color="text.secondary">
                          {`${Math.round(entryProgress)}%`}
                        </Typography>
                      </Stack>
                    ) : null}
                    {entry.message ? (
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75 }}>
                        {entry.message}
                      </Typography>
                    ) : null}
                    <Stack
                      direction="row"
                      alignItems="center"
                      justifyContent="space-between"
                      sx={{ mt: 0.75 }}
                    >
                      <Typography variant="caption" color="text.secondary">
                        {entry.bytes ? t('devops.backupList.size', { value: formatBytes(entry.bytes) }) : ''}
                      </Typography>
                      {entry.status === 'completed' ? (
                        <Button
                          size="small"
                          onClick={() =>
                            void triggerAuthenticatedDownload(
                              `${API_BASE}/devops/db/backup/${entry.id}/download`,
                            ).catch((err) => setError((err as Error).message))
                          }
                        >
                          {t('devops.backup.download')}
                        </Button>
                      ) : null}
                    </Stack>
                  </Box>
                );
              })}
            </Stack>
          ) : (
            <Typography variant="body2" color="text.secondary">
              {t('devops.backup.latestEmpty')}
            </Typography>
          )}
        </Stack>
      </Paper>

      <Paper variant="outlined" sx={{ p: 3 }}>
        <Stack spacing={1.5}>
          <Typography variant="h6">{t('devops.maintenance.title')}</Typography>
          <Typography variant="body2" color="text.secondary">
            {t('devops.maintenance.description')}
          </Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems="flex-start">
            <TextField
              size="small"
              type="number"
              label={t('devops.maintenance.retentionLabel')}
              value={retentionDaysInput}
              onChange={(event) => setRetentionDaysInput(event.target.value)}
              helperText={t('devops.maintenance.retentionHint')}
              inputProps={{ min: 1, max: 365, step: 1 }}
              sx={{ width: { xs: '100%', sm: 220 } }}
            />
            <Button
              variant="outlined"
              onClick={() => void handleSaveMaintenance()}
              disabled={savingMaintenance || loadingMaintenance}
            >
              {savingMaintenance ? t('devops.maintenance.saving') : t('devops.maintenance.save')}
            </Button>
          </Stack>

          {maintenance?.running ? (
            <Typography variant="caption" color="text.secondary">
              {t('devops.maintenance.running')}
            </Typography>
          ) : null}

          {maintenanceLastRunAt ? (
            <Typography variant="caption" color="text.secondary">
              {t('devops.maintenance.lastRunAt', { value: maintenanceLastRunAt })}
            </Typography>
          ) : null}

          <Divider sx={{ my: 0.5 }} />
          <Typography variant="subtitle2">{t('devops.maintenance.logsTitle')}</Typography>

          {loadingMaintenance ? (
            <Typography variant="body2" color="text.secondary">
              {t('devops.maintenance.loading')}
            </Typography>
          ) : maintenanceLogs.length ? (
            <Stack spacing={1}>
              {maintenanceLogs.map((entry) => {
                const entryDate = new Date(entry.ranAt);
                const timestamp = Number.isNaN(entryDate.getTime())
                  ? entry.ranAt
                  : entryDate.toLocaleString();
                return (
                  <Box key={entry.id} sx={{ border: 1, borderColor: 'divider', borderRadius: 1, p: 1 }}>
                    <Stack direction="row" alignItems="center" justifyContent="space-between">
                      <Chip
                        size="small"
                        color={entry.status === 'ok' ? 'success' : 'error'}
                        label={t(`devops.maintenance.states.${entry.status}`)}
                      />
                      <Typography variant="caption" color="text.secondary">
                        {timestamp}
                      </Typography>
                    </Stack>
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75 }}>
                      {t('devops.maintenance.logSummary', {
                        deleted: entry.deletedFiles,
                        stale: entry.staleFiles,
                        scanned: entry.scannedFiles,
                        skipped: entry.skippedActiveFiles,
                        days: entry.retentionDays,
                      })}
                    </Typography>
                    {entry.errors?.length ? (
                      <Typography variant="caption" color="error.main" sx={{ display: 'block', mt: 0.5 }}>
                        {entry.errors[0]}
                      </Typography>
                    ) : null}
                  </Box>
                );
              })}
            </Stack>
          ) : (
            <Typography variant="body2" color="text.secondary">
              {t('devops.maintenance.emptyLogs')}
            </Typography>
          )}
        </Stack>
      </Paper>

      <Paper variant="outlined" sx={{ p: 3 }}>
        <Stack spacing={1.5}>
          <Typography variant="h6">{t('devops.filesBackup.title')}</Typography>
          <Typography variant="body2" color="text.secondary">
            {t('devops.filesBackup.description')}
          </Typography>
          <Box>
            <Button
              variant="contained"
              onClick={() => void handleFilesBackup()}
              disabled={filesBackupRunning || filesHasActiveBackup}
              startIcon={
                filesBackupRunning || filesHasActiveBackup ? <CircularProgress size={18} /> : undefined
              }
            >
              {filesBackupRunning || filesHasActiveBackup
                ? t('devops.filesBackup.progress')
                : t('devops.filesBackup.action')}
            </Button>
          </Box>
          {latestFilesBackupJob ? (
            <Stack spacing={0.75} sx={{ maxWidth: 420 }}>
              <LinearProgress variant="determinate" value={filesBackupProgress} />
              <Typography variant="caption" color="text.secondary">
                {`${Math.round(filesBackupProgress)}%`}
              </Typography>
              {filesBackupStatusLabel ? (
                <Typography variant="caption" color="text.secondary">
                  {filesBackupStatusLabel}
                </Typography>
              ) : null}
            </Stack>
          ) : null}

          <Divider sx={{ my: 0.5 }} />
          <Typography variant="subtitle2">{t('devops.filesBackup.latestTitle')}</Typography>

          {loadingFilesBackups ? (
            <Typography variant="body2" color="text.secondary">
              {t('devops.filesBackup.latestLoading')}
            </Typography>
          ) : filesBackups.length ? (
            <Stack spacing={1}>
              {filesBackups.map((entry) => {
                const entryDate = new Date(entry.createdAt);
                const timestamp = Number.isNaN(entryDate.getTime())
                  ? entry.createdAt
                  : entryDate.toLocaleString();
                const entryProgress = Math.min(100, Math.max(0, entry.progress || 0));
                const isActiveEntry = isBackupJobActive(entry.status);
                return (
                  <Box key={entry.id} sx={{ border: 1, borderColor: 'divider', borderRadius: 1, p: 1 }}>
                    <Stack direction="row" alignItems="center" justifyContent="space-between">
                      <Chip
                        size="small"
                        color={backupJobStatusColor(entry.status)}
                        label={t(`devops.backupStates.${entry.status}`)}
                      />
                      <Typography variant="caption" color="text.secondary">
                        {timestamp}
                      </Typography>
                    </Stack>
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ display: 'block', mt: 0.75, wordBreak: 'break-all' }}
                    >
                      {entry.filename}
                    </Typography>
                    {isActiveEntry ? (
                      <Stack spacing={0.5} sx={{ mt: 0.75 }}>
                        <LinearProgress variant="determinate" value={entryProgress} />
                        <Typography variant="caption" color="text.secondary">
                          {`${Math.round(entryProgress)}%`}
                        </Typography>
                      </Stack>
                    ) : null}
                    {entry.message ? (
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75 }}>
                        {entry.message}
                      </Typography>
                    ) : null}
                    <Stack
                      direction="row"
                      alignItems="center"
                      justifyContent="space-between"
                      sx={{ mt: 0.75 }}
                    >
                      <Typography variant="caption" color="text.secondary">
                        {entry.bytes ? t('devops.backupList.size', { value: formatBytes(entry.bytes) }) : ''}
                      </Typography>
                      {entry.status === 'completed' ? (
                        <Button
                          size="small"
                          onClick={() =>
                            void triggerAuthenticatedDownload(
                              `${API_BASE}/devops/files/backup/${entry.id}/download`,
                            ).catch((err) => setError((err as Error).message))
                          }
                        >
                          {t('devops.filesBackup.download')}
                        </Button>
                      ) : null}
                    </Stack>
                  </Box>
                );
              })}
            </Stack>
          ) : (
            <Typography variant="body2" color="text.secondary">
              {t('devops.filesBackup.latestEmpty')}
            </Typography>
          )}
        </Stack>
      </Paper>

      <Paper variant="outlined" sx={{ p: 3 }}>
        <Stack spacing={2}>
          <Stack direction="row" alignItems="center" justifyContent="space-between">
            <Typography variant="h6">{t('devops.storage.title')}</Typography>
            <Button
              variant="outlined"
              onClick={() => void loadStats()}
              disabled={loadingStats}
            >
              {loadingStats ? t('devops.storage.loading') : t('devops.storage.refresh')}
            </Button>
          </Stack>
          <Divider />
          {stats?.items?.length ? (
            <Stack spacing={1.5}>
              {stats.items.map((item) => (
                <Box
                  key={item.key}
                  sx={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'baseline',
                    gap: 2,
                  }}
                >
                  <Box sx={{ flex: 1 }}>
                    <Typography variant="subtitle1" fontWeight={600}>
                      {item.label}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {item.path}
                    </Typography>
                  </Box>
                  <Typography variant="subtitle1" fontWeight={600}>
                    {formatBytes(item.bytes)}
                  </Typography>
                </Box>
              ))}
              <Divider sx={{ my: 1 }} />
              <Box
                sx={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'baseline',
                }}
              >
                <Typography variant="subtitle2">{t('devops.storage.total')}</Typography>
                <Typography variant="subtitle2" fontWeight={700}>
                  {formatBytes(stats.totalBytes)}
                </Typography>
              </Box>
              {storageUpdatedAt ? (
                <Typography variant="caption" color="text.secondary">
                  {t('devops.storage.updatedAt', { value: storageUpdatedAt })}
                </Typography>
              ) : null}
            </Stack>
          ) : (
            <Typography variant="body2" color="text.secondary">
              {loadingStats ? t('devops.storage.loading') : t('devops.storage.empty')}
            </Typography>
          )}
        </Stack>
      </Paper>
    </Stack>
  );
}

export default DevopsPage;
