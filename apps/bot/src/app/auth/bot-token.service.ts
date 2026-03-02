import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { createHmac } from 'crypto';
import { REDIS_CLIENT } from '@app/utils/server';
import type Redis from 'ioredis';

type CachedTokens = {
  accessToken?: string | null;
  refreshToken?: string | null;
  accessExp?: number | null;
  refreshExp?: number | null;
};

@Injectable()
export class BotTokenService {
  private readonly logger = new Logger(BotTokenService.name);
  private readonly ttlSeconds: number;
  private readonly secret: string | null;

  constructor(
    private readonly httpService: HttpService,
    private readonly config: ConfigService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {
    const ttl = parseInt(this.config.get<string>('BOT_AUTH_TTL', '3600'), 10);
    this.ttlSeconds = Number.isFinite(ttl) && ttl > 0 ? ttl : 3600;
    this.secret = this.config.get<string>('BOT_AUTH_SECRET') ?? null;
  }

  private cacheKey(telegramId: number) {
    return `bot:auth:${telegramId}`;
  }

  private sign(telegramId: number, timestamp: number) {
    if (!this.secret) return null;
    const authData = `${telegramId}:${timestamp}`;
    const hash = createHmac('sha256', this.secret).update(authData).digest('hex');
    return { authData, hash };
  }

  private decodeExpiry(token?: string | null): number | null {
    if (!token) return null;
    const parts = token.split('.');
    if (parts.length < 2) return null;
    try {
      const padded = this.padBase64(parts[1]);
      const payload = JSON.parse(
        Buffer.from(padded, 'base64').toString('utf8')
      ) as { exp?: number | string };
      const exp =
        typeof payload.exp === 'number'
          ? payload.exp
          : typeof payload.exp === 'string'
          ? Number(payload.exp)
          : null;
      return Number.isFinite(exp) ? Number(exp) : null;
    } catch {
      return null;
    }
  }

  private padBase64(value: string) {
    const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
    const paddingNeeded = (4 - (normalized.length % 4)) % 4;
    return normalized + '='.repeat(paddingNeeded);
  }

  private computeCacheTtl(accessExp?: number | null, refreshExp?: number | null) {
    const now = Math.floor(Date.now() / 1000);
    const candidates = [accessExp, refreshExp].filter(
      (exp): exp is number => typeof exp === 'number' && exp > now
    );
    if (candidates.length === 0) {
      return this.ttlSeconds;
    }
    return Math.max(...candidates) - now;
  }

  private async cacheTokens(
    telegramId: number,
    accessToken: string,
    refreshToken?: string | null
  ) {
    const accessExp = this.decodeExpiry(accessToken);
    const refreshExp = this.decodeExpiry(refreshToken);
    const ttl = this.computeCacheTtl(accessExp, refreshExp);
    const payload: CachedTokens = {
      accessToken,
      refreshToken: refreshToken ?? null,
      accessExp,
      refreshExp,
    };
    const serialized = JSON.stringify(payload);
    const ttlSeconds = Math.max(1, Math.round(ttl));
    await this.redis.setex(this.cacheKey(telegramId), ttlSeconds, serialized);
  }

  private async readCachedTokens(telegramId: number): Promise<CachedTokens | null> {
    const raw = await this.redis.get(this.cacheKey(telegramId));
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as CachedTokens;
      if (typeof parsed === 'object' && parsed) {
        return parsed;
      }
    } catch {
      // fall through to handle legacy plain-string cache values
    }
    return {
      accessToken: raw,
      refreshToken: null,
      accessExp: this.decodeExpiry(raw),
      refreshExp: null,
    };
  }

  private isExpired(exp?: number | null, skewSeconds = 15) {
    if (!exp) return true;
    const now = Math.floor(Date.now() / 1000);
    return exp - skewSeconds <= now;
  }

  private async refreshWithToken(telegramId: number, refreshToken: string) {
    try {
      const response = await firstValueFrom(
        this.httpService.post<{ token?: string; refreshToken?: string }>(
          '/auth/refresh',
          { refreshToken }
        ),
      );
      const token = response.data?.token;
      const nextRefreshToken = response.data?.refreshToken ?? refreshToken;
      if (token) {
        await this.cacheTokens(telegramId, token, nextRefreshToken);
        return token;
      }
    } catch (error) {
      this.logger.warn(`Failed to refresh bot token: ${(error as Error).message}`);
    }
    return null;
  }

  private async fetchNewToken(telegramId: number): Promise<string | null> {
    if (!this.secret) {
      this.logger.warn('BOT_AUTH_SECRET is not set; cannot fetch bot token');
      return null;
    }
    try {
      const now = Math.floor(Date.now() / 1000);
      const signed = this.sign(telegramId, now);
      if (!signed) return null;

      const response = await firstValueFrom(
        this.httpService.post<{ token?: string; refreshToken?: string }>('/auth/bot-token', {
          telegramId,
          authData: signed.authData,
          hash: signed.hash,
        }),
      );
      const token = response.data?.token;
      const refreshToken = response.data?.refreshToken;
      if (token) {
        await this.cacheTokens(telegramId, token, refreshToken);
        return token;
      }
      return null;
    } catch (error) {
      this.logger.warn(`Failed to fetch bot token: ${(error as Error).message}`);
      return null;
    }
  }

  async getToken(telegramId: number): Promise<string | null> {
    const cached = await this.readCachedTokens(telegramId);
    if (cached?.accessToken && !this.isExpired(cached.accessExp)) {
      return cached.accessToken;
    }

    if (cached?.refreshToken && !this.isExpired(cached.refreshExp)) {
      const refreshed = await this.refreshWithToken(telegramId, cached.refreshToken);
      if (refreshed) return refreshed;
    }

    return this.fetchNewToken(telegramId);
  }
}
