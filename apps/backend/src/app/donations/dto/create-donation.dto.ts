import { IsIn, IsNumber, IsOptional } from 'class-validator';
import { DonationCurrency } from '../donation.types';

export class CreateDonationDto {
  @IsNumber()
  telegramId!: number;

  @IsNumber()
  optionId!: number;

  @IsOptional()
  @IsIn(['toman', 'usd'])
  currency?: DonationCurrency;
}
