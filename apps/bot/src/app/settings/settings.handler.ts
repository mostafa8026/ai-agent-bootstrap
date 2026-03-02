import { Injectable } from '@nestjs/common';
import { SupportedLang } from '@app/i18n';
import { Context } from 'telegraf';
import { BotContextService } from '../common/bot-context.service';
import { UsersApiService } from '../users/users.api';
import { BotStateService } from '../common/bot-state.service';

@Injectable()
export class SettingsHandler {
  constructor(
    private readonly context: BotContextService,
    private readonly usersApi: UsersApiService,
    private readonly state: BotStateService,
  ) {}

  async handleMenuSettings(ctx: Context, options?: { fromCallback?: boolean }) {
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
    const lang = this.context.getLang(ctx);
    if (options?.fromCallback) {
      await ctx.answerCbQuery();
    }
    await this.context.respondInline(ctx, this.context.getCopy(ctx, 'settingsTitle'), {
      inline_keyboard: this.buildSettingsKeyboard(ctx, lang),
    });
  }

  async handleLanguageChange(ctx: Context, lang: SupportedLang | undefined) {
    const callbackQuery = ctx.callbackQuery && 'id' in ctx.callbackQuery;
    if (!lang) {
      if (callbackQuery) {
        await ctx.answerCbQuery();
      }
      return;
    }
    const user = await this.context.ensureUser(ctx, {
      promptIfMissing: true,
      notifyInvalid: false,
    });
    if (!user) {
      if (callbackQuery) {
        await ctx.answerCbQuery(this.context.getCopy(ctx, 'authRequiredShort'));
      }
      return;
    }
    if (ctx.from?.id) {
      this.context.setLanguagePreference(ctx.from.id, lang);
      const cached = this.state.userProfiles.get(ctx.from.id);
      if (cached) {
        cached.languageCode = lang;
        this.state.userProfiles.set(ctx.from.id, cached);
      }
      void this.usersApi.updateUserLanguage(ctx.from.id, lang);
    }
    if (callbackQuery) {
      await ctx.answerCbQuery(this.context.getCopy(ctx, 'langUpdated'));
    }
    await this.context.respondInline(ctx, this.context.getCopy(ctx, 'settingsTitle'), {
      inline_keyboard: this.buildSettingsKeyboard(ctx, lang),
    });
    await ctx.reply(this.context.getCopy(ctx, 'langUpdated'), {
      reply_markup: this.context.mainMenuKeyboard(ctx),
    });
  }

  private buildSettingsKeyboard(ctx: Context, lang: SupportedLang) {
    return [
      [
        {
          text: lang === 'fa' ? '✅ فارسی' : 'فارسی',
          callback_data: 'settings:lang:fa',
        },
        {
          text: lang === 'en' ? '✅ English' : 'English',
          callback_data: 'settings:lang:en',
        },
        {
          text: lang === 'ar' ? '✅ العربية' : 'العربية',
          callback_data: 'settings:lang:ar',
        },
      ],
      [{ text: this.context.getCopy(ctx, 'menuBack'), callback_data: 'menu:back' }],
    ];
  }
}
