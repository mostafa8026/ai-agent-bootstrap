import { IsNumber, IsOptional, IsString, MaxLength } from 'class-validator';

export class OutboundSentDto {
  @IsOptional()
  @IsNumber()
  telegramMessageId?: number;
}

export class OutboundErrorDto {
  @IsString()
  @MaxLength(500)
  reason!: string;
}
