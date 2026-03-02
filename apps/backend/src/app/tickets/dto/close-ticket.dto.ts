import { IsNumber, IsOptional, IsString, MaxLength } from 'class-validator';

export class CloseTicketDto {
  @IsOptional()
  @IsNumber()
  telegramId?: number;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  reason?: string;
}
