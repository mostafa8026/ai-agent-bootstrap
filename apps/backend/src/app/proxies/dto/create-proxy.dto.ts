import { IsBoolean, IsOptional, IsString, Length } from 'class-validator';

export class CreateProxyDto {
  @IsString()
  @Length(2, 120)
  name!: string;

  @IsString()
  @Length(3, 500)
  url!: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
