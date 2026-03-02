import { IsBoolean, IsOptional, IsString, Length } from 'class-validator';

export class UpdateProxyDto {
  @IsOptional()
  @IsString()
  @Length(2, 120)
  name?: string;

  @IsOptional()
  @IsString()
  @Length(3, 500)
  url?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
