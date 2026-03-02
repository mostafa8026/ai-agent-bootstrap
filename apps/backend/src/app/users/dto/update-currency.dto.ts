import { IsIn, IsNumber } from 'class-validator';

export class UpdateCurrencyDto {
  @IsNumber()
  telegramId!: number;

  @IsIn(['toman', 'usd'])
  currency!: 'toman' | 'usd';
}
