import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import jwt, { JwtPayload, Secret, SignOptions } from 'jsonwebtoken';
import type { StringValue } from 'ms';
import type { AuthenticatedUser } from './auth.types';
import { UsersService } from '../users/users.service';
import { RBAC_PERMISSIONS, type RbacPermission } from '@app/utils';
import { createHmac } from 'crypto';
import { BotAuthDto } from './dto/bot-auth.dto';
import { User } from '../users/entities/user.entity';

@Injectable()
export class AuthService {
  private readonly jwtSecret: Secret;
  private readonly refreshSecret: Secret;
  private readonly accessTtl: StringValue | number;
  private readonly refreshTtl: StringValue | number;

  constructor(
    private readonly usersService: UsersService,
    private readonly configService: ConfigService
  ) {
    this.jwtSecret =
      configService.get<string>('JWT_SECRET') || 'dev-secret';
    this.refreshSecret =
      configService.get<string>('REFRESH_SECRET') || this.jwtSecret;
    this.accessTtl = (configService.get<string>('JWT_TTL') || '7d') as StringValue;
    this.refreshTtl = (configService.get<string>('REFRESH_TTL') ||
      '30d') as StringValue;
  }

  async login(username: string, password: string) {
    const user = await this.usersService.verifyCredentials(username, password);
    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }
    await this.usersService.ensureUserHasRoles(user);
    return this.buildSession(user);
  }

  async validateToken(token: string): Promise<AuthenticatedUser | null> {
    try {
      const payload = jwt.verify(token, this.jwtSecret) as JwtPayload | string;
      const tokenType =
        typeof payload === 'string'
          ? null
          : typeof payload.tokenType === 'string'
          ? payload.tokenType
          : null;
      if (tokenType && tokenType !== 'access') return null;
      const userId = this.extractUserId(payload);
      if (!userId) return null;
      const user = await this.usersService.findById(userId);
      if (!user) return null;
      await this.usersService.ensureUserHasRoles(user);
      const serialized = this.usersService.serializeUser(user);
      return {
        id: serialized.id,
        telegramId: serialized.telegramId,
        username: serialized.username,
        displayName: serialized.displayName,
        authUsername: serialized.authUsername,
        roles: serialized.roles ?? [],
        permissions: serialized.permissions ??
          this.usersService.getUserPermissions(user) ?? [
            RBAC_PERMISSIONS.TelegramBasic,
          ],
      };
    } catch {
      return null;
    }
  }

  async getProfile(userId: number) {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    await this.usersService.ensureUserHasRoles(user);
    return this.usersService.serializeUser(user);
  }

  private signAccessToken(userId: number) {
    const options: SignOptions = { expiresIn: this.accessTtl };
    return jwt.sign(
      { sub: userId, tokenType: 'access' },
      this.jwtSecret as Secret,
      options
    );
  }

  private signRefreshToken(userId: number) {
    const options: SignOptions = { expiresIn: this.refreshTtl };
    return jwt.sign(
      { sub: userId, tokenType: 'refresh' },
      this.refreshSecret as Secret,
      options
    );
  }

  private extractUserId(payload: JwtPayload | string): number | null {
    if (typeof payload === 'string') {
      const parsed = Number(payload);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    }
    const normalized =
      typeof payload.sub === 'string' ? Number(payload.sub) : payload.sub;
    if (!Number.isFinite(normalized)) return null;
    const numericSub = Number(normalized);
    return numericSub > 0 ? numericSub : null;
  }

  private buildSession(
    user: User,
    options?: { fallbackPermissions?: RbacPermission[] | null }
  ) {
    const serialized = this.usersService.serializeUser(user);
    const permissions =
      serialized.permissions ??
      this.usersService.getUserPermissions(user) ??
      options?.fallbackPermissions ??
      [];
    return {
      token: this.signAccessToken(user.id),
      refreshToken: this.signRefreshToken(user.id),
      user: {
        ...serialized,
        permissions,
      },
    };
  }

  async refresh(refreshToken: string) {
    try {
      const payload = jwt.verify(
        refreshToken,
        this.refreshSecret
      ) as JwtPayload | string;
      const tokenType =
        typeof payload === 'string'
          ? null
          : typeof payload.tokenType === 'string'
          ? payload.tokenType
          : null;
      if (tokenType !== 'refresh') {
        throw new UnauthorizedException('Invalid refresh token');
      }
      const userId = this.extractUserId(payload);
      if (!userId) {
        throw new UnauthorizedException('Invalid refresh token');
      }
      const user = await this.usersService.findById(userId);
      if (!user) {
        throw new UnauthorizedException('User not found');
      }
      await this.usersService.ensureUserHasRoles(user);
      return this.buildSession(user, {
        fallbackPermissions: [RBAC_PERMISSIONS.TelegramBasic],
      });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }
  }

  async issueBotToken(dto: BotAuthDto) {
    const secret = this.configService.get<string>('BOT_AUTH_SECRET');
    if (!secret) {
      throw new UnauthorizedException('Bot auth not configured');
    }
    const ttlSecondsRaw = this.configService.get<string>('BOT_AUTH_TTL');
    const ttlSeconds = ttlSecondsRaw ? parseInt(ttlSecondsRaw, 10) : 3600;
    const maxAgeSeconds = Number.isFinite(ttlSeconds) && ttlSeconds > 0 ? ttlSeconds : 3600;

    const { telegramId, authData, hash } = dto;
    const computed = createHmac('sha256', secret).update(authData).digest('hex');
    if (computed !== hash) {
      throw new UnauthorizedException('Invalid bot signature');
    }

    // authData format: "<telegramId>:<timestamp>"
    const parts = authData.split(':');
    const ts = parts.length >= 2 ? Number(parts[1]) : NaN;
    const idInPayload = Number(parts[0]);
    if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > maxAgeSeconds) {
      throw new UnauthorizedException('Stale bot auth data');
    }
    if (Number.isFinite(idInPayload) && idInPayload !== telegramId) {
      throw new UnauthorizedException('Telegram ID mismatch');
    }

    const user = await this.usersService.findByTelegramId(telegramId);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    await this.usersService.ensureUserHasRoles(user);
    return this.buildSession(user, {
      fallbackPermissions: [RBAC_PERMISSIONS.TelegramBasic],
    });
  }
}
