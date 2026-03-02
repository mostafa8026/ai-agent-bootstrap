import { Controller, Get } from '@nestjs/common';
import { SettingsApiService } from './settings/settings.api';

@Controller('bot')
export class AppController {
  constructor(private readonly settingsApi: SettingsApiService) {}

  @Get('health')
  getHealth() {
    return this.settingsApi.health();
  }
}
