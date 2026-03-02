import { Injectable } from '@nestjs/common';
import { SupportedLang } from '@app/i18n';
import { UserProfile } from '../users/users.api';

export type PendingTetherSubmission = {
  transactionId: number;
  amount: number;
  currency: 'toman' | 'usd';
  optionTitle?: string;
};

@Injectable()
export class BotStateService {
  readonly pendingTicketMessages = new Map<
    number,
    {
      stage: 'awaiting_message' | 'awaiting_attachment';
      text?: string;
      ticketPublicId?: string;
      promptMessageId?: number;
      attachmentUrl?: string;
      attachmentType?: string;
    }
  >();
  readonly ticketListState = new Map<number, { filter: 'open' | 'all'; page: number }>();
  readonly photoCache = new Map<number, string | null>();
  readonly languagePreference = new Map<number, SupportedLang>();
  readonly pendingStartLanguageSelection = new Map<
    number,
    {
      wasUnknownUser: boolean;
      startMessageId?: number;
    }
  >();
  readonly userProfiles = new Map<number, UserProfile>();
  readonly pendingTetherSubmissions = new Map<number, PendingTetherSubmission>();
  readonly rulesPrompts = new Map<
    number,
    { chatId: number; messageId: number; version: number }
  >();

  clearUserState(userId: number) {
    this.pendingTicketMessages.delete(userId);
    this.ticketListState.delete(userId);
    this.photoCache.delete(userId);
    this.languagePreference.delete(userId);
    this.pendingStartLanguageSelection.delete(userId);
    this.userProfiles.delete(userId);
    this.pendingTetherSubmissions.delete(userId);
    this.rulesPrompts.delete(userId);
  }
}
