import { IsArray, IsIn, IsInt, IsOptional, IsString, Length } from 'class-validator';

export class UpdateUserDto {
  @IsInt()
  telegramId!: number;

  @IsOptional()
  @IsString()
  languageCode?: string;

  @IsOptional()
  @IsString()
  @Length(3, 120)
  authUsername?: string | null;

  @IsOptional()
  @IsString()
  @Length(6, 200)
  password?: string;

  @IsOptional()
  @IsIn(['admin', 'regular'])
  userType?: 'admin' | 'regular';

  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  roleIds?: number[];
}
