import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { promises as fs } from 'fs';
import { extname, join } from 'path';
import { randomUUID } from 'crypto';
import { Repository } from 'typeorm';
import { Setting } from './entities/setting.entity';
import { UpdateSettingsDto } from './dto/update-settings.dto';
import type { Express } from 'express';

export type SettingsValues = {
  channelJoinRequiredEnabled: boolean;
  channelJoinRequiredAfter: number;
  channelJoinChatId: string;
  channelJoinUrl: string;
  licenseUtmSource: string;
  licenseUtmMedium: string;
  zarinpalMerchantId: string;
  tetherWalletAddress: string;
  tetherNetwork: string;
  donationUsdToTomanRate: number;
  donationTitleFa: string;
  donationTitleEn: string;
  donationTitleAr: string;
  donationDescriptionTomanFa: string;
  donationDescriptionTomanEn: string;
  donationDescriptionTomanAr: string;
  donationDescriptionUsdFa: string;
  donationDescriptionUsdEn: string;
  donationDescriptionUsdAr: string;
  donationOnlineEnabledToman: boolean;
  donationOnlineEnabledUsd: boolean;
  zarinpalCallbackOrigin: string;
  ticketInProgressMessageFa: string;
  ticketInProgressMessageEn: string;
  ticketInProgressMessageAr: string;
  fontRequestMessageFa: string;
  fontRequestMessageEn: string;
  fontRequestMessageAr: string;
  fontRecognitionSignature: string;
  fontPreviewSampleText: string;
  fontPreviewWatermark: string;
  fontPreviewFooterText: string;
  fontPreviewFooterPrimaryColor: string;
  fontPreviewFooterSecondaryColor: string;
  rulesTextFa: string;
  rulesTextEn: string;
  rulesTextAr: string;
  rulesAcceptedMessageFa: string;
  rulesAcceptedMessageEn: string;
  rulesAcceptedMessageAr: string;
  rulesVersion: number;
  rulesUpdatedAt: number;
  helpMessageFa: string;
  helpMessageEn: string;
  helpMessageAr: string;
  helpMediaUrl: string;
  helpMediaType: string;
};

@Injectable()
export class SettingsService {
  private readonly helpMediaDir = join(process.cwd(), 'uploads', 'help');
  private readonly helpMediaPrefix = '/uploads/help';
  private readonly publicBase = (process.env.PUBLIC_BACKEND_URL || '').replace(/\/$/, '');

  constructor(
    @InjectRepository(Setting)
    private readonly settingsRepository: Repository<Setting>,
  ) {}

  async findAll(): Promise<SettingsValues> {
    return {
      channelJoinRequiredEnabled: await this.getBoolean(
        'channelJoinRequiredEnabled',
        false,
      ),
      channelJoinRequiredAfter: await this.getNumber(
        'channelJoinRequiredAfter',
        2,
      ),
      channelJoinChatId: await this.getString('channelJoinChatId', ''),
      channelJoinUrl: await this.getString('channelJoinUrl', ''),
      licenseUtmSource: await this.getString('licenseUtmSource', 'app'),
      licenseUtmMedium: await this.getString('licenseUtmMedium', 'license'),
      zarinpalMerchantId: await this.getString('zarinpalMerchantId', ''),
      tetherWalletAddress: await this.getString('tetherWalletAddress', ''),
      tetherNetwork: await this.getString('tetherNetwork', 'TRON'),
      donationUsdToTomanRate: await this.getNumber('donationUsdToTomanRate', 60000),
      donationTitleFa: await this.getString(
        'donationTitleFa',
        'برای حمایت از ربات یک قهوه خوشمزه انتخاب کنید ❤️',
      ),
      donationTitleEn: await this.getString(
        'donationTitleEn',
        'Pick a treat to support the bot ❤️',
      ),
      donationTitleAr: await this.getString('donationTitleAr', ''),
      donationDescriptionTomanFa: await this.getString('donationDescriptionTomanFa', ''),
      donationDescriptionTomanEn: await this.getString('donationDescriptionTomanEn', ''),
      donationDescriptionTomanAr: await this.getString('donationDescriptionTomanAr', ''),
      donationDescriptionUsdFa: await this.getString('donationDescriptionUsdFa', ''),
      donationDescriptionUsdEn: await this.getString('donationDescriptionUsdEn', ''),
      donationDescriptionUsdAr: await this.getString('donationDescriptionUsdAr', ''),
      donationOnlineEnabledToman: await this.getBoolean('donationOnlineEnabledToman', true),
      donationOnlineEnabledUsd: await this.getBoolean('donationOnlineEnabledUsd', true),
      zarinpalCallbackOrigin: await this.getString('zarinpalCallbackOrigin', ''),
      ticketInProgressMessageFa: await this.getString('ticketInProgressMessageFa', ''),
      ticketInProgressMessageEn: await this.getString('ticketInProgressMessageEn', ''),
      ticketInProgressMessageAr: await this.getString('ticketInProgressMessageAr', ''),
      fontRequestMessageFa: await this.getString('fontRequestMessageFa', ''),
      fontRequestMessageEn: await this.getString('fontRequestMessageEn', ''),
      fontRequestMessageAr: await this.getString('fontRequestMessageAr', ''),
      fontRecognitionSignature: await this.getString(
        'fontRecognitionSignature',
        '🤖 YourBot | @yourbot'
      ),
      fontPreviewSampleText: await this.getString(
        'fontPreviewSampleText',
        'Sample preview text\nThe quick brown fox jumps over the lazy dog',
      ),
      fontPreviewWatermark: await this.getString('fontPreviewWatermark', 'YourBot'),
      fontPreviewFooterText: await this.getString(
        'fontPreviewFooterText',
        'Preview generated by YourBot'
      ),
      fontPreviewFooterPrimaryColor: await this.getString(
        'fontPreviewFooterPrimaryColor',
        '#197c70'
      ),
      fontPreviewFooterSecondaryColor: await this.getString(
        'fontPreviewFooterSecondaryColor',
        '#f59e0b'
      ),
      rulesTextFa: await this.getString(
        'rulesTextFa',
        [
          'قبل از استفاده از ربات، لطفاً قوانین زیر رو با دقت بخونید و تأیید کنید ❤️',
          '',
          '1- درخواست هر گونه فایل فونت—به‌خصوص فونت‌های پولی(غیر رایگان)—کاملاً ممنوعه.⛔️',
          'در صورت درخواست فایل، بدون اخطار از ربات، کانال و گروه حذف خواهید شد. (حمایت از صاحب فونت برامون خیلی مهمه)',
          '2- تمامی تصویرهایی که برای ربات ارسال می‌کنید کاملاً محرمانه هستند و در هیچ شرایطی در معرض عموم قرار نمی‌گیرند. (از ارسال تصاویر حساس و مهم خودداری کنید)',
          '3- ربات توسط یک تیم دانشجویی مستقل و شخصی توسعه داده شده.',
          'همه هزینه‌های سرور و توسعه از جیب تیم پرداخت میشه، پس اگر از ربات خوشتون اومد خوشحال می‌شیم حمایتمون کنید ☕️ ',
          '4- دقت ربات بالای ۷۵٪ هست، اما لطفاً بعد از تشخیص، فونت رو خودتون هم چک کنید.',
          'مسئولیت استفاده از فونت اشتباه در طراحی برعهده کاربره.',
          '5- پیش‌نمایش‌ها فقط برای تست و تشخیص درست بودن فونت هستن.',
          'توسعه‌دهندگان فونت رضایت ندارن از پیش‌نمایش برای طراحی استفاده بشه؛ پس اگر فونت پولیه، لطفاً بعد از تشخیص اقدام به خرید کنید.',
          '6- حمایت از طراح فونت و صاحب‌اثر بسیار بسیار مهمه.',
          'اگر فونت رایگان نیست، حتماً از وب‌سایت رسمی تهیه‌اش کنید و به خالق اثر احترام بگذارید، میتونید از دکمه خرید فونت با ارجاع به سایت اصلی فونت، خریدتون رو تکمیل کنید.',
          '7- ربات کاملاً رایگانه و سعی بر رایگان بودن در آینده داریم.',
          'برای حمایت از ما، می‌تونید یک قهوه مهمونمون کنید که شارژ بشیم 🙏 یا ربات رو به بقیه معرفی کنید 🙂🌟',
          '8- سعی ما بر فعال بودن ۲۴ ساعته رباته، اما در صورت بروز مشکل ممکنه بین ۱ تا ۴۸ ساعت زمان برای رفع آن نیاز باشد.',
          '9- ربات حق تغییر قوانین، سیاست‌ها و خط‌مشی خودش رو در هر زمانی داره.',
          '',
          'اگر موافق قوانین بودی دکمه "موافقم" رو بزن وگرنه با اینکه سخته برامون ربات رو استاپ کن 🙏',
        ].join('\n'),
      ),
      rulesTextEn: await this.getString(
        'rulesTextEn',
        [
          'Please read and accept the rules before using the bot ❤️',
          '',
          '1- Requesting any font files—especially paid fonts—is forbidden.⛔️',
          'You may be removed without warning if you ask for files. We respect font creators.',
          '2- Images you send are private and never shared. Please avoid sensitive content.',
          '3- This bot is built by an independent student team. If you like it, consider supporting us ☕️',
          '4- Accuracy is above 75%, but please double-check the font before using it. You are responsible for your designs.',
          '5- Previews are only for testing correctness. If the font is paid, please purchase it from the official source.',
          '6- Supporting font designers matters. If a font is not free, buy it and respect the creator.',
          '7- The bot is free and we hope to keep it that way. You can buy us a coffee or share the bot with others. 🙂🌟',
          '8- We aim for 24/7 uptime, but fixes may take 1–48 hours.',
          '9- We may change these rules at any time.',
          '',
          'If you agree, tap "I agree". Otherwise, please stop the bot 🙏',
        ].join('\n'),
      ),
      rulesTextAr: await this.getString('rulesTextAr', ''),
      rulesAcceptedMessageFa: await this.getString(
        'rulesAcceptedMessageFa',
        [
          'همه‌چی اوکی شد 🤝',
          'خوش اومدی به جمعمون 🎉',
          '',
          'قبل از شروع، این چند تا نکته رو بدون تا راحت‌تر از ربات استفاده کنی 👇',
          'نکته1:',
          '⭐️ بازخورد بده',
          'هر وقت نتیجه رو دیدی، بگو درست بود یا نه',
          'بازخوردت باعث میشه کیفیت ربات بهتر بشه 🙌',
          '',
          '👥 دوستاتو دعوت کن',
          'اونا هم با ربات آشنا می‌شن 💙',
          '',
          'نکته 2:',
          'الف) اگه خودت عکس رو خوب نمیبینی 😅',
          'از ما هم انتظار معجزه نداشته باش 🤖ما هم اینقدر فونت تشخیص دادیم عینکی و پیر شدیم! رحم کن جوون',
          ' پس یه کم عکستو مرتب کن (تار، کج نباشه و ....) بعدش دوباره بفرست',
          'قول می‌دیم باز بهتر نگاه کنیم 🤓✨',
          'ب) متنت اگه خیلی طولانیه چند کلمش رو فقط بفرستی بهتره',
          '',
          'نکته 3:',
          'حمایت مالی کن ❤️',
          'اگه دلت خواست ازمون حمایت کنی ☕️😄',
          'با یکی‌دو تا قهوه، جون می‌گیریم',
          'بعدش شبانه‌روز با چشم باز 🤓برات فونت تشخیص می‌دیم 🔎✨',
        ].join('\n'),
      ),
      rulesAcceptedMessageEn: await this.getString(
        'rulesAcceptedMessageEn',
        [
          'All set 🤝 Welcome aboard! 🎉',
          '',
          'A few quick tips to use the bot smoothly 👇',
          'Tip 1: Send feedback',
          'Tell us if the result was correct or wrong so we can improve 🙌',
          '',
          'Invite friends',
          'Invite your friends to introduce them to the bot 💙',
          '',
          'Tip 2:',
          "If the photo isn't clear, we can’t work miracles 🤖 Please send a clean, straight shot.",
          'Long text? Send a shorter sample for better accuracy.',
          '',
          'Tip 3: Support us ❤️',
          'A coffee keeps us going ☕️😄',
          'We will keep spotting fonts for you around the clock 🔎✨',
        ].join('\n'),
      ),
      rulesAcceptedMessageAr: await this.getString('rulesAcceptedMessageAr', ''),
      rulesVersion: await this.getNumber('rulesVersion', 1),
      rulesUpdatedAt: await this.getNumber('rulesUpdatedAt', 0),
      helpMessageFa: await this.getString('helpMessageFa', ''),
      helpMessageEn: await this.getString('helpMessageEn', ''),
      helpMessageAr: await this.getString('helpMessageAr', ''),
      helpMediaUrl: await this.getString('helpMediaUrl', ''),
      helpMediaType: await this.getString('helpMediaType', ''),
    };
  }

  async upsert(dto: UpdateSettingsDto) {
    const previous = await this.findAll();
    let rulesChanged = false;

    if (dto.channelJoinRequiredEnabled !== undefined) {
      await this.setBoolean(
        'channelJoinRequiredEnabled',
        dto.channelJoinRequiredEnabled,
      );
    }
    if (dto.channelJoinRequiredAfter !== undefined) {
      await this.setNumber('channelJoinRequiredAfter', dto.channelJoinRequiredAfter);
    }
    if (dto.channelJoinChatId !== undefined) {
      await this.setString('channelJoinChatId', dto.channelJoinChatId);
    }
    if (dto.channelJoinUrl !== undefined) {
      await this.setString('channelJoinUrl', dto.channelJoinUrl);
    }
    if (dto.licenseUtmSource !== undefined) {
      await this.setString('licenseUtmSource', dto.licenseUtmSource);
    }
    if (dto.licenseUtmMedium !== undefined) {
      await this.setString('licenseUtmMedium', dto.licenseUtmMedium);
    }
    if (dto.zarinpalMerchantId !== undefined) {
      await this.setString('zarinpalMerchantId', dto.zarinpalMerchantId);
    }
    if (dto.tetherWalletAddress !== undefined) {
      await this.setString('tetherWalletAddress', dto.tetherWalletAddress);
    }
    if (dto.tetherNetwork !== undefined) {
      await this.setString('tetherNetwork', dto.tetherNetwork);
    }
    if (dto.donationUsdToTomanRate !== undefined) {
      await this.setNumber('donationUsdToTomanRate', dto.donationUsdToTomanRate);
    }
    if (dto.donationTitleFa !== undefined) {
      await this.setString('donationTitleFa', dto.donationTitleFa);
    }
    if (dto.donationTitleEn !== undefined) {
      await this.setString('donationTitleEn', dto.donationTitleEn);
    }
    if (dto.donationTitleAr !== undefined) {
      await this.setString('donationTitleAr', dto.donationTitleAr);
    }
    if (dto.donationDescriptionTomanFa !== undefined) {
      await this.setString('donationDescriptionTomanFa', dto.donationDescriptionTomanFa);
    }
    if (dto.donationDescriptionTomanEn !== undefined) {
      await this.setString('donationDescriptionTomanEn', dto.donationDescriptionTomanEn);
    }
    if (dto.donationDescriptionTomanAr !== undefined) {
      await this.setString('donationDescriptionTomanAr', dto.donationDescriptionTomanAr);
    }
    if (dto.donationDescriptionUsdFa !== undefined) {
      await this.setString('donationDescriptionUsdFa', dto.donationDescriptionUsdFa);
    }
    if (dto.donationDescriptionUsdEn !== undefined) {
      await this.setString('donationDescriptionUsdEn', dto.donationDescriptionUsdEn);
    }
    if (dto.donationDescriptionUsdAr !== undefined) {
      await this.setString('donationDescriptionUsdAr', dto.donationDescriptionUsdAr);
    }
    if (dto.donationOnlineEnabledToman !== undefined) {
      await this.setBoolean('donationOnlineEnabledToman', dto.donationOnlineEnabledToman);
    }
    if (dto.donationOnlineEnabledUsd !== undefined) {
      await this.setBoolean('donationOnlineEnabledUsd', dto.donationOnlineEnabledUsd);
    }
    if (dto.zarinpalCallbackOrigin !== undefined) {
      await this.setString('zarinpalCallbackOrigin', dto.zarinpalCallbackOrigin);
    }
    if (dto.ticketInProgressMessageFa !== undefined) {
      await this.setString('ticketInProgressMessageFa', dto.ticketInProgressMessageFa);
    }
    if (dto.ticketInProgressMessageEn !== undefined) {
      await this.setString('ticketInProgressMessageEn', dto.ticketInProgressMessageEn);
    }
    if (dto.ticketInProgressMessageAr !== undefined) {
      await this.setString('ticketInProgressMessageAr', dto.ticketInProgressMessageAr);
    }
    if (dto.fontRequestMessageFa !== undefined) {
      await this.setString('fontRequestMessageFa', dto.fontRequestMessageFa);
    }
    if (dto.fontRequestMessageEn !== undefined) {
      await this.setString('fontRequestMessageEn', dto.fontRequestMessageEn);
    }
    if (dto.fontRequestMessageAr !== undefined) {
      await this.setString('fontRequestMessageAr', dto.fontRequestMessageAr);
    }
    if (dto.fontRecognitionSignature !== undefined) {
      await this.setString('fontRecognitionSignature', dto.fontRecognitionSignature);
    }
    if (dto.fontPreviewSampleText !== undefined) {
      await this.setString('fontPreviewSampleText', dto.fontPreviewSampleText);
    }
    if (dto.fontPreviewWatermark !== undefined) {
      await this.setString('fontPreviewWatermark', dto.fontPreviewWatermark);
    }
    if (dto.fontPreviewFooterText !== undefined) {
      await this.setString('fontPreviewFooterText', dto.fontPreviewFooterText);
    }
    if (dto.fontPreviewFooterPrimaryColor !== undefined) {
      await this.setString(
        'fontPreviewFooterPrimaryColor',
        dto.fontPreviewFooterPrimaryColor
      );
    }
    if (dto.fontPreviewFooterSecondaryColor !== undefined) {
      await this.setString(
        'fontPreviewFooterSecondaryColor',
        dto.fontPreviewFooterSecondaryColor
      );
    }
    if (dto.rulesTextFa !== undefined) {
      await this.setString('rulesTextFa', dto.rulesTextFa);
      rulesChanged = rulesChanged || dto.rulesTextFa !== previous.rulesTextFa;
    }
    if (dto.rulesTextEn !== undefined) {
      await this.setString('rulesTextEn', dto.rulesTextEn);
      rulesChanged = rulesChanged || dto.rulesTextEn !== previous.rulesTextEn;
    }
    if (dto.rulesTextAr !== undefined) {
      await this.setString('rulesTextAr', dto.rulesTextAr);
      rulesChanged = rulesChanged || dto.rulesTextAr !== previous.rulesTextAr;
    }
    if (dto.rulesAcceptedMessageFa !== undefined) {
      await this.setString('rulesAcceptedMessageFa', dto.rulesAcceptedMessageFa);
      rulesChanged = rulesChanged || dto.rulesAcceptedMessageFa !== previous.rulesAcceptedMessageFa;
    }
    if (dto.rulesAcceptedMessageEn !== undefined) {
      await this.setString('rulesAcceptedMessageEn', dto.rulesAcceptedMessageEn);
      rulesChanged = rulesChanged || dto.rulesAcceptedMessageEn !== previous.rulesAcceptedMessageEn;
    }
    if (dto.rulesAcceptedMessageAr !== undefined) {
      await this.setString('rulesAcceptedMessageAr', dto.rulesAcceptedMessageAr);
      rulesChanged = rulesChanged || dto.rulesAcceptedMessageAr !== previous.rulesAcceptedMessageAr;
    }
    if (dto.helpMessageFa !== undefined) {
      await this.setString('helpMessageFa', dto.helpMessageFa);
    }
    if (dto.helpMessageEn !== undefined) {
      await this.setString('helpMessageEn', dto.helpMessageEn);
    }
    if (dto.helpMessageAr !== undefined) {
      await this.setString('helpMessageAr', dto.helpMessageAr);
    }
    if (dto.helpMediaUrl !== undefined) {
      await this.setString('helpMediaUrl', dto.helpMediaUrl);
    }
    if (dto.helpMediaType !== undefined) {
      await this.setString('helpMediaType', dto.helpMediaType);
    }
    if (dto.forceRulesReaccept) {
      rulesChanged = true;
    }
    if (rulesChanged) {
      const nextVersion = (previous.rulesVersion ?? 1) + 1;
      await this.setNumber('rulesVersion', nextVersion);
      await this.setNumber('rulesUpdatedAt', Date.now());
    }
    return this.findAll();
  }

  async createHelpMediaUpload(file?: Express.Multer.File) {
    if (!file || !file.buffer) {
      throw new BadRequestException('File is required');
    }
    const isImage = file.mimetype?.startsWith('image/');
    const isVideo = file.mimetype?.startsWith('video/');
    if (!isImage && !isVideo) {
      throw new BadRequestException('Only image or video files are supported');
    }
    await fs.mkdir(this.helpMediaDir, { recursive: true });
    const ext = extname(file.originalname) || '';
    const filename = `help-${Date.now()}-${randomUUID().slice(0, 8)}${ext}`;
    await fs.writeFile(join(this.helpMediaDir, filename), file.buffer);
    return {
      url: this.buildHelpMediaUrl(filename),
      type: isVideo ? 'video' : 'image',
    };
  }

  async getLicenseTrackingSettings(): Promise<{
    licenseUtmSource: string;
    licenseUtmMedium: string;
  }> {
    return {
      licenseUtmSource: await this.getString('licenseUtmSource', 'app'),
      licenseUtmMedium: await this.getString('licenseUtmMedium', 'license'),
    };
  }

  private async getBoolean(key: string, defaultValue: boolean) {
    const setting = await this.settingsRepository.findOne({ where: { key } });
    if (!setting || setting.value?.value === undefined) {
      return defaultValue;
    }
    return Boolean(setting.value?.value);
  }

  private async setBoolean(key: string, value: boolean) {
    let setting = await this.settingsRepository.findOne({ where: { key } });
    if (!setting) {
      setting = this.settingsRepository.create({ key, value: { value } });
    } else {
      setting.value = { value };
    }
    await this.settingsRepository.save(setting);
  }

  private async getNumber(key: string, defaultValue: number) {
    const setting = await this.settingsRepository.findOne({ where: { key } });
    if (typeof setting?.value?.value === 'number') {
      return setting.value.value;
    }
    return defaultValue;
  }

  private async setNumber(key: string, value: number) {
    let setting = await this.settingsRepository.findOne({ where: { key } });
    if (!setting) {
      setting = this.settingsRepository.create({ key, value: { value } });
    } else {
      setting.value = { value };
    }
    await this.settingsRepository.save(setting);
  }

  private async getString(key: string, defaultValue: string) {
    const setting = await this.settingsRepository.findOne({ where: { key } });
    const value = setting?.value?.value;
    if (typeof value === 'string') {
      return value;
    }
    return defaultValue;
  }

  private async setString(key: string, value: string) {
    let setting = await this.settingsRepository.findOne({ where: { key } });
    if (!setting) {
      setting = this.settingsRepository.create({ key, value: { value } });
    } else {
      setting.value = { value };
    }
    await this.settingsRepository.save(setting);
  }

  private buildHelpMediaUrl(filename: string) {
    if (this.publicBase) {
      return `${this.publicBase}${this.helpMediaPrefix}/${filename}`;
    }
    return `${this.helpMediaPrefix}/${filename}`;
  }
}
