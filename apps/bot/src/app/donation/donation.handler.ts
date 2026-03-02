import { Injectable, Logger } from '@nestjs/common';
import { Context } from 'telegraf';
import { marked } from 'marked';
import { formatHtmlForTelegram } from '@app/telegram-html';
import {
  DonationApiService,
  DonationOptionDto,
  DonationSummary,
  DonationTransactionDto,
} from './donation.api';
import { BotContextService } from '../common/bot-context.service';
import { UserProfile } from '../users/users.api';
import { DonationCacheService } from './donation-cache.service';
import { PaymentService } from '../payments/payment.service';
import { SettingsApiService, SettingsConfig } from '../settings/settings.api';

type DonationMenuOptions = {
  showLatest?: boolean;
  useInline?: boolean;
};

@Injectable()
export class DonationHandler {
  private readonly logger = new Logger(DonationHandler.name);

  constructor(
    private readonly context: BotContextService,
    private readonly donationApi: DonationApiService,
    private readonly donationCache: DonationCacheService,
    private readonly paymentService: PaymentService,
    private readonly settingsApi: SettingsApiService,
  ) {}

  async handleMenuDonate(ctx: Context, options?: { fromCallback?: boolean }) {
    const user = await this.context.ensureUser(ctx, {
      promptIfMissing: true,
      notifyInvalid: false,
    });
    if (!user) {
      if (options?.fromCallback) {
        await ctx.answerCbQuery(this.context.getCopy(ctx, 'authRequiredShort'));
      }
      return;
    }
    if (options?.fromCallback) {
      await ctx.answerCbQuery();
    }
    await this.showDonationMenu(ctx, user, { showLatest: true, useInline: false });
  }

  async handleDonationOption(ctx: Context, optionId: number | null) {
    const user = await this.context.ensureUser(ctx, {
      promptIfMissing: true,
      notifyInvalid: true,
    });
    if (!user) {
      await ctx.answerCbQuery(this.context.getCopy(ctx, 'authRequiredShort'));
      return;
    }
    await ctx.answerCbQuery();
    if (!optionId) {
      await ctx.reply(this.context.getCopy(ctx, 'donationUnavailable'));
      return;
    }

    const summary = await this.donationApi.fetchDonationSummary(user.telegramId);
    if (summary?.currencyPreference) {
      this.paymentService.setPreferredCurrency(
        user.telegramId,
        summary.currencyPreference,
      );
    }
    const currency =
      summary?.currencyPreference ??
      this.paymentService.getPreferredCurrency(user.telegramId, 'toman');
    const settings = await this.settingsApi.fetchSettings();
    if (!this.isOnlineFlowEnabled(settings, currency)) {
      await ctx.reply(this.context.getCopy(ctx, 'donationUnavailable'));
      return;
    }

    try {
      const donation = await this.donationApi.startDonation({
        telegramId: user.telegramId,
        optionId,
        currency,
      });
      if (donation.provider === 'zarinpal') {
        const amountLabel = this.paymentService.formatAmount(
          ctx,
          donation.amount,
          donation.currency,
        );
        const optionLabel = this.resolveOptionTitle(
          ctx,
          summary?.options.find((opt) => opt.id === optionId)?.title ??
            donation.option?.title ??
            donation.option?.titleText,
        );
        await ctx.reply(
          this.context.getCopy(ctx, 'donationPayLink')
            .replace('{amount}', amountLabel)
            .replace('{option}', optionLabel),
          {
            reply_markup: {
              inline_keyboard: [
                donation.gatewayUrl
                  ? [
                      {
                        text: this.context.getCopy(ctx, 'donationOpenPayment'),
                        url: donation.gatewayUrl,
                      },
                    ]
                  : [],
              ].filter((row) => row.length),
            },
          }
        );
      } else {
        const wallet =
          (donation.metadata as { walletAddress?: string })?.walletAddress ??
          '—';
        const network =
          (donation.metadata as { network?: string })?.network ?? 'TRON';
        const minutes = this.paymentService.getTetherPendingMinutes();
        const instructions = this.context
          .getCopy(ctx, 'donationTetherInstructions')
          .replace(
            '{amount}',
            this.paymentService.formatAmount(ctx, donation.amount, donation.currency)
          )
          .replace('{wallet}', wallet)
          .replace('{network}', network)
          .replace('{minutes}', `${minutes}`);
        const qrUrl = this.paymentService.buildTetherQrUrl(wallet);
        try {
          await ctx.replyWithPhoto({ url: qrUrl }, { caption: instructions });
        } catch (error) {
          this.logger.warn(
            `Failed to send QR image: ${(error as Error).message}`
          );
          await ctx.reply(instructions);
        }
      }
    } catch (error) {
      this.logger.warn(`Donation start failed: ${(error as Error).message}`);
      await ctx.reply(this.context.getCopy(ctx, 'donationUnavailable'));
    }
  }

  async handleDonationCurrency(ctx: Context, currency: 'toman' | 'usd') {
    const user = await this.context.ensureUser(ctx, {
      promptIfMissing: true,
      notifyInvalid: false,
    });
    if (!user || !currency) {
      await ctx.answerCbQuery(this.context.getCopy(ctx, 'authRequiredShort'));
      return;
    }
    await this.donationApi.updateDonationCurrency(user.telegramId, currency);
    if (ctx.from?.id) {
      this.paymentService.setPreferredCurrency(ctx.from.id, currency);
    }
    await ctx.answerCbQuery(this.context.getCopy(ctx, 'donationPreferenceSaved'));
    await this.showDonationMenu(ctx, user, { useInline: true });
  }

  async handleDonationTxRequest(ctx: Context, transactionId?: number) {
    this.logger.log(`Handling donation tx request for tx ID: ${transactionId}`);
    const user = await this.context.ensureUser(ctx, {
      promptIfMissing: true,
      notifyInvalid: true,
    });
    if (!user) {
      await ctx.answerCbQuery(this.context.getCopy(ctx, 'authRequiredShort'));
      return;
    }
    await ctx.answerCbQuery();
    await ctx.reply(this.context.getCopy(ctx, 'donationTxAutoConfirm'));
  }

  async handlePendingSubmission(ctx: Context, incomingText?: string) {
    this.logger.log(`Handling pending donation submission`);
    const userId = ctx.from?.id;
    if (!userId) return false;
    if (!incomingText || incomingText.startsWith('/')) {
      return false;
    }
    const pendingDonation =
      await this.donationCache.getPendingTetherSubmission(userId);
    this.logger.log(
      `Found pending donation submission: ${JSON.stringify(pendingDonation)}`
    );
    if (!pendingDonation) {
      return false;
    }

    await ctx.reply(this.context.getCopy(ctx, 'donationTxChecking'));
    try {
      const result = await this.donationApi.submitTetherHash(
        pendingDonation.transactionId,
        incomingText
      );
      if (result?.transaction?.status === 'completed') {
        const amountLabel = this.paymentService.formatAmount(
          ctx,
          pendingDonation.amount || result.transaction.amount,
          (result.transaction.currency as 'toman' | 'usd') ??
            pendingDonation.currency,
        );
        await ctx.reply(
          this.context.getCopy(ctx, 'donationTxVerified').replace(
            '{amount}',
            amountLabel
          )
        );
        await this.donationCache.clearPendingTetherSubmission(userId);
        return true;
      }
      await ctx.reply(this.context.getCopy(ctx, 'donationTxPending'));
    } catch (error) {
      this.logger.warn(
        `Tether hash submit failed: ${(error as Error).message}`
      );
      await ctx.reply(this.context.getCopy(ctx, 'donationTxFailed'));
    }
    await this.donationCache.clearPendingTetherSubmission(userId);
    return true;
  }

  async showDonationMenu(
    ctx: Context,
    profile?: UserProfile | null,
    options?: DonationMenuOptions,
  ) {
    const user =
      profile ??
      (await this.context.ensureUser(ctx, {
        promptIfMissing: true,
        notifyInvalid: true,
      }));
    if (!user) {
      return;
    }
    const summary = await this.donationApi.fetchDonationSummary(user.telegramId);
    if (summary?.currencyPreference) {
      this.paymentService.setPreferredCurrency(
        user.telegramId,
        summary.currencyPreference,
      );
    }
    if (!summary || !summary.options?.length) {
      await ctx.reply(this.context.getCopy(ctx, 'donationNoOptions'));
      return;
    }
    const settings = await this.settingsApi.fetchSettings();
    if (options?.showLatest) {
      const latestMessage = this.buildLatestDonationsMessage(ctx, summary);
      if (latestMessage) {
        await ctx.reply(latestMessage, { parse_mode: 'HTML' });
      }
    }
    await this.renderDonationMenu(ctx, summary, settings, options);
  }

  private async renderDonationMenu(
    ctx: Context,
    summary: DonationSummary,
    settings: SettingsConfig,
    options?: DonationMenuOptions,
  ) {
    const currency =
      summary?.currencyPreference ??
      this.paymentService.getPreferredCurrency(ctx.from?.id ?? undefined, 'toman');
    const title = this.resolveLocalizedSetting(
      ctx,
      settings.donationTitleFa,
      settings.donationTitleEn,
      settings.donationTitleAr,
      this.context.getCopy(ctx, 'donationIntro'),
    );
    const motivation = this.context.getCopy(ctx, 'donationMotivation');
    const description =
      currency === 'usd'
        ? this.resolveLocalizedSetting(
            ctx,
            settings.donationDescriptionUsdFa,
            settings.donationDescriptionUsdEn,
            settings.donationDescriptionUsdAr,
          )
        : this.resolveLocalizedSetting(
            ctx,
            settings.donationDescriptionTomanFa,
            settings.donationDescriptionTomanEn,
            settings.donationDescriptionTomanAr,
          );
    const escapedTitle = this.escapeHtml(title);
    const escapedMotivation = this.escapeHtml(motivation);
    const descriptionHtml = this.renderTelegramMarkdown(description);
    const textParts = [escapedTitle, escapedMotivation].filter(Boolean);
    const message = descriptionHtml
      ? [...textParts, `<blockquote expandable>${descriptionHtml}</blockquote>`]
          .filter(Boolean)
          .join('\n')
      : textParts.join('\n');

    const keyboard: { text: string; callback_data: string }[][] = [];
    if (this.isOnlineFlowEnabled(settings, currency)) {
      keyboard.push(
        ...summary.options.map((option) => [
          {
            text: this.buildDonationOptionLabel(ctx, option, currency),
            callback_data: `donation:option:${option.id}`,
          },
        ]),
      );
    }
    keyboard.push(
      [
        {
          text:
            currency === 'toman'
              ? `✅ ${this.paymentService.currencyLabel(ctx, 'toman')}`
              : this.paymentService.currencyLabel(ctx, 'toman'),
          callback_data: 'donation:currency:toman',
        },
        {
          text:
            currency === 'usd'
              ? `✅ ${this.paymentService.currencyLabel(ctx, 'usd')}`
              : this.paymentService.currencyLabel(ctx, 'usd'),
          callback_data: 'donation:currency:usd',
        },
      ],
      [{ text: this.context.getCopy(ctx, 'menuBack'), callback_data: 'menu:back' }],
    );

    const useInline = options?.useInline ?? true;
    if (useInline) {
      await this.context.respondInline(
        ctx,
        message,
        { inline_keyboard: keyboard },
        'HTML',
      );
      return;
    }
    await ctx.reply(message, {
      reply_markup: { inline_keyboard: keyboard },
      parse_mode: 'HTML',
    });
  }

  private buildDonationOptionLabel(
    ctx: Context,
    option: DonationOptionDto,
    currency: 'toman' | 'usd'
  ) {
    const amount = currency === 'usd' ? option.amountUsd : option.amountToman;
    const title = this.resolveOptionTitle(ctx, option.title ?? option.titleText);
    const prefix = this.context.getCopy(ctx, 'donationOnlinePrefix');
    const labelPrefix = prefix ? `${prefix} ` : '';
    return `${labelPrefix}${title} • ${this.paymentService.formatAmount(
      ctx,
      amount,
      currency,
      true,
    )}`;
  }

  private resolveOptionTitle(
    ctx: Context,
    title?: string | Record<string, string>,
  ) {
    if (!title) {
      return this.context.getCopy(ctx, 'donationGenericOption');
    }
    if (typeof title === 'string') {
      return title;
    }
    const lang = this.context.getLang(ctx);
    if (lang && title[lang]) {
      return title[lang];
    }
    const secondary = lang?.startsWith('fa') ? title.en : title.fa;
    return (
      secondary ??
      Object.values(title)[0] ??
      this.context.getCopy(ctx, 'donationGenericOption')
    );
  }

  private buildLatestDonationsMessage(ctx: Context, summary: DonationSummary) {
    const latest = summary.latest ?? [];
    if (!latest.length) return null;
    const title = this.context.getCopy(ctx, 'donationLatestTitle');
    const template = this.context.getCopy(ctx, 'donationLatestLine');
    const lines = latest.map((donation) => {
      const titleValue = this.escapeHtml(
        this.normalizeInlineText(this.resolveLatestDonationTitle(ctx, donation))
      );
      const nameValue = this.escapeHtml(
        this.normalizeInlineText(this.resolveDonorName(ctx, donation))
      );
      const amountValue = this.escapeHtml(this.paymentService.formatAmount(
        ctx,
        donation.amount,
        donation.currency,
        true,
      ));
      return template
        .replace('{title}', titleValue)
        .replace('{name}', nameValue)
        .replace('{amount}', amountValue);
    });
    return [title, ...lines].filter(Boolean).join('\n');
  }

  private resolveLatestDonationTitle(ctx: Context, donation: DonationTransactionDto) {
    const metadata = donation.metadata as Record<string, unknown> | undefined;
    const source =
      donation.option?.title ??
      (metadata?.optionTitles as Record<string, string> | undefined) ??
      (metadata?.optionTitle as string | undefined) ??
      donation.option?.titleText;
    return this.resolveOptionTitle(ctx, source);
  }

  private resolveDonorName(ctx: Context, donation: DonationTransactionDto) {
    const user = donation.user;
    const displayName = user?.displayName?.trim();
    if (displayName) return displayName;
    const username = user?.username?.trim();
    if (username) return `@${username}`;
    const metadata = donation.metadata as Record<string, unknown> | undefined;
    const mobile =
      typeof metadata?.mobile === 'string'
        ? metadata.mobile
        : typeof metadata?.phone === 'string'
          ? metadata.phone
          : typeof metadata?.msisdn === 'string'
            ? metadata.msisdn
            : undefined;
    const fallback = mobile || (user?.telegramId ? `${user.telegramId}` : '');
    return fallback ? this.maskIdentifier(fallback) : '—';
  }

  private maskIdentifier(value: string) {
    const trimmed = value.trim();
    const normalized = trimmed.replace(/\s+/g, '');
    if (!/^\+?\d+$/.test(normalized)) {
      return trimmed;
    }
    const digits = normalized.replace(/^\+/, '');
    if (digits.length <= 4) return digits;
    const prefixLen = Math.min(3, Math.max(1, Math.floor(digits.length / 3)));
    const suffixLen = 2;
    const maskedCount = Math.max(2, digits.length - prefixLen - suffixLen);
    return `${digits.slice(0, prefixLen)}${'*'.repeat(maskedCount)}${digits.slice(-suffixLen)}`;
  }

  private normalizeInlineText(value: string) {
    return value.replace(/\s+/g, ' ').trim();
  }

  private resolveLocalizedSetting(
    ctx: Context,
    fa?: string,
    en?: string,
    ar?: string,
    fallback?: string,
  ) {
    const lang = this.context.getLang(ctx);
    if (lang?.startsWith('fa')) {
      return fa || fallback || en || ar || '';
    }
    if (lang?.startsWith('ar')) {
      return ar || fallback || fa || en || '';
    }
    return en || fallback || fa || ar || '';
  }

  private isOnlineFlowEnabled(settings: SettingsConfig, currency: 'toman' | 'usd') {
    return currency === 'usd'
      ? settings.donationOnlineEnabledUsd !== false
      : settings.donationOnlineEnabledToman !== false;
  }

  private escapeHtml(text: string) {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private renderTelegramMarkdown(input?: string) {
    const source = input?.trim();
    if (!source) return '';
    const rendered = marked.parse(source, { gfm: true, breaks: true });
    return formatHtmlForTelegram(typeof rendered === 'string' ? rendered : '');
  }
}
