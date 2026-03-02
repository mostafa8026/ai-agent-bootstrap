import { Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { REDIS_CLIENT } from '@app/utils/server';
import {
  BotStateService,
  PendingTetherSubmission,
} from '../common/bot-state.service';
import { DonationTransactionDto } from './donation.api';

@Injectable()
export class DonationCacheService {
  private readonly logger = new Logger(DonationCacheService.name);
  private readonly pendingTetherTtlSeconds = 12 * 60 * 60;

  constructor(
    private readonly state: BotStateService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  private pendingTetherKey(userId: number): string {
    return `bot:donation:tether:${userId}`;
  }

  async storeDonationDraft(
    userId: number,
    donation: DonationTransactionDto,
  ): Promise<void> {
    const title =
      typeof donation.option?.title === 'string'
        ? donation.option?.title
        : donation.option?.titleText ??
          (donation.option?.title ? Object.values(donation.option.title)[0] : undefined);
    await this.setPendingTetherSubmission(userId, {
      transactionId: donation.id,
      amount: donation.amount,
      currency: donation.currency,
      optionTitle: title,
    });
  }

  async setPendingTetherSubmission(
    userId: number,
    data: PendingTetherSubmission,
  ): Promise<void> {
    this.state.pendingTetherSubmissions.set(userId, data);
    try {
      await this.redis.setex(
        this.pendingTetherKey(userId),
        this.pendingTetherTtlSeconds,
        JSON.stringify(data),
      );
    } catch (error) {
      this.logger.warn(
        `Failed to persist pending tether submission for ${userId}: ${
          (error as Error).message
        }`,
      );
    }
  }

  async getPendingTetherSubmission(
    userId: number,
  ): Promise<PendingTetherSubmission | undefined> {
    const cached = this.state.pendingTetherSubmissions.get(userId);
    if (cached) {
      return cached;
    }
    try {
      const raw = await this.redis.get(this.pendingTetherKey(userId));
      if (!raw) {
        return undefined;
      }
      const parsed = JSON.parse(raw) as PendingTetherSubmission;
      if (!parsed || typeof parsed.transactionId !== 'number') {
        return undefined;
      }
      this.state.pendingTetherSubmissions.set(userId, parsed);
      return parsed;
    } catch (error) {
      this.logger.warn(
        `Failed to read pending tether submission for ${userId}: ${
          (error as Error).message
        }`,
      );
      return undefined;
    }
  }

  async clearPendingTetherSubmission(userId: number): Promise<void> {
    this.state.pendingTetherSubmissions.delete(userId);
    try {
      await this.redis.del(this.pendingTetherKey(userId));
    } catch (error) {
      this.logger.warn(
        `Failed to delete pending tether submission for ${userId}: ${
          (error as Error).message
        }`,
      );
    }
  }
}
