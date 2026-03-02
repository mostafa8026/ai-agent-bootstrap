import { Injectable, Logger } from '@nestjs/common';
import { Context } from 'telegraf';
import { BotContextService } from '../common/bot-context.service';
import { SettingsApiService, SettingsConfig } from '../settings/settings.api';

@Injectable()
export class HelpHandler {
  private readonly logger = new Logger(HelpHandler.name);

  constructor(
    private readonly context: BotContextService,
    private readonly settingsApi: SettingsApiService,
  ) {}

  async handleHelp(ctx: Context) {
    await this.sendPrivateHelp(ctx);
  }

  private async sendPrivateHelp(ctx: Context) {
    const settings = await this.settingsApi.fetchSettings();
    const text = this.getHelpText(ctx, settings);
    const mediaUrl = (settings.helpMediaUrl ?? '').trim();
    if (mediaUrl) {
      const type = this.detectMediaType(settings.helpMediaType, mediaUrl);
      try {
        if (type === 'video') {
          await ctx.replyWithVideo(mediaUrl, text ? { caption: text } : undefined);
        } else {
          await ctx.replyWithPhoto(mediaUrl, text ? { caption: text } : undefined);
        }
        return;
      } catch (error) {
        this.logger.warn(
          `Failed to send help media, falling back to text: ${(error as Error).message}`,
        );
      }
    }

    if (text) {
      await ctx.reply(text);
      return;
    }
    await ctx.reply(this.context.getCopy(ctx, 'helpFallback'));
  }

  private getHelpText(ctx: Context, settings: SettingsConfig) {
    const lang = this.context.getLang(ctx);
    if (lang === 'fa') {
      return (
        settings.helpMessageFa?.trim() ||
        settings.helpMessageEn?.trim() ||
        settings.helpMessageAr?.trim() ||
        this.context.getCopy(ctx, 'helpFallback')
      );
    }
    if (lang === 'ar') {
      return (
        settings.helpMessageAr?.trim() ||
        settings.helpMessageEn?.trim() ||
        settings.helpMessageFa?.trim() ||
        this.context.getCopy(ctx, 'helpFallback')
      );
    }
    return (
      settings.helpMessageEn?.trim() ||
      settings.helpMessageFa?.trim() ||
      settings.helpMessageAr?.trim() ||
      this.context.getCopy(ctx, 'helpFallback')
    );
  }

  private detectMediaType(
    configuredType?: string | null,
    url?: string | null,
  ): 'image' | 'video' {
    const normalized = configuredType?.toLowerCase().trim();
    if (normalized === 'video') return 'video';
    if (normalized === 'image') return 'image';
    const lower = (url ?? '').toLowerCase();
    if (lower.endsWith('.mp4') || lower.endsWith('.mov') || lower.endsWith('.webm')) {
      return 'video';
    }
    return 'image';
  }
}
