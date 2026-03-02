import {
  IsBoolean,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

class DonationTitleInput {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  fa?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  en?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  ar?: string;
}

class DonationOptionInput {
  @IsOptional()
  @IsNumber()
  id?: number;

  @IsObject()
  @ValidateNested()
  @Type(() => DonationTitleInput)
  title!: DonationTitleInput;

  @IsNumber()
  amountToman!: number;

  @IsNumber()
  amountUsd!: number;

  @IsOptional()
  @IsNumber()
  sortOrder?: number;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class UpdateDonationOptionsDto {
  @ValidateNested({ each: true })
  @Type(() => DonationOptionInput)
  options!: DonationOptionInput[];
}

export { DonationOptionInput, DonationTitleInput };
