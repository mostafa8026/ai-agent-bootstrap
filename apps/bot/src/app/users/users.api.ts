import { Injectable, Logger } from '@nestjs/common';
import { AxiosError } from 'axios';
import type { SupportedLang } from '@app/i18n';
import { BotApiService } from '../auth/bot-api.service';

export interface StartUserPayload {
  telegramId: number;
  username?: string;
  firstName?: string;
  lastName?: string;
  languageCode?: string;
  chatId?: number;
  messageId?: number;
  photoUrl?: string;
}

export type ChannelJoinConfirmResult = {
  updated?: boolean;
  total?: number;
  joinedAt?: string | null;
};

export interface UserProfile {
  id: number;
  telegramId: number;
  username?: string;
  displayName?: string;
  firstName?: string;
  lastName?: string;
  photoUrl?: string;
  languageCode?: string;
  userType?: 'admin' | 'regular';
  authUsername?: string | null;
  donationCurrency?: 'toman' | 'usd';
  recognitionCount?: number;
  createdAt?: string;
  lastSeen?: string;
  rulesAcceptedAt?: string;
  rulesAcceptedVersion?: number;
  channelJoinedAt?: string;
  isNew?: boolean;
}

export type RegisterUserResult =
  | { ok: true; user: UserProfile; status?: number }
  | { ok: false; status?: number };

@Injectable()
export class UsersApiService {
  private readonly logger = new Logger(UsersApiService.name);

  constructor(private readonly api: BotApiService) {}

  async registerUser(payload: StartUserPayload): Promise<RegisterUserResult> {
    try {
      const response = await this.api.post<UserProfile>(
        '/users/start',
        {
          ...payload,
          languageCode: payload.languageCode ?? 'fa',
        },
        payload.telegramId,
      );
      return { ok: true, user: response.data };
    } catch (error) {
      this.logger.debug(
        `Could not register user ${payload.telegramId}: ${(error as AxiosError).message}`,
      );
      return {
        ok: false,
        status: error instanceof AxiosError ? error.response?.status : undefined,
      };
    }
  }

  async getUserLanguage(telegramId: number): Promise<SupportedLang> {
    const profile = await this.fetchUserProfile(telegramId);
    const lang = profile?.languageCode?.toLowerCase().trim();
    if (!lang) return 'fa';
    if (lang.startsWith('fa')) return 'fa';
    if (lang.startsWith('en')) return 'en';
    if (lang.startsWith('ar')) return 'ar';
    return 'fa';
  }

  async updateUserLanguage(telegramId: number, languageCode: string) {
    try {
      await this.api.post(
        '/users/update',
        {
          telegramId,
          languageCode,
        },
        telegramId,
      );
    } catch (error) {
      this.logger.debug(
        `Could not update language for ${telegramId}: ${(error as AxiosError).message}`,
      );
    }
  }

  async fetchUserProfile(telegramId: number): Promise<UserProfile | null> {
    try {
      const response = await this.api.get<UserProfile>(`/users/by-telegram/${telegramId}`, telegramId);
      return response.data ?? null;
    } catch (error) {
      this.logger.debug(
        `Could not fetch user ${telegramId}: ${(error as AxiosError).message}`,
      );
      return null;
    }
  }

  async acceptRules(telegramId: number, rulesVersion?: number) {
    try {
      const response = await this.api.post<UserProfile>(
        '/users/rules/accept',
        {
          telegramId,
          rulesVersion,
        },
        telegramId,
      );
      return response.data ?? null;
    } catch (error) {
      this.logger.debug(
        `Could not record rules acceptance for user ${telegramId}: ${(error as AxiosError).message}`,
      );
      return null;
    }
  }

  async confirmChannelJoin(telegramId: number): Promise<ChannelJoinConfirmResult | null> {
    try {
      const response = await this.api.post<ChannelJoinConfirmResult>(
        '/users/channel/joined',
        {
          telegramId,
        },
        telegramId,
      );
      return response.data ?? null;
    } catch (error) {
      this.logger.debug(
        `Could not confirm channel join for ${telegramId}: ${(error as AxiosError).message}`,
      );
      return null;
    }
  }
}
