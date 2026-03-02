import { IsNumber, IsOptional, IsString, IsUrl, MaxLength, MinLength } from 'class-validator';

export class ReplyTicketDto {
  @IsNumber()
  telegramId!: number;

  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  message!: string;

  @IsOptional()
  @IsUrl()
  @MaxLength(500)
  attachmentUrl?: string;
}
