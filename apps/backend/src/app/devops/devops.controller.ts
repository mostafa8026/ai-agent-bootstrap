import {
  Body,
  Controller,
  DefaultValuePipe,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { RBAC_PERMISSIONS } from '@app/utils';
import type { Response } from 'express';
import { AllowQueryAccessToken } from '../auth/allow-query-access-token.decorator';
import { JwtAuthGuard } from '../auth/auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permissions } from '../auth/permissions.decorator';
import { ExplainSlowQueryDto } from './dto/explain-slow-query.dto';
import { UpdateBackupMaintenanceDto } from './dto/update-backup-maintenance.dto';
import { DevopsService } from './devops.service';

@Controller('devops')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class DevopsController {
  constructor(private readonly devopsService: DevopsService) {}

  @Get('storage-stats')
  @Permissions(RBAC_PERMISSIONS.DevopsManage)
  async storageStats() {
    return this.devopsService.getStorageStats();
  }

  @Get('db/backup')
  @AllowQueryAccessToken()
  @Permissions(RBAC_PERMISSIONS.DevopsManage)
  async backup(@Res() res: Response) {
    await this.devopsService.streamDatabaseBackup(res);
  }

  @Post('db/backup')
  @Permissions(RBAC_PERMISSIONS.DevopsManage)
  async startBackup() {
    return this.devopsService.startDatabaseBackup();
  }

  @Get('db/backups')
  @Permissions(RBAC_PERMISSIONS.DevopsManage)
  async listBackups() {
    return this.devopsService.listDatabaseBackups();
  }

  @Get('db/backup/:jobId')
  @Permissions(RBAC_PERMISSIONS.DevopsManage)
  async backupStatus(@Param('jobId') jobId: string) {
    return this.devopsService.getDatabaseBackupStatus(jobId);
  }

  @Get('db/backup/:jobId/download')
  @AllowQueryAccessToken()
  @Permissions(RBAC_PERMISSIONS.DevopsManage)
  async downloadBackup(@Param('jobId') jobId: string, @Res() res: Response) {
    await this.devopsService.downloadDatabaseBackup(jobId, res);
  }

  @Post('files/backup')
  @Permissions(RBAC_PERMISSIONS.DevopsManage)
  async startFilesBackup() {
    return this.devopsService.startImportantFilesBackup();
  }

  @Get('files/backups')
  @Permissions(RBAC_PERMISSIONS.DevopsManage)
  async listFilesBackups() {
    return this.devopsService.listImportantFilesBackups();
  }

  @Get('files/backup/:jobId')
  @Permissions(RBAC_PERMISSIONS.DevopsManage)
  async filesBackupStatus(@Param('jobId') jobId: string) {
    return this.devopsService.getImportantFilesBackupStatus(jobId);
  }

  @Get('files/backup/:jobId/download')
  @AllowQueryAccessToken()
  @Permissions(RBAC_PERMISSIONS.DevopsManage)
  async downloadFilesBackup(@Param('jobId') jobId: string, @Res() res: Response) {
    await this.devopsService.downloadImportantFilesBackup(jobId, res);
  }

  @Get('backup-maintenance')
  @Permissions(RBAC_PERMISSIONS.DevopsManage)
  async backupMaintenanceStatus() {
    return this.devopsService.getBackupMaintenanceStatus();
  }

  @Post('backup-maintenance')
  @Permissions(RBAC_PERMISSIONS.DevopsManage)
  async updateBackupMaintenance(@Body() dto: UpdateBackupMaintenanceDto) {
    return this.devopsService.updateBackupMaintenanceRetentionDays(dto.retentionDays);
  }

  @Get('db/slow-queries')
  @Permissions(RBAC_PERMISSIONS.DevopsManage)
  async listSlowQueries(
    @Query('limit', new DefaultValuePipe(25), ParseIntPipe) limit = 25,
    @Query('minAvgMs') minAvgMsRaw?: string,
  ) {
    const parsedMinAvgMs = Number.parseFloat(minAvgMsRaw ?? '0');
    const minAvgMs = Number.isFinite(parsedMinAvgMs) ? parsedMinAvgMs : 0;
    return this.devopsService.listSlowQueries({
      limit,
      minAvgMs,
    });
  }

  @Post('db/slow-queries/plan')
  @Permissions(RBAC_PERMISSIONS.DevopsManage)
  async explainSlowQuery(@Body() dto: ExplainSlowQueryDto) {
    return this.devopsService.getSlowQueryExecutionPlan(dto.query);
  }
}
