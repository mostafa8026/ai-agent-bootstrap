import { HttpService } from '@nestjs/axios';
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { AxiosError } from 'axios';
import { firstValueFrom } from 'rxjs';

export interface SettingsConfig {
  channelJoinRequiredEnabled?: boolean;
  channelJoinRequiredAfter?: number;
  channelJoinChatId?: string;
  channelJoinUrl?: string;
  donationTitleFa?: string;
  donationTitleEn?: string;
  donationTitleAr?: string;
  donationDescriptionTomanFa?: string;
  donationDescriptionTomanEn?: string;
  donationDescriptionTomanAr?: string;
  donationDescriptionUsdFa?: string;
  donationDescriptionUsdEn?: string;
  donationDescriptionUsdAr?: string;
  donationOnlineEnabledToman?: boolean;
  donationOnlineEnabledUsd?: boolean;
  zarinpalMerchantId?: string;
  tetherWalletAddress?: string;
  tetherNetwork?: string;
  donationUsdToTomanRate?: number;
  zarinpalCallbackOrigin?: string;
  rulesTextFa?: string;
  rulesTextEn?: string;
  rulesTextAr?: string;
  rulesAcceptedMessageFa?: string;
  rulesAcceptedMessageEn?: string;
  rulesAcceptedMessageAr?: string;
  rulesVersion?: number;
  rulesUpdatedAt?: number;
  helpMessageFa?: string;
  helpMessageEn?: string;
  helpMessageAr?: string;
  helpMediaUrl?: string;
  helpMediaType?: string;
  ticketInProgressMessageFa?: string;
  ticketInProgressMessageEn?: string;
  ticketInProgressMessageAr?: string;
}

@Injectable()
export class SettingsApiService {
  private readonly logger = new Logger(SettingsApiService.name);

  constructor(private readonly httpService: HttpService) {}

  async fetchSettings(): Promise<SettingsConfig> {
    try {
      const response = await firstValueFrom(
        this.httpService.get<SettingsConfig>('/settings/public'),
      );
      const defaultRulesVersion = 1;
      return {
        channelJoinRequiredEnabled:
          response.data?.channelJoinRequiredEnabled === undefined
            ? false
            : Boolean(response.data.channelJoinRequiredEnabled),
        channelJoinRequiredAfter:
          typeof response.data?.channelJoinRequiredAfter === 'number'
            ? response.data.channelJoinRequiredAfter
            : 2,
        channelJoinChatId: response.data?.channelJoinChatId,
        channelJoinUrl: response.data?.channelJoinUrl,
        donationTitleFa: response.data?.donationTitleFa,
        donationTitleEn: response.data?.donationTitleEn,
        donationTitleAr: response.data?.donationTitleAr,
        donationDescriptionTomanFa: response.data?.donationDescriptionTomanFa,
        donationDescriptionTomanEn: response.data?.donationDescriptionTomanEn,
        donationDescriptionTomanAr: response.data?.donationDescriptionTomanAr,
        donationDescriptionUsdFa: response.data?.donationDescriptionUsdFa,
        donationDescriptionUsdEn: response.data?.donationDescriptionUsdEn,
        donationDescriptionUsdAr: response.data?.donationDescriptionUsdAr,
        donationOnlineEnabledToman:
          response.data?.donationOnlineEnabledToman === undefined
            ? true
            : Boolean(response.data.donationOnlineEnabledToman),
        donationOnlineEnabledUsd:
          response.data?.donationOnlineEnabledUsd === undefined
            ? true
            : Boolean(response.data.donationOnlineEnabledUsd),
        rulesTextFa: response.data?.rulesTextFa,
        rulesTextEn: response.data?.rulesTextEn,
        rulesTextAr: response.data?.rulesTextAr,
        rulesAcceptedMessageFa: response.data?.rulesAcceptedMessageFa,
        rulesAcceptedMessageEn: response.data?.rulesAcceptedMessageEn,
        rulesAcceptedMessageAr: response.data?.rulesAcceptedMessageAr,
        rulesVersion:
          typeof response.data?.rulesVersion === 'number'
            ? response.data.rulesVersion
            : defaultRulesVersion,
        rulesUpdatedAt:
          typeof response.data?.rulesUpdatedAt === 'number'
            ? response.data.rulesUpdatedAt
            : undefined,
        helpMessageFa: response.data?.helpMessageFa,
        helpMessageEn: response.data?.helpMessageEn,
        helpMessageAr: response.data?.helpMessageAr,
        helpMediaUrl: response.data?.helpMediaUrl,
        helpMediaType: response.data?.helpMediaType,
        ticketInProgressMessageFa: response.data?.ticketInProgressMessageFa,
        ticketInProgressMessageEn: response.data?.ticketInProgressMessageEn,
        ticketInProgressMessageAr: response.data?.ticketInProgressMessageAr,
      };
    } catch (error) {
      this.logger.debug(`Could not fetch settings: ${(error as AxiosError).message}`);
      return {
        channelJoinRequiredEnabled: false,
        channelJoinRequiredAfter: 2,
        donationOnlineEnabledToman: true,
        donationOnlineEnabledUsd: true,
        rulesVersion: 1,
      };
    }
  }

  async health() {
    try {
      const response = await firstValueFrom(this.httpService.get('/health'));
      return response.data;
    } catch (error) {
      const message =
        error instanceof AxiosError && error.response
          ? error.message
          : 'Unable to reach backend service';
      throw new ServiceUnavailableException(message);
    }
  }
}
