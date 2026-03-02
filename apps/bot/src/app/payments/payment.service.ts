import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Context } from 'telegraf';
import { SupportedLang } from '@app/i18n';
import { BotContextService } from '../common/bot-context.service';
import { BotStateService } from '../common/bot-state.service';

@Injectable()
export class PaymentService {
  constructor(
    private readonly context: BotContextService,
    private readonly state: BotStateService,
    private readonly configService: ConfigService,
  ) {}

  formatAmount(
    ctx: Context,
    amount: number,
    currency: 'toman' | 'usd',
    compact = false,
  ) {
    const lang = this.context.getLang(ctx) as SupportedLang;
    const locale = lang === 'fa' ? 'fa-IR' : lang === 'ar' ? 'ar' : 'en-US';
    const value = Number.isFinite(amount) ? amount : 0;
    const formatted = value.toLocaleString(locale, {
      minimumFractionDigits: currency === 'usd' && !compact ? 2 : 0,
      maximumFractionDigits: currency === 'usd' ? 2 : 0,
    });
    const unit =
      currency === 'usd'
        ? this.context.getCopy(ctx, 'donationUnitUsd')
        : this.context.getCopy(ctx, 'donationUnitToman');
    return currency === 'usd' ? `${unit}${formatted}` : `${formatted} ${unit}`;
  }

  currencyLabel(ctx: Context, currency: 'toman' | 'usd') {
    return currency === 'usd'
      ? this.context.getCopy(ctx, 'donationCurrencyUsd')
      : this.context.getCopy(ctx, 'donationCurrencyToman');
  }

  buildTetherQrUrl(wallet: string): string {
    const size = 360;
    const encoded = encodeURIComponent(wallet || '');
    return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encoded}`;
  }

  getTetherPendingMinutes(): number {
    const raw = this.configService.get<string>(
      'TETHER_PENDING_TIMEOUT_MINUTES',
      '30',
    );
    const parsed = parseInt(raw ?? '30', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 30;
  }

  getPreferredCurrency(
    userId?: number,
    fallback: 'toman' | 'usd' = 'toman',
  ) {
    if (!userId) return fallback;
    const profile = this.state.userProfiles.get(userId);
    if (
      profile?.donationCurrency === 'usd' ||
      profile?.donationCurrency === 'toman'
    ) {
      return profile.donationCurrency;
    }
    return fallback;
  }

  setPreferredCurrency(userId: number, currency: 'toman' | 'usd') {
    const profile = this.state.userProfiles.get(userId);
    if (profile) {
      profile.donationCurrency = currency;
      this.state.userProfiles.set(userId, profile);
    }
  }
}
