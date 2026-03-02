import { IsBoolean, IsOptional, IsString, Length } from 'class-validator';

export class ProxyReportDto {
  @IsBoolean()
  ok!: boolean;

  @IsOptional()
  @IsString()
  @Length(0, 200)
  error?: string | null;
}
