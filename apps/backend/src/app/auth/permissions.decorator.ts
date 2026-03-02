import { SetMetadata } from '@nestjs/common';
import type { RbacPermission } from '@app/utils';

export const PERMISSIONS_KEY = 'permissions';
export const Permissions = (...permissions: RbacPermission[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
