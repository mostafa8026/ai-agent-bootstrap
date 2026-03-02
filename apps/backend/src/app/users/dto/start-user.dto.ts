import {
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { DonationCurrency } from '../../donations/donation.types';

export class StartUserDto {
  @IsNumber()
  telegramId!: number;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  username?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  firstName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  lastName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  photoUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  languageCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  donationCurrency?: DonationCurrency;
}
