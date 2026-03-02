import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectBot } from 'nestjs-telegraf';
import { Telegraf, Context } from 'telegraf';

type BotCommandDefinition = {
  command: string;
  description: string;
};

type CommandLanguageSet = {
  languageCode?: string;
  commands: BotCommandDefinition[];
};

type CommandScope = 'all_private_chats' | 'all_group_chats';

@Injectable()
export class BotLauncherService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(BotLauncherService.name);
  private launched = false;
  private readonly privateCommandsByLanguage: CommandLanguageSet[] = [
    {
      languageCode: 'en',
      commands: [
        { command: 'start', description: 'Start the bot and see the menu' },
        { command: 'support', description: 'Open your support tickets' },
        { command: 'donate', description: 'Support the project with a donation' },
        { command: 'settings', description: 'Change your bot language settings' },
        { command: 'help', description: 'Show bot help and usage' },
      ],
    },
    {
      languageCode: 'fa',
      commands: [
        { command: 'start', description: 'شروع ربات و نمایش منو' },
        { command: 'support', description: 'مشاهده تیکت های پشتیبانی' },
        { command: 'donate', description: 'حمایت مالی از پروژه' },
        { command: 'settings', description: 'تغییر تنظیمات زبان ربات' },
        { command: 'help', description: 'نمایش راهنما و نحوه استفاده' },
      ],
    },
    {
      languageCode: 'ar',
      commands: [
        { command: 'start', description: 'ابدأ البوت واعرض القائمة' },
        { command: 'support', description: 'افتح تذاكر الدعم الخاصة بك' },
        { command: 'donate', description: 'ادعم المشروع بالتبرع' },
        { command: 'settings', description: 'غيّر إعدادات لغة البوت' },
        { command: 'help', description: 'اعرض المساعدة وطريقة الاستخدام' },
      ],
    },
  ];
  private readonly groupCommandsByLanguage: CommandLanguageSet[] = [
    {
      languageCode: 'en',
      commands: [
        { command: 'help', description: 'Show group help and usage' },
      ],
    },
    {
      languageCode: 'fa',
      commands: [
        { command: 'help', description: 'نمایش راهنمای گروه' },
      ],
    },
    {
      languageCode: 'ar',
      commands: [
        { command: 'help', description: 'عرض مساعدة المجموعة' },
      ],
    },
  ];

  constructor(
    @InjectBot() private readonly bot: Telegraf<Context>,
    private readonly config: ConfigService
  ) {}

  async onApplicationBootstrap() {
    const shouldLaunch =
      this.config.get<string>('TELEGRAM_LAUNCH', 'true') === 'true';
    if (!shouldLaunch) {
      this.logger.log('Telegram launch disabled via TELEGRAM_LAUNCH.');
      return;
    }

    const maxAttempts = this.parseNumber(
      this.config.get<string>('TELEGRAM_LAUNCH_RETRIES', '3'),
      3
    );
    const delayMs = this.parseNumber(
      this.config.get<string>('TELEGRAM_LAUNCH_RETRY_DELAY_MS', '5000'),
      5000
    );

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        await this.bot.launch({ dropPendingUpdates: true });
        await this.syncBotCommands();
        this.launched = true;
        this.logger.log(`Telegram bot launched (attempt ${attempt}/${maxAttempts}).`);
        return;
      } catch (error) {
        const message = (error as Error)?.message ?? 'unknown error';
        this.logger.error(
          `Telegram bot launch failed on attempt ${attempt}/${maxAttempts}: ${message}`
        );
        if (attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, delayMs));
        }
      }
    }

    this.logger.error(
      'Telegram bot failed to launch after all retry attempts; will continue without an active bot.'
    );
  }

  async onApplicationShutdown() {
    if (this.launched) {
      try {
        await this.bot.stop();
      } catch (error) {
        this.logger.warn(
          `Failed to stop Telegram bot cleanly: ${(error as Error).message}`
        );
      }
    }
  }

  private parseNumber(raw: string | undefined, fallback: number) {
    const parsed = parseInt(raw ?? '', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  }

  private async syncBotCommands() {
    try {
      await this.syncCommandsForScope(
        'all_private_chats',
        this.privateCommandsByLanguage
      );
      await this.syncCommandsForScope(
        'all_group_chats',
        this.groupCommandsByLanguage
      );
      this.logger.log('Telegram command menu synced.');
    } catch (error) {
      this.logger.warn(
        `Failed to sync Telegram command menu: ${(error as Error).message}`
      );
    }
  }

  private async syncCommandsForScope(
    scope: CommandScope,
    commandSets: CommandLanguageSet[]
  ) {
    for (const set of commandSets) {
      const request: { scope: { type: CommandScope }; language_code?: string } = {
        scope: { type: scope },
      };
      const normalizedLanguage = set.languageCode?.trim();
      if (normalizedLanguage) {
        request.language_code = normalizedLanguage;
      }
      await this.bot.telegram.setMyCommands(set.commands, request);
    }
  }
}
