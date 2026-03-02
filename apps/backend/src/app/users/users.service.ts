import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Not, Repository, SelectQueryBuilder } from 'typeorm';
import {
  RbacPermission,
  normalizeLanguage,
} from '@app/utils';
import { StartUserDto } from './dto/start-user.dto';
import { User } from './entities/user.entity';
import { SettingsService } from '../settings/settings.service';
import { DonationCurrency } from '../donations/donation.types';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserAccessService } from './user-access.service';
import { DonationTransaction } from '../donations/entities/donation-transaction.entity';
import { Ticket } from '../tickets/entities/ticket.entity';
import { OutboundMessage } from '../tickets/entities/outbound-message.entity';
import { REDIS_CLIENT } from '@app/utils/server';
import type Redis from 'ioredis';

export type UpsertUserResult = {
  user: User;
  isNew: boolean;
};

export type UserFilterOptions = {
  search?: string;
  languageCode?: string;
};

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(DonationTransaction)
    private readonly donationTransactionsRepository: Repository<DonationTransaction>,
    @InjectRepository(Ticket)
    private readonly ticketsRepository: Repository<Ticket>,
    @InjectRepository(OutboundMessage)
    private readonly outboundMessagesRepository: Repository<OutboundMessage>,
    private readonly settingsService: SettingsService,
    private readonly userAccessService: UserAccessService,
    @Optional()
    @Inject(REDIS_CLIENT)
    private readonly redis?: Redis,
  ) {}

  async upsertFromStart(dto: StartUserDto): Promise<UpsertUserResult> {
    const language = normalizeLanguage(dto.languageCode, 'fa');
    const existing = await this.usersRepository.findOne({
      where: { telegramId: dto.telegramId },
      relations: ['roles'],
    });

    const donationCurrency: DonationCurrency | null =
      dto.donationCurrency === 'usd' ? 'usd' : dto.donationCurrency === 'toman' ? 'toman' : null;

    const displayName = [dto.firstName, dto.lastName]
      .filter(Boolean)
      .join(' ')
      .trim();

    if (existing) {
      existing.username = dto.username ?? existing.username ?? null;
      existing.firstName = dto.firstName ?? existing.firstName ?? null;
      existing.lastName = dto.lastName ?? existing.lastName ?? null;
      existing.displayName = displayName || existing.displayName || null;
      existing.languageCode = language || existing.languageCode || 'fa';
      existing.photoUrl = dto.photoUrl ?? existing.photoUrl ?? null;
      existing.userType = existing.userType ?? 'regular';
      existing.donationCurrency = donationCurrency ?? existing.donationCurrency ?? 'toman';
      existing.lastSeen = new Date();
      await this.ensureUserHasRoles(existing);
      await this.usersRepository.save(existing);
      return { user: existing, isNew: false };
    }

    const user = this.usersRepository.create({
      telegramId: dto.telegramId,
      username: dto.username ?? null,
      firstName: dto.firstName ?? null,
      lastName: dto.lastName ?? null,
      displayName: displayName || null,
      languageCode: language,
      donationCurrency: donationCurrency ?? 'toman',
      photoUrl: dto.photoUrl ?? null,
      userType: 'regular',
    });
    user.roles = await this.userAccessService.getDefaultRolesForUserType('regular');
    await this.usersRepository.save(user);
    this.logger.debug(`Created user ${user.telegramId}`);
    return { user, isNew: true };
  }

  async findById(id: number) {
    return this.usersRepository.findOne({
      where: { id },
      relations: ['roles'],
    });
  }

  async findByIdWithRelations(id: number) {
    const user = await this.usersRepository.findOne({
      where: { id },
      relations: ['roles'],
    });
    if (user && (!user.roles || user.roles.length === 0)) {
      await this.ensureUserHasRoles(user);
    }
    return user;
  }

  async findAll(options?: { skip?: number; take?: number; filters?: UserFilterOptions }) {
    const query = this.buildFilterQuery(options?.filters, { withRelations: true });
    const [data, total] = await query
      .skip(options?.skip ?? 0)
      .take(options?.take ?? 50)
      .getManyAndCount();
    return {
      data: data.map((user) => this.serializeUser(user)),
      total,
    };
  }

  async stats() {
    const now = new Date();
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    const yesterdayStart = new Date(todayStart);
    yesterdayStart.setDate(todayStart.getDate() - 1);

    const total = await this.usersRepository.count();

    const yesterdayCount = await this.usersRepository
      .createQueryBuilder('user')
      .where('user.createdAt >= :yesterdayStart', { yesterdayStart })
      .andWhere('user.createdAt < :todayStart', { todayStart })
      .getCount();

    const todayCount = await this.usersRepository
      .createQueryBuilder('user')
      .where('user.createdAt >= :todayStart', { todayStart })
      .getCount();

    const daysBack = 30;
    const fromDate = new Date(todayStart);
    fromDate.setDate(todayStart.getDate() - daysBack + 1);

    const dailyRaw = await this.usersRepository
      .createQueryBuilder('user')
      .select("date_trunc('day', user.createdAt)", 'day')
      .addSelect('COUNT(*)', 'count')
      .where('user.createdAt >= :fromDate', { fromDate })
      .groupBy("date_trunc('day', user.createdAt)")
      .orderBy("date_trunc('day', user.createdAt)", 'ASC')
      .getRawMany<{ day: Date; count: string }>();

    const series = dailyRaw.map((row) => ({
      date: row.day instanceof Date ? row.day.toISOString() : new Date(row.day).toISOString(),
      count: Number(row.count),
    }));

    const normalizeDay = (value: string | Date) =>
      new Date(value).toISOString().slice(0, 10);
    const todayKey = normalizeDay(todayStart);
    const todayIndex = series.findIndex(
      (point) => normalizeDay(point.date) === todayKey,
    );
    if (todayIndex >= 0) {
      series[todayIndex] = { ...series[todayIndex], count: todayCount };
    } else {
      series.push({ date: todayStart.toISOString(), count: todayCount });
    }

    series.sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
    );
    const deltaPercent =
      yesterdayCount === 0 && todayCount > 0
        ? 100
        : yesterdayCount === 0
          ? 0
          : Math.round(((todayCount - yesterdayCount) / yesterdayCount) * 100);

    return {
      total,
      todayCount,
      yesterdayCount,
      deltaPercent,
      series,
    };
  }

  async findForBroadcast(filters?: UserFilterOptions) {
    const query = this.buildFilterQuery(filters, { withRelations: false });
    query.select([
      'user.id',
      'user.telegramId',
      'user.username',
      'user.displayName',
      'user.languageCode',
    ]);
    const [users, total] = await query.getManyAndCount();
    return { users, total };
  }

  async findByTelegramId(telegramId: number) {
    const user = await this.usersRepository.findOne({
      where: { telegramId },
      relations: ['roles'],
    });
    if (user && (!user.roles || user.roles.length === 0)) {
      await this.ensureUserHasRoles(user);
    }
    return user;
  }

  async confirmChannelJoin(telegramId: number) {
    const user = await this.usersRepository.findOne({
      where: { telegramId },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    let updated = false;
    if (!user.channelJoinedAt) {
      user.channelJoinedAt = new Date();
      await this.usersRepository.save(user);
      updated = true;
    }
    const total = await this.usersRepository.count({
      where: { channelJoinedAt: Not(IsNull()) },
    });
    return { updated, total, joinedAt: user.channelJoinedAt ?? null };
  }

  async getRecognitionCount(userId: number) {
    void userId;
    return 0;
  }

  async removeWithRelations(id: number) {
    const user = await this.usersRepository.findOne({
      where: { id },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    await this.donationTransactionsRepository
      .createQueryBuilder()
      .delete()
      .where('userId = :id', { id: user.id })
      .execute();

    await this.outboundMessagesRepository
      .createQueryBuilder()
      .delete()
      .where('userId = :id', { id: user.id })
      .execute();

    await this.ticketsRepository
      .createQueryBuilder()
      .delete()
      .where('userId = :id', { id: user.id })
      .execute();

    await this.usersRepository.delete(user.id);
    await this.clearUserCaches(user.telegramId);
    this.logger.debug(`Deleted user ${user.telegramId} and related records`);
    return { success: true };
  }

  private async clearUserCaches(telegramId: number) {
    if (!this.redis) return;
    const keys = [
      `bot:auth:${telegramId}`,
      `bot:donation:tether:${telegramId}`,
    ];
    try {
      await this.redis.del(...keys);
      await this.redis.publish(
        'bot:user:deleted',
        JSON.stringify({ telegramId }),
      );
      this.logger.debug(`Cleared bot caches for user ${telegramId}`);
    } catch (error) {
      this.logger.warn(
        `Failed to clear bot caches for user ${telegramId}: ${(error as Error).message}`,
      );
    }
  }

  private async publishUserUpdated(payload: {
    telegramId: number;
    event: 'rules_accepted';
    rulesAcceptedAt?: string;
    rulesAcceptedVersion?: number;
  }) {
    if (!this.redis) return;
    try {
      await this.redis.publish('bot:user:updated', JSON.stringify(payload));
      this.logger.debug(`Published bot:user:updated for user ${payload.telegramId}`);
    } catch (error) {
      this.logger.warn(
        `Failed to publish bot:user:updated for user ${payload.telegramId}: ${
          (error as Error).message
        }`,
      );
    }
  }

  async updateDonationCurrency(telegramId: number, currency: DonationCurrency) {
    const user = await this.usersRepository.findOne({
      where: { telegramId },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    user.donationCurrency = currency;
    await this.usersRepository.save(user);
    return this.serializeUser(user);
  }

  async acceptRules(telegramId: number, rulesVersion?: number) {
    const user = await this.usersRepository.findOne({
      where: { telegramId },
      relations: ['roles'],
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    const settings = await this.settingsService.findAll();
    const effectiveVersion =
      typeof rulesVersion === 'number' && rulesVersion > 0
        ? rulesVersion
        : settings.rulesVersion ?? 1;
    user.rulesAcceptedAt = new Date();
    user.rulesAcceptedVersion = effectiveVersion;
    await this.ensureUserHasRoles(user);
    await this.usersRepository.save(user);
    await this.publishUserUpdated({
      telegramId: user.telegramId,
      event: 'rules_accepted',
      rulesAcceptedAt: user.rulesAcceptedAt?.toISOString(),
      rulesAcceptedVersion: user.rulesAcceptedVersion,
    });
    return this.serializeUser(user);
  }

  async updateUser(dto: UpdateUserDto, options?: { allowAccessChanges?: boolean }) {
    const user = await this.usersRepository.findOne({
      where: { telegramId: dto.telegramId },
      relations: ['roles'],
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    const allowAccessChanges = options?.allowAccessChanges ?? false;
    const language = normalizeLanguage(dto.languageCode);
    if (language) {
      user.languageCode = language;
    }
    if (allowAccessChanges && dto.userType) {
      user.userType = dto.userType;
    }

    if (allowAccessChanges && dto.authUsername !== undefined) {
      const normalizedUsername = this.userAccessService.normalizeAuthUsername(dto.authUsername);
      if (normalizedUsername) {
        const duplicate = await this.usersRepository.findOne({
          where: { authUsername: normalizedUsername },
        });
        if (duplicate && duplicate.id !== user.id) {
          throw new BadRequestException('Auth username already in use');
        }
        user.authUsername = normalizedUsername;
      } else {
        user.authUsername = null;
      }
    }

    if (allowAccessChanges && dto.password) {
      user.authPasswordHash = await this.userAccessService.hashPassword(dto.password);
    }

    if (allowAccessChanges && dto.roleIds !== undefined) {
      const roles = await this.userAccessService.loadRolesByIds(dto.roleIds);
      if (roles.length !== dto.roleIds.length) {
        throw new BadRequestException('One or more roles do not exist');
      }
      user.roles =
        roles.length > 0
          ? roles
          : await this.userAccessService.getDefaultRolesForUserType(user.userType ?? 'regular');
    } else if (!user.roles?.length) {
      user.roles = await this.userAccessService.getDefaultRolesForUserType(user.userType ?? 'regular');
    }

    await this.usersRepository.save(user);
    return user;
  }

  async ensureAdminUser(options: {
    telegramId: number;
    username?: string | null;
    displayName?: string | null;
    languageCode?: string | null;
    authUsername: string;
    password: string;
  }) {
    const telegramId = Number(options.telegramId);
    if (!Number.isFinite(telegramId)) {
      throw new BadRequestException('Invalid admin telegramId');
    }
    const authUsername = this.userAccessService.normalizeAuthUsername(options.authUsername);
    if (!authUsername) {
      throw new BadRequestException('Admin auth username is required');
    }

    const language = normalizeLanguage(options.languageCode, 'fa');
    let user = await this.usersRepository.findOne({
      where: [{ authUsername }, { telegramId }],
      relations: ['roles'],
    });
    const isNew = !user;
    if (!user) {
      user = this.usersRepository.create({
        telegramId,
        username: options.username ?? null,
        displayName: options.displayName ?? options.username ?? null,
        languageCode: language,
        donationCurrency: 'toman',
        userType: 'admin',
      });
    } else {
      user.username = options.username ?? user.username ?? null;
      user.displayName = options.displayName ?? user.displayName ?? null;
      user.languageCode = language ?? user.languageCode ?? 'fa';
    }

    user.userType = 'admin';
    user.authUsername = authUsername;
    user.authPasswordHash = await this.userAccessService.hashPassword(options.password);
    user.roles = await this.userAccessService.getDefaultRolesForUserType('admin');
    await this.usersRepository.save(user);
    await this.ensureUserHasRoles(user);
    void isNew;
    return user;
  }

  async verifyCredentials(username: string, password: string) {
    return this.userAccessService.verifyCredentials(username, password);
  }

  private buildFilterQuery(
    filters?: UserFilterOptions,
    options?: { withRelations?: boolean },
  ): SelectQueryBuilder<User> {
    const query = this.usersRepository.createQueryBuilder('user');
    if (options?.withRelations !== false) {
      query.leftJoinAndSelect('user.roles', 'roles');
      query.distinct(true);
    }
    const normalizedSearch = filters?.search?.trim();
    if (normalizedSearch) {
      const search = `%${normalizedSearch}%`;
      query.andWhere(
        '(user.username ILIKE :search OR user.displayName ILIKE :search OR CAST(user.telegramId AS TEXT) ILIKE :search)',
        { search },
      );
    }
    const language = filters?.languageCode?.trim();
    if (language) {
      query.andWhere('user.languageCode = :language', { language });
    }
    query.orderBy('user.lastSeen', 'DESC');
    return query;
  }

  serializeUser(
    user: User,
    options?: {
      recognitionCount?: number;
    },
  ) {
    const recognitionCount =
      typeof options?.recognitionCount === 'number'
        ? options.recognitionCount
        : undefined;
    return {
      id: user.id,
      telegramId: user.telegramId,
      username: user.username ?? undefined,
      displayName: user.displayName ?? undefined,
      firstName: user.firstName ?? undefined,
      lastName: user.lastName ?? undefined,
      photoUrl: user.photoUrl ?? undefined,
      languageCode: user.languageCode,
      donationCurrency: user.donationCurrency ?? 'toman',
      recognitionCount,
      rulesAcceptedAt: user.rulesAcceptedAt ?? undefined,
      rulesAcceptedVersion: user.rulesAcceptedVersion ?? 0,
      channelJoinedAt: user.channelJoinedAt ?? undefined,
      createdAt: user.createdAt,
      lastSeen: user.lastSeen,
      userType: user.userType ?? 'regular',
      authUsername: user.authUsername ?? undefined,
      roles: (user.roles ?? []).map((role) => ({
        id: role.id,
        key: role.key,
        name: role.name,
        description: role.description ?? undefined,
        permissions: role.permissions ?? [],
      })),
      permissions: this.userAccessService.getUserPermissions(user),
    };
  }

  getUserPermissions(user: User): RbacPermission[] {
    return this.userAccessService.getUserPermissions(user);
  }

  hasPermission(user: User, permission: RbacPermission) {
    return this.userAccessService.hasPermission(user, permission);
  }

  async ensureUserHasRoles(user: User) {
    return this.userAccessService.ensureUserHasRoles(user);
  }
}
