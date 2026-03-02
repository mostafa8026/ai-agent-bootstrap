import { Body, Controller, Get, Post, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Express } from 'express';
import { RBAC_PERMISSIONS } from '@app/utils';
import { UpdateSettingsDto } from './dto/update-settings.dto';
import { SettingsService } from './settings.service';
import { JwtAuthGuard } from '../auth/auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permissions } from '../auth/permissions.decorator';
import { Public } from '../auth/public.decorator';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('settings')
export class SettingsController {
  constructor(
    private readonly settingsService: SettingsService,
    private readonly configService: ConfigService
  ) {}

  @Public()
  @Get('public')
  async getPublicSettings() {
    const settings = await this.settingsService.findAll();
    const telegramBotUsername = this.configService
      .get<string>('TELEGRAM_BOT_USERNAME', '')
      ?.trim();
    return {
      channelJoinRequiredEnabled: settings.channelJoinRequiredEnabled,
      channelJoinRequiredAfter: settings.channelJoinRequiredAfter,
      channelJoinChatId: settings.channelJoinChatId,
      channelJoinUrl: settings.channelJoinUrl,
      donationTitleFa: settings.donationTitleFa,
      donationTitleEn: settings.donationTitleEn,
      donationTitleAr: settings.donationTitleAr,
      donationDescriptionTomanFa: settings.donationDescriptionTomanFa,
      donationDescriptionTomanEn: settings.donationDescriptionTomanEn,
      donationDescriptionTomanAr: settings.donationDescriptionTomanAr,
      donationDescriptionUsdFa: settings.donationDescriptionUsdFa,
      donationDescriptionUsdEn: settings.donationDescriptionUsdEn,
      donationDescriptionUsdAr: settings.donationDescriptionUsdAr,
      donationOnlineEnabledToman: settings.donationOnlineEnabledToman,
      donationOnlineEnabledUsd: settings.donationOnlineEnabledUsd,
      fontPreviewSampleText: settings.fontPreviewSampleText,
      fontRecognitionSignature: settings.fontRecognitionSignature,
      rulesTextFa: settings.rulesTextFa,
      rulesTextEn: settings.rulesTextEn,
      rulesTextAr: settings.rulesTextAr,
      rulesAcceptedMessageFa: settings.rulesAcceptedMessageFa,
      rulesAcceptedMessageEn: settings.rulesAcceptedMessageEn,
      rulesAcceptedMessageAr: settings.rulesAcceptedMessageAr,
      rulesVersion: settings.rulesVersion,
      rulesUpdatedAt: settings.rulesUpdatedAt,
      helpMessageFa: settings.helpMessageFa,
      helpMessageEn: settings.helpMessageEn,
      helpMessageAr: settings.helpMessageAr,
      helpMediaUrl: settings.helpMediaUrl,
      helpMediaType: settings.helpMediaType,
      telegramBotUsername: telegramBotUsername || null,
    };
  }

  @Permissions(RBAC_PERMISSIONS.SettingsManage)
  @Get()
  async getSettings() {
    return this.settingsService.findAll();
  }

  @Permissions(RBAC_PERMISSIONS.SettingsManage)
  @Post()
  async updateSettings(@Body() dto: UpdateSettingsDto) {
    return this.settingsService.upsert(dto);
  }

  @Permissions(RBAC_PERMISSIONS.SettingsManage)
  @Post('help-media')
  @UseInterceptors(FileInterceptor('file'))
  async uploadHelpMedia(@UploadedFile() file?: Express.Multer.File) {
    return this.settingsService.createHelpMediaUpload(file);
  }
}
