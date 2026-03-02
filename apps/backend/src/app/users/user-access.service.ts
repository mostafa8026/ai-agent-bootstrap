import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomBytes, scrypt, timingSafeEqual } from 'crypto';
import { promisify } from 'util';
import { Repository } from 'typeorm';
import {
  DEFAULT_ROLE_KEYS,
  RBAC_PERMISSIONS,
  RbacPermission,
} from '@app/utils';
import { User } from './entities/user.entity';
import { RolesService } from '../roles/roles.service';
import { Role } from '../roles/entities/role.entity';

@Injectable()
export class UserAccessService {
  private readonly scryptAsync = promisify(scrypt);
  private readonly passwordKeyLength = 32;

  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    private readonly rolesService: RolesService,
  ) {}

  normalizeAuthUsername(username?: string | null) {
    const normalized = (username ?? '').trim();
    if (!normalized) return null;
    return normalized.toLowerCase();
  }

  async hashPassword(password: string) {
    const salt = randomBytes(16).toString('hex');
    const derived = (await this.scryptAsync(
      password,
      salt,
      this.passwordKeyLength,
    )) as Buffer;
    return `${salt}:${derived.toString('hex')}`;
  }

  async verifyCredentials(username: string, password: string) {
    const normalizedUsername = this.normalizeAuthUsername(username);
    if (!normalizedUsername || !password?.trim()) {
      return null;
    }
    const user = await this.usersRepository.findOne({
      where: { authUsername: normalizedUsername },
      relations: ['roles'],
    });
    if (!user || !user.authPasswordHash) {
      return null;
    }
    const valid = await this.verifyPassword(password, user.authPasswordHash);
    if (!valid) {
      return null;
    }
    await this.ensureUserHasRoles(user);
    return user;
  }

  async ensureUserHasRoles(user: User) {
    if (user.roles && user.roles.length > 0) {
      return user;
    }
    user.roles = await this.getDefaultRolesForUserType(user.userType ?? 'regular');
    await this.usersRepository.save(user);
    return user;
  }

  getUserPermissions(user: User): RbacPermission[] {
    return this.collectPermissions(user);
  }

  hasPermission(user: User, permission: RbacPermission) {
    const permissions = this.collectPermissions(user);
    return (
      permissions.includes(RBAC_PERMISSIONS.AdminAll) ||
      permissions.includes(permission)
    );
  }

  async getDefaultRolesForUserType(
    userType: 'admin' | 'regular',
  ): Promise<Role[]> {
    const key =
      userType === 'admin'
        ? DEFAULT_ROLE_KEYS.Admin
        : DEFAULT_ROLE_KEYS.TelegramUser;
    const fallbackPermissions =
      userType === 'admin'
        ? (Array.from(new Set(Object.values(RBAC_PERMISSIONS))) as RbacPermission[])
        : [RBAC_PERMISSIONS.TelegramBasic];
    const role = await this.rolesService.ensureRole(key, {
      key,
      name: userType === 'admin' ? 'Administrator' : 'Telegram user',
      description: null,
      permissions: fallbackPermissions,
    });
    return [role];
  }

  async loadRolesByIds(ids: number[]) {
    return this.rolesService.loadByIds(ids);
  }

  private collectPermissions(user: User): RbacPermission[] {
    const permissions = new Set<RbacPermission>();
    if ((user.userType ?? 'regular') === 'admin') {
      permissions.add(RBAC_PERMISSIONS.AdminAll);
    }
    (user.roles ?? []).forEach((role) => {
      (role.permissions ?? []).forEach((permission) => {
        permissions.add(permission as RbacPermission);
      });
    });
    if (permissions.has(RBAC_PERMISSIONS.AdminAll)) {
      Object.values(RBAC_PERMISSIONS).forEach((permission) =>
        permissions.add(permission as RbacPermission),
      );
    }
    return Array.from(permissions);
  }

  private async verifyPassword(password: string, storedHash: string) {
    const [salt, hash] = storedHash.split(':');
    if (!salt || !hash) return false;
    const derived = (await this.scryptAsync(
      password,
      salt,
      this.passwordKeyLength,
    )) as Buffer;
    const hashBuffer = Buffer.from(hash, 'hex');
    if (hashBuffer.length !== derived.length) {
      return false;
    }
    return timingSafeEqual(hashBuffer, derived);
  }
}
