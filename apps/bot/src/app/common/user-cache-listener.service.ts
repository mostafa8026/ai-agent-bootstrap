import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { REDIS_CLIENT } from '@app/utils/server';
import type Redis from 'ioredis';
import { BotStateService } from './bot-state.service';
import { DonationCacheService } from '../donation/donation-cache.service';

@Injectable()
export class UserCacheListenerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(UserCacheListenerService.name);
  private subscriber?: Redis;

  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly state: BotStateService,
    private readonly donationCache: DonationCacheService,
  ) {}

  async onModuleInit() {
    this.subscriber = this.redis.duplicate();
    this.subscriber.on('message', (channel, message) => {
      if (channel === 'bot:user:deleted') {
        this.logger.debug(`Received bot:user:deleted -> ${message}`);
        this.handleUserDeleted(message).catch((error) => {
          this.logger.warn(
            `Failed to handle user deletion message "${message}": ${
              (error as Error).message ?? 'unknown'
            }`,
          );
        });
        return;
      }
      if (channel === 'bot:user:updated') {
        this.logger.debug(`Received bot:user:updated -> ${message}`);
        this.handleUserUpdated(message).catch((error) => {
          this.logger.warn(
            `Failed to handle user update message "${message}": ${
              (error as Error).message ?? 'unknown'
            }`,
          );
        });
      }
    });
    try {
      await this.subscriber.subscribe('bot:user:deleted', 'bot:user:updated');
      this.logger.log('Subscribed to bot:user cache events');
    } catch (error) {
      this.logger.warn(
        `Could not subscribe to bot:user cache events: ${(error as Error).message}`,
      );
    }
  }

  async onModuleDestroy() {
    try {
      await this.subscriber?.quit();
    } catch {
      // ignore teardown errors
    }
  }

  private async handleUserDeleted(raw: string) {
    const parsed = this.safeParse(raw);
    const telegramId = this.normalizeTelegramId(parsed?.telegramId);
    if (!telegramId) {
      this.logger.warn(
        `bot:user:deleted payload missing telegramId: ${raw.slice(0, 200)}`,
      );
      return;
    }
    this.state.clearUserState(telegramId);
    await Promise.all([
      this.logWrap(
        'clearPendingTether',
        telegramId,
        () => this.donationCache.clearPendingTetherSubmission(telegramId),
      ),
    ]);
    this.logger.debug(`Cleared local bot caches for user ${telegramId}`);
  }

  private async handleUserUpdated(raw: string) {
    const parsed = this.safeParse(raw);
    if (parsed?.event !== 'rules_accepted') {
      return;
    }
    const telegramId = this.normalizeTelegramId(parsed?.telegramId);
    if (!telegramId) {
      this.logger.warn(
        `bot:user:updated payload missing telegramId: ${raw.slice(0, 200)}`,
      );
      return;
    }

    const cached = this.state.userProfiles.get(telegramId);
    if (cached) {
      const next = { ...cached };
      if (typeof parsed?.rulesAcceptedAt === 'string') {
        next.rulesAcceptedAt = parsed.rulesAcceptedAt;
      }
      if (typeof parsed?.rulesAcceptedVersion === 'number') {
        next.rulesAcceptedVersion = parsed.rulesAcceptedVersion;
      }
      this.state.userProfiles.set(telegramId, next);
    }
    this.state.rulesPrompts.delete(telegramId);
    this.logger.debug(`Updated local bot caches for user ${telegramId}`);
  }

  private safeParse(payload: string): Record<string, unknown> | null {
    try {
      return JSON.parse(payload) as Record<string, unknown>;
    } catch {
      return null;
    }
  }

  private normalizeTelegramId(value: unknown): number | null {
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === 'string') {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
  }

  private async logWrap(label: string, telegramId: number, fn: () => Promise<void>) {
    try {
      await fn();
      this.logger.debug(`[${label}] cleared for user ${telegramId}`);
    } catch (error) {
      this.logger.warn(
        `[${label}] failed for user ${telegramId}: ${(error as Error).message}`,
      );
    }
  }
}
