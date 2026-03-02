import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RBAC_PERMISSIONS, type RbacPermission } from '@app/utils';
import type { Request } from 'express';
import { IS_PUBLIC_KEY } from './public.decorator';
import { PERMISSIONS_KEY } from './permissions.decorator';
import type { AuthenticatedUser } from './auth.types';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const required =
      this.reflector.getAllAndOverride<RbacPermission[]>(PERMISSIONS_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];
    if (!required.length) return true;

    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const userPermissions = request.user?.permissions ?? [];
    const hasAdmin = userPermissions.includes(RBAC_PERMISSIONS.AdminAll);
    const allowed =
      hasAdmin ||
      required.some((permission) =>
        userPermissions.includes(permission),
      );
    if (!allowed) {
      throw new ForbiddenException('Access denied');
    }
    return true;
  }
}
