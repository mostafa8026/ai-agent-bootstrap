import { Injectable, Logger } from '@nestjs/common';
import { Context } from 'telegraf';
import type { SupportedLang } from '@app/i18n';
import { BotContextService } from '../common/bot-context.service';
import { BotStateService } from '../common/bot-state.service';
import { UsersApiService, UserProfile } from '../users/users.api';

@Injectable()
export class OnboardingHandler {
  private readonly logger = new Logger(OnboardingHandler.name);

  constructor(
    private readonly context: BotContextService,
    private readonly usersApi: UsersApiService,
    private readonly state: BotStateService,
  ) {}

  async handleStart(ctx: Context) {
    const userId = ctx.from?.id;
    if (!userId) return;

    this.logger.log(`Handling /start for user ${userId}`);

    const startMessageId = (ctx.message as { message_id?: number })?.message_id;

    if (this.state.pendingStartLanguageSelection.has(userId)) {
      const pending = this.state.pendingStartLanguageSelection.get(userId);
      this.state.pendingStartLanguageSelection.set(userId, {
        wasUnknownUser: pending?.wasUnknownUser ?? true,
        startMessageId,
      });
      await this.promptStartLanguage(ctx);
      return;
    }

    const cachedProfile = this.state.userProfiles.get(userId);
    let existingProfile = cachedProfile ?? null;
    if (!existingProfile) {
      existingProfile = await this.usersApi.fetchUserProfile(userId);
      if (existingProfile) {
        this.context.cacheUserProfile(existingProfile);
      }
    }

    if (!existingProfile && !this.state.languagePreference.has(userId)) {
      this.state.pendingStartLanguageSelection.set(userId, {
        wasUnknownUser: true,
        startMessageId,
      });
      await this.promptStartLanguage(ctx);
      return;
    }

    await this.continueStartFlow(ctx, {
      wasUnknownUser: !existingProfile,
      startMessageId,
    });
  }

  async handleStartLanguageSelection(ctx: Context, lang?: SupportedLang) {
    const userId = ctx.from?.id;
    if (!userId || !lang) {
      await ctx.answerCbQuery();
      return;
    }
    const pending = this.state.pendingStartLanguageSelection.get(userId);
    if (!pending) {
      await ctx.answerCbQuery();
      return;
    }

    this.state.pendingStartLanguageSelection.delete(userId);
    this.context.setLanguagePreference(userId, lang);
    await ctx.answerCbQuery();

    try {
      await ctx.deleteMessage();
    } catch (error) {
      this.logger.debug(
        `Could not remove language selection keyboard: ${(error as Error).message}`,
      );
    }

    await this.continueStartFlow(ctx, {
      wasUnknownUser: pending.wasUnknownUser,
      startMessageId: pending.startMessageId,
    });
  }

  private async continueStartFlow(
    ctx: Context,
    options: {
      wasUnknownUser: boolean;
      startMessageId?: number;
    },
  ) {
    const user = await this.context.ensureUser(ctx, {
      promptIfMissing: false,
      notifyInvalid: false,
    });
    if (!user) {
      return;
    }

    const isNewUser =
      (user as UserProfile & { isNew?: boolean }).isNew === true || options.wasUnknownUser;

    if (isNewUser) {
      await ctx.reply(this.context.getCopy(ctx, 'welcomeRegistered'));
      await ctx.reply(this.context.getCopy(ctx, 'welcomeSendPhoto'), {
        reply_markup: this.context.mainMenuKeyboard(ctx),
      });
      return;
    }

    await this.context.renderMainMenu(ctx);
  }

  private async promptStartLanguage(ctx: Context) {
    await ctx.reply(this.context.getCopy(ctx, 'settingsTitle'), {
      reply_markup: {
        inline_keyboard: this.buildStartLanguageKeyboard(),
      },
    });
  }

  private buildStartLanguageKeyboard() {
    return [
      [
        {
          text: 'فارسی',
          callback_data: 'start:lang:fa',
        },
        {
          text: 'English',
          callback_data: 'start:lang:en',
        },
        {
          text: 'العربية',
          callback_data: 'start:lang:ar',
        },
      ],
    ];
  }
}
