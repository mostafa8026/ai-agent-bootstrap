import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { RbacPermission } from '@app/utils';
import { DEFAULT_ROLE_KEYS, RBAC_PERMISSIONS } from '@app/utils';
import { In, Repository } from 'typeorm';
import { CreateRoleDto } from './dto/create-role.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { Role } from './entities/role.entity';

@Injectable()
export class RolesService implements OnModuleInit {
  private readonly logger = new Logger(RolesService.name);
  private readonly protectedKeys = new Set<string>([
    DEFAULT_ROLE_KEYS.Admin,
    DEFAULT_ROLE_KEYS.TelegramUser,
  ]);

  constructor(
    @InjectRepository(Role)
    private readonly rolesRepository: Repository<Role>,
  ) {}

  async onModuleInit() {
    await this.ensureDefaultRoles();
  }

  async ensureDefaultRoles() {
    const defaults: Array<CreateRoleDto> = [
      {
        key: DEFAULT_ROLE_KEYS.Admin,
        name: 'Administrator',
        description: 'Full access to all sections',
        permissions: Array.from(new Set(Object.values(RBAC_PERMISSIONS))),
      },
      {
        key: DEFAULT_ROLE_KEYS.TelegramUser,
        name: 'Telegram user',
        description: 'Access limited to Telegram bot features',
        permissions: [RBAC_PERMISSIONS.TelegramBasic],
      },
    ];

    for (const role of defaults) {
      const normalizedKey = this.normalizeKey(role.key);
      const existing = await this.rolesRepository.findOne({
        where: { key: normalizedKey },
      });
      if (existing) {
        continue;
      }
      const created = this.rolesRepository.create({
        ...role,
        key: normalizedKey,
      });
      await this.rolesRepository.save(created);
      this.logger.log(`Created default role ${role.key}`);
    }
  }

  async findAll() {
    const roles = await this.rolesRepository.find({
      order: { createdAt: 'ASC' },
    });
    return roles.map((role) => this.serialize(role));
  }

  async findById(id: number) {
    return this.rolesRepository.findOne({ where: { id } });
  }

  async findByKey(key: string) {
    return this.rolesRepository.findOne({ where: { key: this.normalizeKey(key) } });
  }

  async create(dto: CreateRoleDto) {
    const key = this.normalizeKey(
      dto.key ||
        `role-${Date.now().toString(36)}-${Math.random()
          .toString(36)
          .slice(2, 6)}`,
    );
    const existing = await this.rolesRepository.findOne({ where: { key } });
    if (existing) {
      throw new BadRequestException('Role key already exists');
    }
    const role = this.rolesRepository.create({
      key,
      name: dto.name.trim(),
      description: dto.description?.trim() || null,
      permissions: this.normalizePermissions(dto.permissions),
    });
    await this.rolesRepository.save(role);
    return this.serialize(role);
  }

  async update(id: number, dto: UpdateRoleDto) {
    const role = await this.rolesRepository.findOne({ where: { id } });
    if (!role) {
      throw new NotFoundException('Role not found');
    }
    if (dto.key) {
      const normalizedKey = this.normalizeKey(dto.key);
      if (this.protectedKeys.has(role.key) && role.key !== normalizedKey) {
        throw new BadRequestException('Default roles cannot change their key');
      }
      if (normalizedKey !== role.key) {
        const duplicate = await this.rolesRepository.findOne({
          where: { key: normalizedKey },
        });
        if (duplicate && duplicate.id !== role.id) {
          throw new BadRequestException('Role key already exists');
        }
        role.key = normalizedKey;
      }
    }
    if (dto.name) {
      role.name = dto.name.trim();
    }
    if (dto.description !== undefined) {
      role.description = dto.description?.trim() || null;
    }
    if (dto.permissions) {
      role.permissions = this.normalizePermissions(dto.permissions);
    }
    await this.rolesRepository.save(role);
    return this.serialize(role);
  }

  async remove(id: number) {
    const role = await this.rolesRepository.findOne({ where: { id } });
    if (!role) {
      throw new NotFoundException('Role not found');
    }
    if (this.protectedKeys.has(role.key)) {
      throw new BadRequestException('Default roles cannot be removed');
    }
    await this.rolesRepository.delete(role.id);
    return { success: true };
  }

  async loadByIds(ids: number[]) {
    if (!ids?.length) return [];
    return this.rolesRepository.find({
      where: { id: In(ids) },
    });
  }

  async ensureRole(key: string, fallback: CreateRoleDto) {
    const normalizedKey = this.normalizeKey(key);
    const existing = await this.findByKey(normalizedKey);
    if (existing) return existing;
    const role = this.rolesRepository.create({
      ...fallback,
      key: normalizedKey,
      permissions: this.normalizePermissions(fallback.permissions),
    });
    await this.rolesRepository.save(role);
    return role;
  }

  serialize(role: Role) {
    return {
      id: role.id,
      key: role.key,
      name: role.name,
      description: role.description ?? undefined,
      permissions: role.permissions ?? [],
      createdAt: role.createdAt,
      updatedAt: role.updatedAt,
    };
  }

  private normalizeKey(key: string) {
    return key.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  }

  private normalizePermissions(permissions: RbacPermission[]) {
    const unique = Array.from(
      new Set(
        (permissions ?? []).map((permission) => permission.trim()) as string[],
      ),
    );
    return unique as RbacPermission[];
  }
}
