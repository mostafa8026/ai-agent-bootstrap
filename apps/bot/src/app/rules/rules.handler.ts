import { Injectable, Logger } from '@nestjs/common';
import { Context } from 'telegraf';
import { BotContextService } from '../common/bot-context.service';
import { BotStateService } from '../common/bot-state.service';
import { UsersApiService, UserProfile } from '../users/users.api';
import { SettingsApiService, SettingsConfig } from '../settings/settings.api';

@Injectable()
export class RulesHandler {
  private readonly logger = new Logger(RulesHandler.name);

  constructor(
    private readonly context: BotContextService,
    private readonly state: BotStateService,
    private readonly settingsApi: SettingsApiService,
    private readonly usersApi: UsersApiService,
  ) {}

  async ensureAccepted(
    ctx: Context,
    user: UserProfile,
    options?: { replyToMessageId?: number }
  ): Promise<boolean> {
    const settings = await this.settingsApi.fetchSettings();
    const requiredVersion = settings.rulesVersion ?? 1;
    const acceptedVersion = user.rulesAcceptedVersion ?? 0;
    const acceptedAt = user.rulesAcceptedAt ? Date.parse(user.rulesAcceptedAt) : 0;
    if (acceptedVersion >= requiredVersion && acceptedAt > 0) {
      return true;
    }
    await this.sendOrRemindRules(ctx, settings, {
      replyToMessageId: options?.replyToMessageId,
    });
    return false;
  }

  async handleAccept(ctx: Context) {
    const user = await this.context.ensureUser(ctx, {
      promptIfMissing: true,
      notifyInvalid: true,
    });
    if (!user) {
      await ctx.answerCbQuery(this.context.getCopy(ctx, 'authRequiredShort'));
      return;
    }

    const settings = await this.settingsApi.fetchSettings();
    const version = settings.rulesVersion ?? 1;
    const accepted = await this.usersApi.acceptRules(user.telegramId, version);
    if (accepted) {
      this.context.cacheUserProfile(accepted);
    } else {
      this.context.cacheUserProfile({
        ...user,
        rulesAcceptedAt: new Date().toISOString(),
        rulesAcceptedVersion: version,
      });
    }
    if (ctx.from?.id) {
      this.state.rulesPrompts.delete(ctx.from.id);
    }

    await ctx.answerCbQuery(this.context.getCopy(ctx, 'rulesAcceptedToast'));
    await this.sendAcceptedMessage(ctx, settings);
  }

  private async sendOrRemindRules(
    ctx: Context,
    settings: SettingsConfig,
    options?: { replyToMessageId?: number }
  ) {
    const userId = ctx.from?.id;
    const requiredVersion = settings.rulesVersion ?? 1;
    const existing = userId ? this.state.rulesPrompts.get(userId) : undefined;

    if (existing && existing.version === requiredVersion) {
      try {
        await ctx.reply(this.context.getCopy(ctx, 'rulesReminder'), {
          reply_markup: this.buildAcceptKeyboard(ctx, settings),
          reply_parameters: {
            message_id: existing.messageId,
            allow_sending_without_reply: true,
          },
        });
        return;
      } catch (error) {
        this.logger.debug(
          `Failed to reply to existing rules message: ${
            (error as Error).message ?? 'unknown'
          }`
        );
      }
    }

    await this.sendRules(ctx, settings, options);
  }

  private async sendRules(
    ctx: Context,
    settings: SettingsConfig,
    options?: { replyToMessageId?: number }
  ) {
    const text = this.getRulesText(ctx, settings);
    const reply_markup = this.buildAcceptKeyboard(ctx, settings);
    try {
      const sent = await ctx.reply(text, {
        reply_markup,
        reply_parameters: options?.replyToMessageId
          ? {
              message_id: options.replyToMessageId,
              allow_sending_without_reply: true,
            }
          : undefined,
      });
      if ('message_id' in sent && ctx.from?.id) {
        const messageId = (sent as { message_id: number }).message_id;
        this.state.rulesPrompts.set(ctx.from.id, {
          chatId: (sent.chat as { id: number }).id,
          messageId,
          version: settings.rulesVersion ?? 1,
        });
        await this.tryPin(ctx, messageId);
      }
    } catch (error) {
      this.logger.warn(
        `Failed to send rules prompt: ${(error as Error).message ?? 'unknown'}`
      );
    }
  }

  private async sendAcceptedMessage(ctx: Context, settings: SettingsConfig) {
    const text = this.getAcceptedMessage(ctx, settings);
    if (!text) {
      return;
    }
    try {
      const sent = await ctx.reply(text, {
        reply_markup: this.context.mainMenuKeyboard(ctx),
      });
      if ('message_id' in sent) {
        await this.tryPin(ctx, (sent as { message_id: number }).message_id);
      }
      await ctx.reply(this.context.getCopy(ctx, 'welcomeSendPhoto'), {
        reply_markup: this.context.mainMenuKeyboard(ctx),
      });
    } catch (error) {
      this.logger.warn(
        `Failed to send rules accepted message: ${
          (error as Error).message ?? 'unknown'
        }`
      );
    }
  }

  private getAcceptedMessage(ctx: Context, settings: SettingsConfig) {
    const lang = this.context.getLang(ctx);
    if (lang === 'fa') {
      return (
        settings.rulesAcceptedMessageFa?.trim() ||
        settings.rulesAcceptedMessageEn?.trim() ||
        settings.rulesAcceptedMessageAr?.trim() ||
        ''
      );
    }
    if (lang === 'ar') {
      return (
        settings.rulesAcceptedMessageAr?.trim() ||
        settings.rulesAcceptedMessageEn?.trim() ||
        settings.rulesAcceptedMessageFa?.trim() ||
        ''
      );
    }
    return (
      settings.rulesAcceptedMessageEn?.trim() ||
      settings.rulesAcceptedMessageFa?.trim() ||
      settings.rulesAcceptedMessageAr?.trim() ||
      ''
    );
  }

  private getRulesText(ctx: Context, settings: SettingsConfig) {
    const lang = this.context.getLang(ctx);
    const fallback = this.context.getCopy(ctx, 'rulesFallback');
    if (lang === 'fa') {
      return (
        settings.rulesTextFa?.trim() ||
        settings.rulesTextEn?.trim() ||
        settings.rulesTextAr?.trim() ||
        fallback
      );
    }
    if (lang === 'ar') {
      return (
        settings.rulesTextAr?.trim() ||
        settings.rulesTextEn?.trim() ||
        settings.rulesTextFa?.trim() ||
        fallback
      );
    }
    return (
      settings.rulesTextEn?.trim() ||
      settings.rulesTextFa?.trim() ||
      settings.rulesTextAr?.trim() ||
      fallback
    );
  }

  private buildAcceptKeyboard(ctx: Context, settings: SettingsConfig) {
    const version = settings.rulesVersion ?? 1;
    return {
      inline_keyboard: [
        [
          {
            text: this.context.getCopy(ctx, 'rulesAcceptButton'),
            callback_data: `rules:accept:${version}`,
          },
        ],
      ],
    };
  }

  private async tryPin(ctx: Context, messageId: number) {
    if (!ctx.chat?.id || !messageId) {
      return;
    }
    try {
      await ctx.telegram.pinChatMessage(ctx.chat.id, messageId, {
        disable_notification: true,
      });
    } catch (error) {
      this.logger.debug(
        `Skipping pin for message ${messageId}: ${
          (error as Error).message ?? 'unknown'
        }`
      );
    }
  }
}
