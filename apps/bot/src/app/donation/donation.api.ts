import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { AxiosError } from 'axios';
import { BotApiService } from '../auth/bot-api.service';

export interface DonationOptionDto {
  id: number;
  title: Record<string, string>;
  titleText?: string;
  amountToman: number;
  amountUsd: number;
  sortOrder: number;
  active: boolean;
}

export interface DonationTotals {
  toman: number;
  usd: number;
}

export interface DonationTransactionDto {
  id: number;
  userId?: number;
  optionId?: number;
  kind?: 'donation';
  currency: 'toman' | 'usd';
  amount: number;
  provider: 'zarinpal' | 'tether';
  status: 'pending' | 'completed' | 'failed' | 'cancelled';
  reference?: string;
  gatewayUrl?: string;
  metadata?: Record<string, unknown>;
  completedAt?: string;
  createdAt?: string;
  option?: { id: number; title: Record<string, string>; titleText?: string };
  user?: {
    id?: number;
    telegramId?: number;
    username?: string;
    displayName?: string;
  };
}

export interface DonationSummary {
  currencyPreference: 'toman' | 'usd';
  totals: DonationTotals;
  options: DonationOptionDto[];
  recent: DonationTransactionDto[];
  latest?: DonationTransactionDto[];
}

@Injectable()
export class DonationApiService {
  private readonly logger = new Logger(DonationApiService.name);

  constructor(
    private readonly api: BotApiService,
  ) {}

  async fetchDonationSummary(telegramId: number): Promise<DonationSummary | null> {
    try {
      const response = await this.api.get<DonationSummary>(
        `/donations/user/${telegramId}/summary`,
        telegramId,
      );
      return response.data ?? null;
    } catch (error) {
      this.logger.debug(
        `Could not fetch donation summary for ${telegramId}: ${(error as AxiosError).message}`,
      );
      return null;
    }
  }

  async updateDonationCurrency(telegramId: number, currency: 'toman' | 'usd') {
    try {
      await this.api.post(
        '/users/currency',
        { telegramId, currency },
        telegramId,
      );
      return true;
    } catch (error) {
      this.logger.debug(
        `Could not update donation currency for ${telegramId}: ${(error as AxiosError).message}`,
      );
      return false;
    }
  }

  async startDonation(payload: {
    telegramId: number;
    optionId: number;
    currency?: 'toman' | 'usd';
  }): Promise<DonationTransactionDto> {
    try {
      const response = await this.api.post<DonationTransactionDto>(
        '/donations',
        payload,
        payload.telegramId,
      );
      return response.data;
    } catch (error) {
      const message =
        error instanceof AxiosError && error.response
          ? error.message
          : 'Donation service unavailable';
      throw new ServiceUnavailableException(message);
    }
  }

  async submitTetherHash(
    transactionId: number,
    txHash: string,
  ): Promise<{ transaction: DonationTransactionDto | null; verification?: Record<string, unknown> }> {
    try {
      const response = await this.api.post<{
        transaction: DonationTransactionDto;
        verification?: Record<string, unknown>;
      }>(`/donations/${transactionId}/tether`, { txHash });
      return {
        transaction: response.data?.transaction ?? null,
        verification: response.data?.verification,
      };
    } catch (error) {
      this.logger.debug(
        `Could not submit tether hash for ${transactionId}: ${(error as AxiosError).message}`,
      );
      throw new ServiceUnavailableException('Unable to verify tether payment');
    }
  }
}
