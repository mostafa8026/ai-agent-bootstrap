import type { RbacPermission } from '@app/utils';

export type AuthenticatedRole = {
  id: number;
  key: string;
  name: string;
  description?: string;
  permissions: RbacPermission[];
};

export type AuthenticatedUser = {
  id: number;
  telegramId: number;
  username?: string;
  displayName?: string;
  authUsername?: string;
  roles: AuthenticatedRole[];
  permissions: RbacPermission[];
};
