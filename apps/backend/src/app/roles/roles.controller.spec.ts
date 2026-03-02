import 'reflect-metadata';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { RBAC_PERMISSIONS } from '@app/utils';
import { RolesController } from './roles.controller';
import { JwtAuthGuard } from '../auth/auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { PERMISSIONS_KEY } from '../auth/permissions.decorator';

describe('RolesController guards', () => {
  it('applies auth and permissions guards to the controller', () => {
    const guards =
      (Reflect.getMetadata(GUARDS_METADATA, RolesController) as Array<
        new (...args: any[]) => any
      >) || [];
    const guardTypes = guards.map((guard) =>
      typeof guard === 'function' ? guard : (guard as any)?.constructor,
    );
    expect(guardTypes).toEqual(
      expect.arrayContaining([JwtAuthGuard, PermissionsGuard]),
    );
  });

  it('requires roles.manage or users.manage for listing roles', () => {
    const permissions = Reflect.getMetadata(
      PERMISSIONS_KEY,
      RolesController.prototype.findAll,
    ) as string[];
    expect(permissions).toEqual(
      expect.arrayContaining([
        RBAC_PERMISSIONS.RolesManage,
        RBAC_PERMISSIONS.UsersManage,
      ]),
    );
  });

  it('requires roles.manage for create/update/delete', () => {
    const createPerms = Reflect.getMetadata(
      PERMISSIONS_KEY,
      RolesController.prototype.create,
    ) as string[];
    const updatePerms = Reflect.getMetadata(
      PERMISSIONS_KEY,
      RolesController.prototype.update,
    ) as string[];
    const removePerms = Reflect.getMetadata(
      PERMISSIONS_KEY,
      RolesController.prototype.remove,
    ) as string[];

    [createPerms, updatePerms, removePerms].forEach((perms) => {
      expect(perms).toContain(RBAC_PERMISSIONS.RolesManage);
    });
  });
});
