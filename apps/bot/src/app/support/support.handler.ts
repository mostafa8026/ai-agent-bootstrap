import { Injectable } from '@nestjs/common';
import { formatHtmlForTelegram } from '@app/telegram-html';
import { Context } from 'telegraf';
import { CallbackQuery, Message, MessageEntity } from 'telegraf/typings/core/types/typegram';
import { BotContextService } from '../common/bot-context.service';
import { BotStateService } from '../common/bot-state.service';
import { SupportApiService, TicketDto } from './support.api';

@Injectable()
export class SupportHandler {
  constructor(
    private readonly context: BotContextService,
    private readonly supportApi: SupportApiService,
    private readonly state: BotStateService,
  ) {}

  async handleMenuTickets(ctx: Context, options?: { fromCallback?: boolean }) {
    const user = await this.context.ensureUser(ctx, {
      promptIfMissing: true,
      notifyInvalid: false,
    });
    if (!user) {
      if (options?.fromCallback) {
        await ctx.answerCbQuery(this.context.getCopy(ctx, 'authRequiredShort'));
      }
      return;
    }
    if (options?.fromCallback) {
      await ctx.answerCbQuery();
    }
    this.state.ticketListState.set(user.telegramId, { filter: 'open', page: 0 });
    await this.renderTicketsLanding(ctx);
  }

  async renderTicketsLanding(ctx: Context) {
    const t = this.context.getTranslator(ctx);
    await this.context.respondInline(ctx, t('ticketLanding'), {
      inline_keyboard: [
        [{ text: `🆕 ${t('ticketNewButton')}`, callback_data: 'ticket:new' }],
        [
          {
            text: `📂 ${t('ticketListOpen')}`,
            callback_data: 'tickets:list:open:0',
          },
        ],
        [
          {
            text: `📜 ${t('ticketListAll')}`,
            callback_data: 'tickets:list:all:0',
          },
        ],
        [{ text: this.context.getCopy(ctx, 'menuBack'), callback_data: 'menu:back' }],
      ],
    });
  }

  async renderTicketList(
    ctx: Context,
    filter: 'open' | 'all' = 'open',
    page = 0
  ) {
    const user = await this.context.ensureUser(ctx, {
      promptIfMissing: true,
      notifyInvalid: true,
    });
    if (!user) {
      return;
    }
    this.state.ticketListState.set(user.telegramId, { filter, page });
    const pageSize = 5;
    const list = await this.supportApi.listTickets(user.telegramId, filter === 'all', {
      page,
      pageSize,
    });
    if (!list.data.length) {
      await this.context.respondInline(ctx, this.context.getCopy(ctx, 'ticketListEmpty'), {
        inline_keyboard: [
          [
            {
              text: `🆕 ${this.context.getCopy(ctx, 'ticketNewButton')}`,
              callback_data: 'ticket:new',
            },
          ],
          [
            {
              text: this.context.getCopy(ctx, 'menuBack'),
              callback_data: 'menu:tickets',
            },
          ],
        ],
      });
      return;
    }

    const lines = list.data.map(
      (ticket) =>
        `#${ticket.publicId} • ${this.formatTicketState(
          ctx,
          ticket.state
        )} • ${this.formatTicketDate(ctx, ticket.lastMessageAt ?? ticket.updatedAt ?? ticket.createdAt)}`
    );

    const keyboard = list.data.map((ticket) => [
      {
        text: this.ticketButtonLabel(ctx, ticket),
        callback_data: `ticket:view:${ticket.publicId}`,
      },
    ]);

    keyboard.push([
      {
        text:
          filter === 'all'
            ? this.context.getCopy(ctx, 'ticketListSwitchOpen')
            : this.context.getCopy(ctx, 'ticketListSwitchAll'),
        callback_data:
          filter === 'all' ? 'tickets:list:open:0' : 'tickets:list:all:0',
      },
    ]);
    keyboard.push([
      {
        text: this.context.getCopy(ctx, 'ticketNewButton'),
        callback_data: 'ticket:new',
      },
    ]);
    const totalPages = Math.max(1, Math.ceil((list.total ?? 0) / pageSize));
    const hasPrev = page > 0;
    const hasNext = page + 1 < totalPages;
    const navRow: { text: string; callback_data: string }[] = [];
    if (hasPrev) {
      navRow.push({
        text: `⬅️ ${this.context.getCopy(ctx, 'ticketPrevPage')}`,
        callback_data: `tickets:list:${filter}:${page - 1}`,
      });
    }
    navRow.push({
      text: `${this.context.getCopy(ctx, 'ticketPage')} ${page + 1}/${totalPages}`,
      callback_data: 'menu:tickets',
    });
    if (hasNext) {
      navRow.push({
        text: `${this.context.getCopy(ctx, 'ticketNextPage')} ➡️`,
        callback_data: `tickets:list:${filter}:${page + 1}`,
      });
    }
    keyboard.push(navRow);
    keyboard.push([
      { text: this.context.getCopy(ctx, 'menuBack'), callback_data: 'menu:tickets' },
    ]);

    await this.context.respondInline(
      ctx,
      [this.context.getCopy(ctx, 'ticketListTitle'), ...lines].join('\n'),
      {
        inline_keyboard: keyboard,
      }
    );
  }

  async renderTicketDetail(ctx: Context, publicId: string) {
    const user = await this.context.ensureUser(ctx, {
      promptIfMissing: true,
      notifyInvalid: true,
    });
    if (!user) return;

    const ticket = await this.supportApi.fetchTicket(publicId, user.telegramId);
    if (!ticket) {
      await ctx.reply(this.context.getCopy(ctx, 'ticketFetchingFailed'));
      return;
    }

    const messages = (ticket.messages ?? []).slice(-8);
    const firstMessageText = ticket.messages?.[0]?.text;
    const titleLine =
      ticket.subject ||
      (firstMessageText ? this.truncateText(firstMessageText, 120) : undefined);
    const formattedMessages = messages.map((message) => {
      const authorEmoji = message.sender === 'admin' ? '🛠️' : '🙋';
      const author =
        message.sender === 'admin'
          ? `${authorEmoji} ${this.context.getCopy(ctx, 'ticketAdmin')}`
          : `${authorEmoji} ${this.context.getCopy(ctx, 'ticketYou')}`;
      const date = this.formatTicketDate(ctx, message.createdAt);
      const attachment = message.attachmentUrl
        ? `\n${this.context.getCopy(ctx, 'ticketAttachmentLabel')}: <a href="${this.escapeHtml(message.attachmentUrl)}">${this.escapeHtml(message.attachmentUrl)}</a>`
        : '';
      const bodyHtml = formatHtmlForTelegram(message.text || '');
      return `<b>${this.escapeHtml(author)} · ${this.escapeHtml(date)}</b>\n${bodyHtml}${attachment}`;
    });

    const header = `${this.context.getCopy(ctx, 'ticketDetailHeader').replace(
      '{id}',
      this.escapeHtml(ticket.publicId)
    )}\n${this.escapeHtml(this.formatTicketState(ctx, ticket.state))}${
      titleLine ? `\n${this.escapeHtml(titleLine)}` : ''
    }`;
    const body = formattedMessages.length
      ? formattedMessages.join('\n\n')
      : this.escapeHtml(this.context.getCopy(ctx, 'ticketNoMessages'));

    const filter = ctx.from?.id
      ? this.state.ticketListState.get(ctx.from.id)?.filter ?? 'open'
      : 'open';
    const keyboard = [
      [
        {
          text: this.context.getCopy(ctx, 'ticketReplyButton'),
          callback_data: `ticket:reply:${ticket.publicId}`,
        },
      ],
    ];
    if (ticket.state !== 'closed') {
      keyboard.push([
        {
          text: this.context.getCopy(ctx, 'ticketCloseButton'),
          callback_data: `ticket:close:${ticket.publicId}`,
        },
      ]);
    }
    keyboard.push([
      {
        text:
          filter === 'all'
            ? this.context.getCopy(ctx, 'ticketListSwitchOpen')
            : this.context.getCopy(ctx, 'ticketListSwitchAll'),
        callback_data:
          filter === 'all' ? 'tickets:list:open' : 'tickets:list:all',
      },
    ]);
    keyboard.push([
      {
        text: this.context.getCopy(ctx, 'ticketNewButton'),
        callback_data: 'ticket:new',
      },
      { text: this.context.getCopy(ctx, 'menuBack'), callback_data: 'menu:tickets' },
    ]);

    await this.context.respondInline(ctx, `${header}\n\n${body}`, {
      inline_keyboard: keyboard,
    }, 'HTML');
  }

  async closeTicket(ctx: Context, publicId: string) {
    const user = await this.context.ensureUser(ctx, {
      promptIfMissing: true,
      notifyInvalid: false,
    });
    if (!user) {
      await ctx.answerCbQuery(this.context.getCopy(ctx, 'authRequiredShort'));
      return;
    }
    await ctx.answerCbQuery();
    const closed = await this.supportApi.closeTicket(publicId, user.telegramId);
    if (closed) {
      await ctx.reply(
        this.context.getCopy(ctx, 'ticketClosed').replace('{id}', publicId)
      );
    } else {
      await ctx.reply(this.context.getCopy(ctx, 'ticketCloseFailed'));
    }
    await this.renderTicketDetail(ctx, publicId);
  }

  async handleTicketAttachmentChoice(ctx: Context, choice: 'yes' | 'no' | 'skip') {
    const userId = ctx.from?.id;
    if (userId) {
      const draft = this.state.pendingTicketMessages.get(userId);
      if (draft) {
        if (choice === 'yes') {
          draft.stage = 'awaiting_attachment';
          await this.clearAttachmentPrompt(ctx, userId);
          const prompt = await ctx.reply(this.context.getCopy(ctx, 'ticketAttachmentPrompt'), {
            reply_markup: {
              inline_keyboard: [
                [
                  {
                    text: this.context.getCopy(ctx, 'ticketAttachmentSkip'),
                    callback_data: 'ticket:attach:skip',
                  },
                ],
                [
                  {
                    text: this.context.getCopy(ctx, 'menuBack'),
                    callback_data: 'menu:tickets',
                  },
                ],
              ],
            },
          });
          const messageId = (prompt as { message_id?: number }).message_id;
          this.state.pendingTicketMessages.set(userId, {
            ...draft,
            promptMessageId: messageId,
          });
          await ctx.answerCbQuery();
          return;
        }
        if (choice === 'skip' || choice === 'no') {
          await this.clearAttachmentPrompt(ctx, userId);
          await ctx.answerCbQuery();
          await this.submitTicketDraft(ctx);
          return;
        }
      }
    }
    await ctx.answerCbQuery();
  }

  async promptTicketReply(ctx: Context, publicId: string) {
    const userId = ctx.from?.id;
    if (!userId) return;
    this.state.pendingTicketMessages.set(userId, {
      stage: 'awaiting_message',
      ticketPublicId: publicId,
    });
    await ctx.reply(
      this.context.getCopy(ctx, 'ticketReplyPrompt').replace('{id}', publicId)
    );
  }

  async startTicketDraft(ctx: Context) {
    const userId = ctx.from?.id;
    if (!userId) return;
    this.state.pendingTicketMessages.set(userId, { stage: 'awaiting_message' });
    await ctx.reply(this.context.getCopy(ctx, 'ticketPromptMessage'));
  }

  async cancelTicketDraft(ctx: Context) {
    const userId = ctx.from?.id;
    if (!userId) return;
    const draft = this.state.pendingTicketMessages.get(userId);
    if (!draft) return;
    await this.clearAttachmentPrompt(ctx, userId);
    this.state.pendingTicketMessages.delete(userId);
  }

  async submitTicketDraft(ctx: Context, attachmentUrl?: string) {
    const userId = ctx.from?.id;
    if (!userId) return;
    const draft = this.state.pendingTicketMessages.get(userId);
    if (!draft?.text) {
      await ctx.reply(this.context.getCopy(ctx, 'ticketNeedMessage'));
      return;
    }

    const finalAttachmentUrl = attachmentUrl ?? draft.attachmentUrl;
    const payload = {
      telegramId: userId,
      message: draft.text,
      attachmentUrl: finalAttachmentUrl,
    };

    let result: { publicId?: string } | null = null;
    if (draft.ticketPublicId) {
      result = await this.supportApi.replyToTicket(
        draft.ticketPublicId,
        payload
      );
    } else {
      result = await this.supportApi.createTicket({
        ...payload,
        attachmentType: draft.attachmentType,
      });
    }

    if (!result || !result.publicId) {
      await ctx.reply(this.context.getCopy(ctx, 'ticketCreateFailed'));
      return;
    }

    const template = draft.ticketPublicId
      ? this.context.getCopy(ctx, 'ticketReplySaved')
      : this.context.getCopy(ctx, 'ticketCreated');
    await ctx.reply(template.replace('{id}', result.publicId), {
      reply_markup: this.context.mainMenuKeyboard(ctx),
    });
    this.state.pendingTicketMessages.delete(userId);
  }

  async useTicketAttachment(ctx: Context, attachmentUrl: string) {
    const userId = ctx.from?.id;
    if (!userId) return;
    const draft = this.state.pendingTicketMessages.get(userId);
    if (!draft?.text) {
      await ctx.reply(this.context.getCopy(ctx, 'ticketNeedMessage'));
      return;
    }
    this.state.pendingTicketMessages.set(userId, { ...draft, attachmentUrl });
    await this.submitTicketDraft(ctx, attachmentUrl);
  }

  async tryUseAttachmentFromPhoto(
    ctx: Context,
    photo?: { file_id: string },
    message?: Message.PhotoMessage,
  ): Promise<boolean> {
    const pendingTicket = ctx.from?.id
      ? this.state.pendingTicketMessages.get(ctx.from.id)
      : null;
    if (!pendingTicket || !photo) {
      return false;
    }
    const caption = message?.caption?.trim();
    const formattedCaption = caption
      ? this.formatTelegramText(caption, message?.caption_entities)
      : undefined;
    if (
      pendingTicket?.stage === 'awaiting_attachment' &&
      pendingTicket.text &&
      photo
    ) {
      const fileUrl = await ctx.telegram.getFileLink(photo.file_id);
      await this.clearAttachmentPrompt(ctx, ctx.from.id);
      this.state.pendingTicketMessages.set(ctx.from.id, {
        ...pendingTicket,
        attachmentUrl: fileUrl.toString(),
        attachmentType: 'photo',
      });
      await this.useTicketAttachment(ctx, fileUrl.toString());
      return true;
    }
    if (pendingTicket?.stage === 'awaiting_message' && photo) {
      const fileUrl = await ctx.telegram.getFileLink(photo.file_id);
      this.state.pendingTicketMessages.set(ctx.from.id, {
        ...pendingTicket,
        text: formattedCaption ?? pendingTicket.text,
        attachmentUrl: fileUrl.toString(),
        attachmentType: 'photo',
      });
      if (formattedCaption) {
        await this.submitTicketDraft(ctx);
      } else {
        const key = pendingTicket.ticketPublicId
          ? 'ticketNeedMessageForAttachmentReply'
          : 'ticketNeedMessageForAttachment';
        await ctx.reply(this.context.getCopy(ctx, key));
      }
      return true;
    }
    return false;
  }

  async tryUseAttachmentFromDocument(
    ctx: Context,
    document?: { file_id?: string },
    message?: Message.DocumentMessage,
  ): Promise<boolean> {
    const pendingTicket = ctx.from?.id
      ? this.state.pendingTicketMessages.get(ctx.from.id)
      : null;
    if (!pendingTicket || !document?.file_id) {
      return false;
    }
    const caption = message?.caption?.trim();
    const formattedCaption = caption
      ? this.formatTelegramText(caption, message?.caption_entities)
      : undefined;
    if (
      pendingTicket?.stage === 'awaiting_attachment' &&
      pendingTicket.text &&
      document?.file_id
    ) {
      const fileUrl = await ctx.telegram.getFileLink(document.file_id);
      await this.clearAttachmentPrompt(ctx, ctx.from.id);
      this.state.pendingTicketMessages.set(ctx.from.id, {
        ...pendingTicket,
        attachmentUrl: fileUrl.toString(),
        attachmentType: 'document',
      });
      await this.useTicketAttachment(ctx, fileUrl.toString());
      return true;
    }
    if (pendingTicket?.stage === 'awaiting_message' && document?.file_id) {
      const fileUrl = await ctx.telegram.getFileLink(document.file_id);
      this.state.pendingTicketMessages.set(ctx.from.id, {
        ...pendingTicket,
        text: formattedCaption ?? pendingTicket.text,
        attachmentUrl: fileUrl.toString(),
        attachmentType: 'document',
      });
      if (formattedCaption) {
        await this.submitTicketDraft(ctx);
      } else {
        const key = pendingTicket.ticketPublicId
          ? 'ticketNeedMessageForAttachmentReply'
          : 'ticketNeedMessageForAttachment';
        await ctx.reply(this.context.getCopy(ctx, key));
      }
      return true;
    }
    return false;
  }

  async tryHandleDraft(
    ctx: Context,
    incomingText?: string,
    message?: Message.TextMessage,
  ): Promise<boolean> {
    const userId = ctx.from?.id;
    if (!userId) return false;
    const ticketDraft = this.state.pendingTicketMessages.get(userId);
    if (!ticketDraft || !incomingText || incomingText.startsWith('/')) {
      return false;
    }
    if (ticketDraft.stage === 'awaiting_message') {
      ticketDraft.text = this.formatTelegramEntities(message);
      this.state.pendingTicketMessages.set(userId, ticketDraft);
      await this.submitTicketDraft(ctx);
      return true;
    }
    if (ticketDraft.stage === 'awaiting_attachment') {
      if (incomingText.toLowerCase() === 'skip') {
        await this.clearAttachmentPrompt(ctx, userId);
        await this.submitTicketDraft(ctx);
        return true;
      }
      await ctx.reply(this.context.getCopy(ctx, 'ticketAttachmentReminder'));
      return true;
    }
    return false;
  }

  async logUserText(ctx: Context, message: Message.TextMessage) {
    void ctx;
    void message;
  }

  formatTicketState(ctx: Context, state: TicketDto['state']) {
    const keyMap: Record<TicketDto['state'], string> = {
      open: 'ticketStateOpen',
      in_progress: 'ticketStateInProgress',
      answered: 'ticketStateAnswered',
      answered_back_by_user: 'ticketStateUserReply',
      closed: 'ticketStateClosed',
    };
    const label = this.context.getCopy(ctx, keyMap[state] ?? 'ticketStateOpen');
    const emojiMap: Record<TicketDto['state'], string> = {
      open: '🟢',
      in_progress: '⏳',
      answered: '✅',
      answered_back_by_user: '🔁',
      closed: '⛔',
    };
    const emoji = emojiMap[state] ?? '🟢';
    return `${emoji} ${label}`;
  }

  formatTicketDate(ctx: Context, dateLike?: string) {
    if (!dateLike) return '';
    const date = new Date(dateLike);
    if (Number.isNaN(date.getTime())) return '';
    const langCode = this.context.getLang(ctx);
    const lang = langCode === 'fa' ? 'fa-IR' : langCode === 'ar' ? 'ar' : 'en-US';
    return new Intl.DateTimeFormat(lang, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
  }

  truncateText(text: string, max: number) {
    if (!text) return '';
    const trimmed = text.trim();
    return trimmed.length > max ? `${trimmed.slice(0, max)}…` : trimmed;
  }

  ticketButtonLabel(ctx: Context, ticket: TicketDto) {
    const title =
      ticket.subject ||
      (ticket.messages?.[0]?.text
        ? this.truncateText(ticket.messages[0].text, 120)
        : undefined);
    const base = `${ticket.publicId} • ${this.formatTicketState(
      ctx,
      ticket.state
    )}`;
    if (!title) return base;
    const trimmed = title.length > 32 ? `${title.slice(0, 32)}…` : title;
    return `${base} • ${trimmed}`;
  }

  escapeHtml(text: string) {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  formatTelegramEntities(
    message?: Message.TextMessage | (Message.CommonMessage & { text?: string }) | undefined
  ): string {
    const text = message?.text ?? '';
    const entities = (message as { entities?: MessageEntity[] } | undefined)?.entities ?? [];
    return this.formatTelegramText(text, entities);
  }

  formatTelegramText(text?: string, entities: MessageEntity[] = []): string {
    const safeText = text ?? '';
    if (!safeText || entities.length === 0) {
      return this.escapeHtml(safeText);
    }
    const sorted = [...entities].sort((a, b) => (a.offset ?? 0) - (b.offset ?? 0));
    let cursor = 0;
    let result = '';
    const wrap = (entity: MessageEntity, content: string) => {
      switch (entity.type) {
        case 'bold':
          return `<b>${content}</b>`;
        case 'italic':
          return `<i>${content}</i>`;
        case 'underline':
          return `<u>${content}</u>`;
        case 'strikethrough':
          return `<s>${content}</s>`;
        case 'code':
          return `<code>${content}</code>`;
        case 'pre': {
          const lang = 'language' in entity && entity.language ? entity.language : undefined;
          return `<pre><code${lang ? ` class="language-${this.escapeHtml(lang)}"` : ''}>${content}</code></pre>`;
        }
        case 'blockquote':
          return `<blockquote>${content}</blockquote>`;
        case 'text_link':
          return `<a href="${this.escapeHtml(entity.url ?? '')}">${content}</a>`;
        default:
          return content;
      }
    };
    for (const entity of sorted) {
      const start = entity.offset ?? 0;
      const end = start + (entity.length ?? 0);
      if (start > cursor) {
        result += this.escapeHtml(safeText.slice(cursor, start));
      }
      const slice = safeText.slice(start, end);
      result += wrap(entity, this.escapeHtml(slice));
      cursor = end;
    }
    if (cursor < safeText.length) {
      result += this.escapeHtml(safeText.slice(cursor));
    }
    return result;
  }

  private async clearAttachmentPrompt(ctx: Context, userId: number) {
    const draft = this.state.pendingTicketMessages.get(userId);
    if (!draft) return;
    const messageId = draft?.promptMessageId;
    const chatId = ctx.chat?.id ?? ctx.from?.id;
    if (!messageId || !chatId) return;
    try {
      await ctx.telegram.deleteMessage(chatId, messageId);
    } catch {
      // Ignore failures (message may already be deleted)
    }
    this.state.pendingTicketMessages.set(userId, { ...draft, promptMessageId: undefined });
  }
}
