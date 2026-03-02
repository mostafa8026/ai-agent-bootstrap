import { Action, Ctx, Hears, On, Start, Update } from 'nestjs-telegraf';
import { CallbackQuery, Message } from 'telegraf/typings/core/types/typegram';
import { Context } from 'telegraf';
import { BotContextService } from './common/bot-context.service';
import { DonationHandler } from './donation/donation.handler';
import { OnboardingHandler } from './onboarding/onboarding.handler';
import { SettingsHandler } from './settings/settings.handler';
import { SupportHandler } from './support/support.handler';
import { RulesHandler } from './rules/rules.handler';
import { HelpHandler } from './help/help.handler';
import { Logger } from '@nestjs/common';
import type { SupportedLang } from '@app/i18n';

@Update()
export class BotUpdate {
  private readonly logger = new Logger(BotUpdate.name);

  constructor(
    private readonly context: BotContextService,
    private readonly donationHandler: DonationHandler,
    private readonly onboardingHandler: OnboardingHandler,
    private readonly settingsHandler: SettingsHandler,
    private readonly supportHandler: SupportHandler,
    private readonly rulesHandler: RulesHandler,
    private readonly helpHandler: HelpHandler
  ) {}

  @Start()
  async onStart(@Ctx() ctx: Context) {
    await this.onboardingHandler.handleStart(ctx);
  }

  @Hears(/^\/help$/)
  async onHelp(@Ctx() ctx: Context) {
    await this.helpHandler.handleHelp(ctx);
  }

  @Hears(/^\/(setlang|lang)(?:\s+(fa|en|ar))?$/i)
  async onLang(@Ctx() ctx: Context) {
    const message = ctx.message as Message.TextMessage | undefined;
    const match = message?.text?.trim().match(/^\/(setlang|lang)(?:\s+(fa|en|ar))?/i);
    const lang = match?.[2]?.toLowerCase() as SupportedLang | undefined;
    await this.settingsHandler.handleLanguageChange(ctx, lang);
  }

  @Hears(/^\/support$/)
  async onSupport(@Ctx() ctx: Context) {
    await this.supportHandler.cancelTicketDraft(ctx);
    await this.supportHandler.handleMenuTickets(ctx);
  }

  @Hears(/^\/settings$/)
  async onSettings(@Ctx() ctx: Context) {
    await this.supportHandler.cancelTicketDraft(ctx);
    await this.settingsHandler.handleMenuSettings(ctx);
  }

  @Hears(/^\/donate$/)
  async onDonate(@Ctx() ctx: Context) {
    await this.donationHandler.handleMenuDonate(ctx);
  }

  @On('photo')
  async onPhoto(@Ctx() ctx: Context) {
    const message = ctx.message as Message.PhotoMessage | undefined;
    const photo = message?.photo?.at(-1);
    const handled = await this.supportHandler.tryUseAttachmentFromPhoto(
      ctx,
      photo ? { file_id: photo.file_id } : undefined,
      message
    );
    if (!handled) {
      await ctx.reply('Image detection is not enabled. Use /support for ticketing.');
    }
  }

  @On('document')
  async onDocument(@Ctx() ctx: Context) {
    const message = ctx.message as Message.DocumentMessage | undefined;
    const handled = await this.supportHandler.tryUseAttachmentFromDocument(
      ctx,
      message?.document,
      message
    );
    if (!handled) {
      await ctx.reply('Document detection is not enabled. Use /support for ticketing.');
    }
  }

  @Action(/^rules:accept:(\d+)$/)
  async onRulesAccept(@Ctx() ctx: Context) {
    await this.rulesHandler.handleAccept(ctx);
  }

  @On('text')
  async onText(@Ctx() ctx: Context) {
    this.logger.log(`Received text message: ${JSON.stringify(ctx.message)}`);
    const message = ctx.message as Message.TextMessage | undefined;
    const incomingText = message?.text?.trim();

    if (
      incomingText &&
      /^\/(help|setlang|lang|support|donate|settings)(\s|$)/i.test(
        incomingText
      )
    ) {
      return;
    }

    const menuSelection = this.context.detectMenuSelection(ctx, incomingText);
    if (menuSelection) {
      await this.handleMenuSelection(ctx, menuSelection);
      return;
    }

    const donationHandled = await this.donationHandler.handlePendingSubmission(
      ctx,
      incomingText
    );
    if (donationHandled) {
      return;
    }

    const user = await this.context.ensureUser(ctx, {
      promptIfMissing: true,
      notifyInvalid: true,
    });
    if (!user) {
      return;
    }

    const ticketHandled = await this.supportHandler.tryHandleDraft(
      ctx,
      incomingText,
      message
    );
    if (ticketHandled) {
      return;
    }

    if (incomingText && message) {
      await this.supportHandler.logUserText(ctx, message);
    }
  }

  @Action(/^menu:donate$/)
  async onMenuDonate(@Ctx() ctx: Context) {
    await this.supportHandler.cancelTicketDraft(ctx);
    await this.donationHandler.handleMenuDonate(ctx, { fromCallback: true });
  }

  @Action(/^menu:settings$/)
  async onMenuSettings(@Ctx() ctx: Context) {
    await this.supportHandler.cancelTicketDraft(ctx);
    await this.settingsHandler.handleMenuSettings(ctx, { fromCallback: true });
  }

  @Action(/^menu:tickets$/)
  async onMenuTickets(@Ctx() ctx: Context) {
    await this.supportHandler.cancelTicketDraft(ctx);
    await this.supportHandler.handleMenuTickets(ctx, { fromCallback: true });
  }

  @Action(/^menu:back$/)
  async onMenuBack(@Ctx() ctx: Context) {
    await this.supportHandler.cancelTicketDraft(ctx);
    await ctx.answerCbQuery();
    await this.context.renderMainMenu(ctx);
  }

  @Action(/^tickets:list:(open|all)(?::(\d+))?$/)
  async onTicketsList(@Ctx() ctx: Context) {
    const callback = ctx.callbackQuery as CallbackQuery | undefined;
    const data =
      callback && 'data' in callback
        ? (callback as CallbackQuery & { data: string }).data
        : undefined;
    const parts = (data ?? '').split(':');
    const filter = parts[2] === 'all' ? 'all' : 'open';
    const page = parts[3] ? Number(parts[3]) || 0 : 0;
    await ctx.answerCbQuery();
    await this.supportHandler.renderTicketList(ctx, filter, page);
  }

  @Action(/^ticket:view:(.+)$/)
  async onTicketView(@Ctx() ctx: Context) {
    const callback = ctx.callbackQuery as CallbackQuery | undefined;
    const data =
      callback && 'data' in callback
        ? (callback as CallbackQuery & { data: string }).data
        : undefined;
    const publicId = data?.split(':')[2]?.trim();
    if (!publicId) {
      await ctx.answerCbQuery();
      return;
    }
    await ctx.answerCbQuery();
    await this.supportHandler.renderTicketDetail(ctx, publicId);
  }

  @Action(/^ticket:reply:(.+)$/)
  async onTicketReply(@Ctx() ctx: Context) {
    const callback = ctx.callbackQuery as CallbackQuery | undefined;
    const data =
      callback && 'data' in callback
        ? (callback as CallbackQuery & { data: string }).data
        : undefined;
    const publicId = data?.split(':')[2]?.trim();
    if (!publicId) {
      await ctx.answerCbQuery();
      return;
    }
    await ctx.answerCbQuery();
    await this.supportHandler.promptTicketReply(ctx, publicId);
  }

  @Action(/^ticket:close:(.+)$/)
  async onTicketClose(@Ctx() ctx: Context) {
    const callback = ctx.callbackQuery as CallbackQuery | undefined;
    const data =
      callback && 'data' in callback
        ? (callback as CallbackQuery & { data: string }).data
        : undefined;
    const publicId = data?.split(':')[2]?.trim();
    if (!publicId) {
      await ctx.answerCbQuery();
      return;
    }
    await this.supportHandler.closeTicket(ctx, publicId);
  }

  @Action(/^ticket:new$/)
  async onTicketNew(@Ctx() ctx: Context) {
    const user = await this.context.ensureUser(ctx, {
      promptIfMissing: true,
      notifyInvalid: false,
    });
    if (!user) {
      await ctx.answerCbQuery(
        this.context.getCopy(ctx, 'authRequiredShort')
      );
      return;
    }
    await ctx.answerCbQuery();
    await this.supportHandler.startTicketDraft(ctx);
  }

  @Action(/^ticket:attach:(yes|no|skip)$/)
  async onTicketAttachmentChoice(@Ctx() ctx: Context) {
    const callback = ctx.callbackQuery as CallbackQuery | undefined;
    const data =
      callback && 'data' in callback
        ? (callback as CallbackQuery & { data: string }).data
        : undefined;
    const choice = (data?.split(':')[2] ?? 'no') as 'yes' | 'no' | 'skip';
    await this.supportHandler.handleTicketAttachmentChoice(ctx, choice);
  }

  @Action(/^start:lang:(fa|en|ar)$/)
  async onStartLanguage(@Ctx() ctx: Context) {
    const callback = ctx.callbackQuery as CallbackQuery | undefined;
    const data =
      callback && 'data' in callback
        ? (callback as CallbackQuery & { data: string }).data
        : undefined;
    const lang = data?.split(':')[2] as SupportedLang | undefined;
    await this.onboardingHandler.handleStartLanguageSelection(ctx, lang);
  }

  @Action(/^settings:lang:(fa|en|ar)$/)
  async onSettingsLang(@Ctx() ctx: Context) {
    const callback = ctx.callbackQuery as CallbackQuery | undefined;
    const data =
      callback && 'data' in callback
        ? (callback as CallbackQuery & { data: string }).data
        : undefined;
    const lang = data?.split(':')[2] as SupportedLang | undefined;
    await this.settingsHandler.handleLanguageChange(ctx, lang);
  }

  @Action(/^donation:option:(\d+)$/)
  async onDonationOption(@Ctx() ctx: Context) {
    const callback = ctx.callbackQuery as CallbackQuery | undefined;
    const data =
      callback && 'data' in callback
        ? (callback as CallbackQuery & { data: string }).data
        : undefined;
    const optionId = data ? Number(data.split(':')[2]) : NaN;
    await this.donationHandler.handleDonationOption(ctx, optionId || null);
  }

  @Action(/^donation:currency:(toman|usd)$/)
  async onDonationCurrency(@Ctx() ctx: Context) {
    const callback = ctx.callbackQuery as CallbackQuery | undefined;
    const data =
      callback && 'data' in callback
        ? (callback as CallbackQuery & { data: string }).data
        : undefined;
    const currency = data?.split(':')[2] as 'toman' | 'usd' | undefined;
    if (!currency) {
      await ctx.answerCbQuery();
      return;
    }
    await this.donationHandler.handleDonationCurrency(ctx, currency);
  }

  @Action(/^donation:tx:(\d+)$/)
  async onDonationTxRequest(@Ctx() ctx: Context) {
    const callback = ctx.callbackQuery as CallbackQuery | undefined;
    const data =
      callback && 'data' in callback
        ? (callback as CallbackQuery & { data: string }).data
        : undefined;
    const transactionId = data ? Number(data.split(':')[2]) : undefined;
    await this.donationHandler.handleDonationTxRequest(ctx, transactionId);
  }

  private async handleMenuSelection(
    ctx: Context,
    selection: 'tickets' | 'donate' | 'settings'
  ) {
    await this.supportHandler.cancelTicketDraft(ctx);
    switch (selection) {
      case 'tickets':
        await this.supportHandler.handleMenuTickets(ctx);
        break;
      case 'donate':
        await this.donationHandler.handleMenuDonate(ctx);
        break;
      case 'settings':
        await this.settingsHandler.handleMenuSettings(ctx);
        break;
      default:
        await this.context.renderMainMenu(ctx);
        break;
    }
  }
}
