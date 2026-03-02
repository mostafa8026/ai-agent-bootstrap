import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TelegrafModule } from 'nestjs-telegraf';
import { AppController } from './app.controller';
import { BotUpdate } from './bot.update';
import { OutboundProcessor } from './outbound.processor';
import { I18nModule } from '@app/i18n';
import { botBundles } from './bot.i18n';
import { BotContextService } from './common/bot-context.service';
import { BotStateService } from './common/bot-state.service';
import { BotLauncherService } from './common/bot-launcher.service';
import { UserCacheListenerService } from './common/user-cache-listener.service';
import { RulesHandler } from './rules/rules.handler';
import { DonationApiService } from './donation/donation.api';
import { DonationHandler } from './donation/donation.handler';
import { DonationCacheService } from './donation/donation-cache.service';
import { PaymentService } from './payments/payment.service';
import { UsersApiService } from './users/users.api';
import { SettingsApiService } from './settings/settings.api';
import { SettingsHandler } from './settings/settings.handler';
import { SupportApiService } from './support/support.api';
import { SupportHandler } from './support/support.handler';
import { HelpHandler } from './help/help.handler';
import { RedisModule } from '@app/utils/server';
import { BotTokenService } from './auth/bot-token.service';
import { BotApiService } from './auth/bot-api.service';
import { ProxyPoolService } from './common/proxy-pool.service';
import { OnboardingHandler } from './onboarding/onboarding.handler';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    HttpModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        baseURL: config.get<string>(
          'BACKEND_URL',
          'http://backend:3000/api',
        ),
        timeout: parseInt(config.get<string>('BACKEND_TIMEOUT', '15000'), 10),
      }),
    }),
    TelegrafModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const shouldLaunch = config.get<string>('TELEGRAM_LAUNCH', 'true') === 'true';
        const token = config.get<string>('TELEGRAM_BOT_TOKEN');
        if (!token && shouldLaunch) {
          throw new Error('TELEGRAM_BOT_TOKEN must be set when TELEGRAM_LAUNCH is true');
        }

        return {
          token: token ?? 'test-token',
          launchOptions: false,
        };
      },
    }),
    I18nModule.forRoot({ bundles: botBundles }),
    RedisModule,
  ],
  controllers: [AppController],
  providers: [
    BotContextService,
    BotStateService,
    BotLauncherService,
    UserCacheListenerService,
    RulesHandler,
    DonationApiService,
    DonationHandler,
    DonationCacheService,
    PaymentService,
    UsersApiService,
    OnboardingHandler,
    SettingsApiService,
    SettingsHandler,
    SupportApiService,
    SupportHandler,
    HelpHandler,
    BotTokenService,
    BotApiService,
    ProxyPoolService,
    BotUpdate,
    OutboundProcessor,
  ],
})
export class AppModule {}
