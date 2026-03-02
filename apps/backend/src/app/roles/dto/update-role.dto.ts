import { IsArray, IsOptional, IsString, Length } from 'class-validator';
import type { RbacPermission } from '@app/utils';

export class UpdateRoleDto {
  @IsOptional()
  @IsString()
  @Length(2, 64)
  key?: string;

  @IsOptional()
  @IsString()
  @Length(2, 120)
  name?: string;

  @IsOptional()
  @IsString()
  @Length(0, 255)
  description?: string | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  permissions?: RbacPermission[];
}
