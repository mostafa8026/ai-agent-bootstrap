import { IsInt, Max, Min } from 'class-validator';

export class UpdateBackupMaintenanceDto {
  @IsInt()
  @Min(1)
  @Max(365)
  retentionDays!: number;
}
