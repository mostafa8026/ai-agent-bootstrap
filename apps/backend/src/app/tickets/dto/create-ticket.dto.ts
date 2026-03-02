import { IsNumber, IsOptional, IsString, MaxLength, MinLength, IsUrl } from 'class-validator';

export class CreateTicketDto {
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

  @IsOptional()
  @IsString()
  @MaxLength(50)
  attachmentType?: string;
}
