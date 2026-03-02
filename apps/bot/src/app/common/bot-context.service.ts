import { Injectable, Logger } from '@nestjs/common';
import { I18nService, SupportedLang } from '@app/i18n';
import { CallbackQuery } from 'telegraf/typings/core/types/typegram';
import { Context } from 'telegraf';
import {
  StartUserPayload,
  UserProfile,
  UsersApiService,
} from '../users/users.api';
import { BotStateService } from './bot-state.service';
import { BotTokenService } from '../auth/bot-token.service';

@Injectable()
export class BotContextService {
  private readonly logger = new Logger(BotContextService.name);

  constructor(
    private readonly i18n: I18nService,
    private readonly usersApi: UsersApiService,
    private readonly state: BotStateService,
    private readonly botTokenService: BotTokenService,
  ) {}

  getUserPayload(ctx: Context, messageId?: number): StartUserPayload {
    return {
      telegramId: ctx.from?.id ?? 0,
      username: ctx.from?.username ?? undefined,
      firstName: ctx.from?.first_name ?? undefined,
      lastName: ctx.from?.last_name ?? undefined,
      languageCode: this.getLang(ctx),
      chatId: ctx.chat?.id,
      messageId,
      photoUrl: this.state.photoCache.get(ctx.from?.id ?? 0) ?? undefined,
    };
  }

  async ensureUser(
    ctx: Context,
    options?: {
      promptIfMissing?: boolean;
      notifyInvalid?: boolean;
    }
  ): Promise<UserProfile | null> {
    const user = ctx.from;
    if (!user?.id) {
      return null;
    }

    const userId = user.id;
    const promptIfMissing = options?.promptIfMissing ?? true;
    const cached = this.state.userProfiles.get(userId);
    if (cached) {
      this.setLanguagePreference(userId, cached.languageCode);
      return cached;
    }

    if (!this.state.languagePreference.has(userId)) {
      const persistedLang = await this.usersApi.getUserLanguage(userId);
      this.setLanguagePreference(userId, persistedLang);
    }

    const photoUrl = await this.getUserPhotoUrl(ctx);
    void this.botTokenService.getToken(userId);

    const result = await this.usersApi.registerUser({
      telegramId: userId,
      username: user.username,
      firstName: user.first_name,
      lastName: user.last_name,
      languageCode: this.getLang(ctx),
      photoUrl,
    });

    if (result.ok) {
      const isNewUser = (result.user as UserProfile & { isNew?: boolean }).isNew === true;
      const sanitizedUser = this.stripTransientFlags(result.user);
      if (isNewUser && sanitizedUser.telegramId) {
        this.state.clearUserState(sanitizedUser.telegramId);
      }
      this.cacheUserProfile(sanitizedUser);
      return isNewUser ? { ...sanitizedUser, isNew: true } : sanitizedUser;
    }

    const existingProfile = await this.usersApi.fetchUserProfile(userId);
    if (existingProfile) {
      const sanitizedExisting = this.stripTransientFlags(existingProfile);
      this.cacheUserProfile(sanitizedExisting);
      return sanitizedExisting;
    }

    if (!result.ok && !result.status && promptIfMissing) {
      await ctx.reply(this.getCopy(ctx, 'backendDown'));
    }

    return null;
  }

  cacheUserProfile(user: UserProfile) {
    const sanitized = this.stripTransientFlags(user);
    this.state.userProfiles.set(sanitized.telegramId, sanitized);
    this.setLanguagePreference(sanitized.telegramId, sanitized.languageCode);
  }

  setLanguagePreference(userId: number, language?: string | null) {
    const normalized = language?.toLowerCase() ?? '';
    if (normalized.startsWith('fa')) {
      this.state.languagePreference.set(userId, 'fa');
    } else if (normalized.startsWith('en')) {
      this.state.languagePreference.set(userId, 'en');
    } else if (normalized.startsWith('ar')) {
      this.state.languagePreference.set(userId, 'ar');
    } else {
      this.state.languagePreference.set(userId, 'fa');
    }
  }

  getLang(ctx: Context): SupportedLang {
    const stored = ctx.from?.id
      ? this.state.languagePreference.get(ctx.from.id)
      : undefined;
    if (stored) return stored;
    return 'fa';
  }

  getTranslator(ctx: Context) {
    return this.i18n.translatorForLang(this.getLang(ctx));
  }

  getTranslatorForLang(lang: SupportedLang) {
    return this.i18n.translatorForLang(lang);
  }

  getCopy(ctx: Context, key: string, vars?: Record<string, string | number>) {
    const t = this.getTranslator(ctx);
    return t(key, vars);
  }

  getCopyForLang(
    lang: SupportedLang,
    key: string,
    vars?: Record<string, string | number>
  ) {
    const t = this.getTranslatorForLang(lang);
    return t(key, vars);
  }

  buildMenuLabels(ctx: Context) {
    const t = this.getTranslator(ctx);
    return {
      tickets: `🎫 ${t('menuTickets')}`,
      donate: `❤️ ${t('menuDonate')}`,
      settings: `⚙️ ${t('menuSettings')}`,
    };
  }

  mainMenuKeyboard(ctx: Context) {
    const labels = this.buildMenuLabels(ctx);
    return {
      keyboard: [
        [{ text: labels.tickets }, { text: labels.donate }],
        [{ text: labels.settings }],
      ],
      resize_keyboard: true,
      one_time_keyboard: false,
    };
  }

  async renderMainMenu(ctx: Context) {
    const t = this.getTranslator(ctx);
    await ctx.reply(t('start'), { reply_markup: this.mainMenuKeyboard(ctx) });
  }

  detectMenuSelection(
    ctx: Context,
    text?: string
  ): 'tickets' | 'donate' | 'settings' | null {
    const normalized = text?.trim();
    if (!normalized) return null;
    const labels = this.buildMenuLabels(ctx);
    const plain = normalized
      .replace(/^[\p{Emoji_Presentation}\p{Extended_Pictographic}\uFE0F\s]+/u, '')
      .trim();
    const possibilities: { key: typeof labels[keyof typeof labels]; id: keyof typeof labels }[] = [
      { key: labels.tickets, id: 'tickets' },
      { key: labels.donate, id: 'donate' },
      { key: labels.settings, id: 'settings' },
    ];
    for (const item of possibilities) {
      const itemPlain = item.key
        .replace(/^[\p{Emoji_Presentation}\p{Extended_Pictographic}\uFE0F\s]+/u, '')
        .trim();
      if (normalized === item.key || normalized === itemPlain || plain === itemPlain) {
        return item.id;
      }
    }
    return null;
  }

  async respondInline(
    ctx: Context,
    text: string,
    reply_markup?: {
      inline_keyboard: { text: string; callback_data: string }[][];
    },
    parse_mode?: 'HTML' | 'Markdown' | 'MarkdownV2'
  ) {
    const chatId = ctx.chat?.id;
    const messageId = (
      ctx.callbackQuery as CallbackQuery & { message?: { message_id: number } }
    )?.message?.message_id;
    try {
      if (chatId && messageId) {
        await ctx.telegram.editMessageText(chatId, messageId, undefined, text, {
          reply_markup,
          parse_mode,
        });
      } else {
        await ctx.reply(text, { reply_markup, parse_mode });
      }
    } catch (error) {
      this.logger.debug(
        `Edit inline message failed, falling back to reply: ${
          (error as Error).message
        }`
      );
      await ctx.reply(text, { reply_markup, parse_mode });
    }
  }

  private stripTransientFlags(user: UserProfile): UserProfile {
    const { isNew: _isNew, ...rest } = user as UserProfile & { isNew?: boolean };
    return rest;
  }

  async getUserPhotoUrl(ctx: Context): Promise<string | undefined> {
    const userId = ctx.from?.id;
    if (!userId) return undefined;
    if (this.state.photoCache.has(userId)) {
      return this.state.photoCache.get(userId) ?? undefined;
    }
    try {
      const photos = await ctx.telegram.getUserProfilePhotos(userId, 0, 1);
      const photo = photos?.photos?.[0]?.[0];
      if (!photo) {
        this.state.photoCache.set(userId, null);
        return undefined;
      }
      const fileLink = await ctx.telegram.getFileLink(photo.file_id);
      const url = fileLink?.toString();
      this.state.photoCache.set(userId, url ?? null);
      return url ?? undefined;
    } catch {
      this.state.photoCache.set(userId, null);
      return undefined;
    }
  }
}
