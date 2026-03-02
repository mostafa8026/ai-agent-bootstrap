import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectBot } from 'nestjs-telegraf';
import { Telegraf } from 'telegraf';
import { Context } from 'telegraf/typings/context';
import { SupportApiService, OutboundMessageDto } from './support/support.api';
import { formatHtmlForTelegram } from '@app/telegram-html';

@Injectable()
export class OutboundProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboundProcessor.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly supportApi: SupportApiService,
    private readonly configService: ConfigService,
    @InjectBot() private readonly bot: Telegraf<Context>
  ) {}

  onModuleInit() {
    const interval = parseInt(
      this.configService.get<string>('OUTBOUND_POLL_MS', '5000'),
      10
    );
    this.timer = setInterval(
      () => {
        void this.tick();
      },
      Number.isNaN(interval) ? 5000 : Math.max(1000, interval)
    );
  }

  onModuleDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
    }
  }

  private async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const message = await this.supportApi.fetchNextOutboundMessage();
      if (!message) {
        return;
      }
      await this.dispatch(message);
    } catch (error) {
      this.logger.debug(`Outbound tick failed: ${(error as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  private async dispatch(message: OutboundMessageDto) {
    try {
      const shouldFormatHtml = message.payload.parseMode === 'HTML';
      const formattedText = shouldFormatHtml
        ? formatHtmlForTelegram(message.payload.text ?? '')
        : message.payload.text ?? '';
      const previewText = formattedText.slice(0, 200);
      const captionText = shouldFormatHtml
        ? formatHtmlForTelegram(message.payload.text ?? '')
        : message.payload.text ?? '';
      const inlineCount = message.payload.inlineKeyboard?.flat()?.length ?? 0;
      this.logger.debug(
        `Dispatching outbound #${message.id} -> chat ${message.chatId} ` +
          `mode=${message.payload.parseMode ?? 'none'} attachment=${
            message.payload.attachmentUrl ? 'yes' : 'no'
          } ` +
          `buttons=${inlineCount} len=${
            message.payload.text?.length ?? 0
          } text="${previewText}${
            message.payload.text &&
            message.payload.text.length > previewText.length
              ? '…'
              : ''
          }"`
      );
      let sent:
        | Awaited<ReturnType<typeof this.bot.telegram.sendMessage>>
        | Awaited<ReturnType<typeof this.bot.telegram.sendPhoto>>
        | null = null;
      if (message.payload.attachmentUrl) {
        sent = await this.bot.telegram.sendPhoto(
          message.chatId,
          { url: message.payload.attachmentUrl },
          {
            caption: captionText,
            parse_mode: message.payload.parseMode,
            reply_markup: message.payload.inlineKeyboard
              ? {
                  inline_keyboard: message.payload.inlineKeyboard.map((row) =>
                    row.map((btn) => ({
                      text: btn.text,
                      url: btn.url,
                      callback_data: btn.callbackData,
                    }))
                  ),
                }
              : undefined,
          }
        );
      } else {
        sent = await this.bot.telegram.sendMessage(
          message.chatId,
          formattedText,
          {
            parse_mode: message.payload.parseMode,
            reply_markup: message.payload.inlineKeyboard
              ? {
                  inline_keyboard: message.payload.inlineKeyboard.map((row) =>
                    row.map((btn) => ({
                      text: btn.text,
                      url: btn.url,
                      callback_data: btn.callbackData,
                    }))
                  ),
                }
              : undefined,
          }
        );
      }
      const messageId =
        sent && 'message_id' in sent
          ? (sent as { message_id: number }).message_id
          : undefined;
      await this.supportApi.markOutboundSent(message.id, messageId);
      this.logger.debug(
        `Outbound #${message.id} sent (telegramMessageId=${
          messageId ?? 'n/a'
        } mode=${message.payload.parseMode ?? 'none'})`
      );
    } catch (error) {
      const reason = (error as Error).message ?? 'send failed';
      this.logger.warn(`Outbound send failed for #${message.id}: ${reason}`);
      await this.supportApi.markOutboundError(message.id, reason.slice(0, 200));
    }
  }
}
