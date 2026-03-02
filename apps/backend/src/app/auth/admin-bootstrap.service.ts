import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UsersService } from '../users/users.service';

@Injectable()
export class AdminBootstrapService implements OnModuleInit {
  private readonly logger = new Logger(AdminBootstrapService.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly configService: ConfigService,
  ) {}

  async onModuleInit() {
    const username =
      this.configService.get<string>('ADMIN_BOOTSTRAP_USERNAME')?.trim();
    const password =
      this.configService.get<string>('ADMIN_BOOTSTRAP_PASSWORD')?.trim();
    if (!username || !password) {
      return;
    }

    const telegramIdRaw =
      this.configService.get<string>('ADMIN_BOOTSTRAP_TELEGRAM_ID') ?? '900001';
    const displayName =
      this.configService.get<string>('ADMIN_BOOTSTRAP_DISPLAY_NAME') ??
      'Bootstrap Admin';
    const telegramId = parseInt(telegramIdRaw, 10);

    try {
      const admin = await this.usersService.ensureAdminUser({
        telegramId: Number.isFinite(telegramId) ? telegramId : 900001,
        username: username,
        displayName,
        languageCode: 'en',
        authUsername: username,
        password,
      });
      this.logger.log(
        `Bootstrap admin ready (telegramId=${admin.telegramId}, authUsername=${admin.authUsername})`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to bootstrap admin user: ${(error as Error).message}`,
      );
    }
  }
}
