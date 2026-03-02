import { IsOptional, IsString, MaxLength } from 'class-validator';

export class SubmitTetherDto {
  @IsString()
  @MaxLength(200)
  txHash!: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  network?: string;
}
