import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { InlineButton } from '../ticket.types';

class InlineButtonDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  text!: string;

  @IsOptional()
  @MaxLength(500)
  url?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  callbackData?: string;
}

export class AdminReplyDto {
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  message!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  title?: string;

  @IsOptional()
  @MaxLength(500)
  attachmentUrl?: string;

  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => InlineButtonDto)
  inlineButtons?: InlineButton[][];

  @IsOptional()
  @IsIn(['Markdown', 'MarkdownV2', 'HTML'])
  parseMode?: 'Markdown' | 'MarkdownV2' | 'HTML';

  @IsOptional()
  @IsBoolean()
  addReplyShortcut?: boolean;
}
