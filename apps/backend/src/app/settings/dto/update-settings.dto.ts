import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  MaxLength,
  IsNumber,
  IsIn,
} from 'class-validator';

export class UpdateSettingsDto {
  @IsOptional()
  @IsBoolean()
  channelJoinRequiredEnabled?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  channelJoinRequiredAfter?: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  channelJoinChatId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  channelJoinUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  licenseUtmSource?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  licenseUtmMedium?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  zarinpalMerchantId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  tetherWalletAddress?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  tetherNetwork?: string;

  @IsOptional()
  @IsNumber()
  donationUsdToTomanRate?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  donationTitleFa?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  donationTitleEn?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  donationTitleAr?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  donationDescriptionTomanFa?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  donationDescriptionTomanEn?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  donationDescriptionTomanAr?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  donationDescriptionUsdFa?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  donationDescriptionUsdEn?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  donationDescriptionUsdAr?: string;

  @IsOptional()
  @IsBoolean()
  donationOnlineEnabledToman?: boolean;

  @IsOptional()
  @IsBoolean()
  donationOnlineEnabledUsd?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  zarinpalCallbackOrigin?: string;

  @IsOptional()
  @IsString()
  @MaxLength(800)
  ticketInProgressMessageFa?: string;

  @IsOptional()
  @IsString()
  @MaxLength(800)
  ticketInProgressMessageEn?: string;

  @IsOptional()
  @IsString()
  @MaxLength(800)
  ticketInProgressMessageAr?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  fontRequestMessageFa?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  fontRequestMessageEn?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  fontRequestMessageAr?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  fontRecognitionSignature?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  fontPreviewSampleText?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  fontPreviewWatermark?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  fontPreviewFooterText?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  fontPreviewFooterPrimaryColor?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  fontPreviewFooterSecondaryColor?: string;


  @IsOptional()
  @IsString()
  @MaxLength(5000)
  rulesTextFa?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  rulesTextEn?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  rulesTextAr?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  rulesAcceptedMessageFa?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  rulesAcceptedMessageEn?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  rulesAcceptedMessageAr?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  helpMessageFa?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  helpMessageEn?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  helpMessageAr?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  helpMediaUrl?: string;

  @IsOptional()
  @IsIn(['', 'image', 'video'])
  helpMediaType?: string;

  @IsOptional()
  @IsBoolean()
  forceRulesReaccept?: boolean;
}
