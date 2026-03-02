import { IsInt, IsNumber, IsOptional, Min } from 'class-validator';

export class AcceptRulesDto {
  @IsNumber()
  telegramId!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  rulesVersion?: number;
}
