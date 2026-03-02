import {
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

class BroadcastFiltersDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  language?: string;
}

export class OutboundUserMessageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  message!: string;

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
}

export class BroadcastMessageDto extends OutboundUserMessageDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => BroadcastFiltersDto)
  filters?: BroadcastFiltersDto;
}
