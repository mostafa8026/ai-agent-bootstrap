import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindManyOptions, ILike, In, Repository } from 'typeorm';
import { promises as fs } from 'fs';
import { join, extname } from 'path';
import { randomUUID } from 'crypto';
import axios from 'axios';
import { UsersService } from '../users/users.service';
import { User } from '../users/entities/user.entity';
import { CreateTicketDto } from './dto/create-ticket.dto';
import { ReplyTicketDto } from './dto/reply-ticket.dto';
import { Ticket } from './entities/ticket.entity';
import { TicketMessage } from './entities/ticket-message.entity';
import { TicketMessageSender, TicketState } from './ticket.types';
import { AdminReplyDto } from './dto/admin-reply.dto';
import { UpdateTicketStateDto } from './dto/update-ticket-state.dto';
import { OutboundMessagesService } from './outbound-messages.service';
import { TitleGeneratorService } from './title-generator.service';
import { CloseTicketDto } from './dto/close-ticket.dto';
import sanitizeHtml from 'sanitize-html';
import { marked } from 'marked';
import { Express } from 'express';
import { I18nService, resolveLang } from '@app/i18n';
import { SettingsService } from '../settings/settings.service';

@Injectable()
export class TicketsService {
  private readonly logger = new Logger(TicketsService.name);
  private readonly idAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789';
  private readonly sanitizeOptions: sanitizeHtml.IOptions = {
    allowedTags: [
      'b',
      'strong',
      'i',
      'em',
      'u',
      's',
      'del',
      'code',
      'pre',
      'blockquote',
      'p',
      'ul',
      'ol',
      'li',
      'br',
      'a',
    ],
    allowedAttributes: {
      a: ['href'],
    },
    allowedSchemes: ['http', 'https', 'mailto', 'tg', 'tel'],
    transformTags: {
      br: 'br',
    },
  };
  private readonly attachmentsDir =
    process.env.TICKET_ATTACHMENTS_DIR ||
    join(process.cwd(), 'uploads', 'tickets');
  private readonly attachmentsPrefix = '/uploads/tickets';
  private readonly publicBase = (
    process.env.TICKET_ATTACHMENTS_PUBLIC_URL ||
    process.env.PUBLIC_BACKEND_URL ||
    ''
  ).replace(/\/$/, '');
  private readonly adminPanelBase = (
    process.env.ADMIN_PANEL_URL || 'http://localhost:4400/area55'
  ).replace(/\/$/, '');
  private readonly adminNotificationChatIds = (
    process.env.ADMIN_NOTIFICATION_CHAT_IDS ?? ''
  )
    .split(',')
    .map((value) => Number(value.trim()))
    .filter((chatId) => Number.isFinite(chatId)) as number[];

  constructor(
    @InjectRepository(Ticket)
    private readonly ticketsRepository: Repository<Ticket>,
    @InjectRepository(TicketMessage)
    private readonly messagesRepository: Repository<TicketMessage>,
    private readonly usersService: UsersService,
    private readonly outboundMessagesService: OutboundMessagesService,
    private readonly titleGenerator: TitleGeneratorService,
    private readonly settingsService: SettingsService,
    private readonly i18n: I18nService
  ) {}

  async create(dto: CreateTicketDto) {
    const user = await this.findUserByTelegram(dto.telegramId);
    const publicId = await this.generateUniqueId();

    const subject = await this.titleGenerator.generateTitle(dto.message);
    const sanitizedMessage = this.markdownToSafeHtml(dto.message);

    const ticket = this.ticketsRepository.create({
      publicId,
      userId: user.id,
      user,
      subject,
      state: 'open',
      lastMessageAt: new Date(),
    });
    await this.ticketsRepository.save(ticket);

    const attachmentUrl = dto.attachmentUrl
      ? await this.persistAttachment(dto.attachmentUrl, ticket.publicId)
      : null;
    const message = await this.createMessage(ticket, 'user', sanitizedMessage, {
      attachmentUrl,
    });

    if (!ticket.subject) {
      ticket.subject = await this.titleGenerator.generateTitle(dto.message);
      await this.ticketsRepository.save(ticket);
    }

    this.logger.debug(
      `Ticket ${ticket.publicId} created by ${user.telegramId}`
    );
    void this.notifyAdmins(ticket, 'created', sanitizedMessage);
    return this.serializeTicket(ticket, [message]);
  }

  async listForUser(
    telegramId: number,
    options?: { includeClosed?: boolean; skip?: number; take?: number }
  ) {
    const user = await this.findUserByTelegram(telegramId);
    const where: FindManyOptions<Ticket>['where'] = {
      userId: user.id,
      state: options?.includeClosed
        ? In([
            'open',
            'in_progress',
            'answered',
            'answered_back_by_user',
            'closed',
          ] satisfies TicketState[])
        : In([
            'open',
            'in_progress',
            'answered',
            'answered_back_by_user',
          ] satisfies TicketState[]),
    };
    const [tickets, total] = await this.ticketsRepository.findAndCount({
      where,
      order: { lastMessageAt: 'DESC', createdAt: 'DESC' },
      relations: ['user'],
      skip: options?.skip ?? 0,
      take: options?.take ?? 20,
    });
    return {
      data: tickets.map((ticket) => this.serializeTicket(ticket)),
      total,
    };
  }

  async listAll(options?: {
    states?: TicketState[];
    search?: string;
    includeClosed?: boolean;
    userId?: number;
    skip?: number;
    take?: number;
  }) {
    const stateFilter =
      options?.states && options.states.length
        ? options.states
        : options?.includeClosed
        ? ([
            'open',
            'in_progress',
            'answered',
            'answered_back_by_user',
            'closed',
          ] satisfies TicketState[])
        : ([
            'open',
            'in_progress',
            'answered',
            'answered_back_by_user',
          ] satisfies TicketState[]);

    const query = this.ticketsRepository
      .createQueryBuilder('ticket')
      .leftJoinAndSelect('ticket.user', 'user')
      .leftJoinAndSelect('ticket.messages', 'messages')
      .where('ticket.state IN (:...states)', { states: stateFilter })
      .distinct(true)
      .orderBy('ticket.lastMessageAt', 'DESC')
      .addOrderBy('ticket.createdAt', 'DESC');

    if (options?.userId) {
      query.andWhere('ticket.userId = :userId', { userId: options.userId });
    }

    if (options?.search) {
      query.andWhere(
        '(messages.text ILIKE :search OR ticket.publicId ILIKE :search OR user.username ILIKE :search)',
        { search: `%${options.search}%` }
      );
    }

    const [data, total] = await query
      .skip(options?.skip ?? 0)
      .take(options?.take ?? 50)
      .getManyAndCount();

    return {
      data: data.map((ticket) => this.serializeTicket(ticket, ticket.messages)),
      total,
    };
  }

  async stats() {
    const totalTickets = await this.ticketsRepository.count();

    const now = new Date();
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    const tomorrowStart = new Date(todayStart);
    tomorrowStart.setDate(todayStart.getDate() + 1);
    const yesterdayStart = new Date(todayStart);
    yesterdayStart.setDate(todayStart.getDate() - 1);

    const { averageResponseSecondsRaw, respondedTicketsRaw } =
      await this.ticketsRepository
        .createQueryBuilder('ticket')
        .select('AVG(ticket.firstResponseSeconds)', 'averageResponseSecondsRaw')
        .addSelect('COUNT(ticket.firstResponseSeconds)', 'respondedTicketsRaw')
        .getRawOne<{
          averageResponseSecondsRaw: string | null;
          respondedTicketsRaw: string | null;
        }>();

    const todayResponseRow = await this.ticketsRepository
      .createQueryBuilder('ticket')
      .select('AVG(ticket.firstResponseSeconds)', 'avg')
      .where('ticket.firstRespondedAt >= :todayStart', { todayStart })
      .andWhere('ticket.firstRespondedAt < :tomorrowStart', { tomorrowStart })
      .getRawOne<{ avg: string | null }>();

    const yesterdayResponseRow = await this.ticketsRepository
      .createQueryBuilder('ticket')
      .select('AVG(ticket.firstResponseSeconds)', 'avg')
      .where('ticket.firstRespondedAt >= :yesterdayStart', { yesterdayStart })
      .andWhere('ticket.firstRespondedAt < :todayStart', { todayStart })
      .getRawOne<{ avg: string | null }>();

    const averageResponseSeconds =
      averageResponseSecondsRaw !== null
        ? Number(averageResponseSecondsRaw)
        : null;
    const respondedTickets =
      respondedTicketsRaw !== null ? Number(respondedTicketsRaw) : 0;

    const todayAverageResponseSeconds =
      todayResponseRow?.avg !== null && todayResponseRow?.avg !== undefined
        ? Number(todayResponseRow.avg)
        : null;
    const yesterdayAverageResponseSeconds =
      yesterdayResponseRow?.avg !== null &&
      yesterdayResponseRow?.avg !== undefined
        ? Number(yesterdayResponseRow.avg)
        : null;

    const deltaPercent =
      yesterdayAverageResponseSeconds === null ||
      Number.isNaN(yesterdayAverageResponseSeconds) ||
      yesterdayAverageResponseSeconds === 0
        ? todayAverageResponseSeconds &&
          !Number.isNaN(todayAverageResponseSeconds) &&
          todayAverageResponseSeconds > 0
          ? 100
          : 0
        : Math.round(
            (((todayAverageResponseSeconds ?? 0) -
              yesterdayAverageResponseSeconds) /
              yesterdayAverageResponseSeconds) *
              100
          );

    return {
      averageResponseSeconds,
      totalTickets,
      respondedTickets,
      todayAverageResponseSeconds,
      yesterdayAverageResponseSeconds,
      deltaPercent,
    };
  }

  async findByPublicId(publicId: string, telegramId?: number) {
    const ticket = await this.ticketsRepository.findOne({
      where: { publicId: this.normalizePublicId(publicId) },
      relations: ['user'],
    });
    if (!ticket) {
      throw new NotFoundException('Ticket not found');
    }
    if (telegramId && Number(ticket.user.telegramId) !== Number(telegramId)) {
      throw new NotFoundException('Ticket not found for this user');
    }
    const messages = await this.messagesRepository.find({
      where: { ticketId: ticket.id },
      order: { createdAt: 'ASC' },
    });
    return this.serializeTicket(ticket, messages);
  }

  async replyAsUser(publicId: string, dto: ReplyTicketDto) {
    const ticket = await this.findTicketForUser(publicId, dto.telegramId);
    const sanitizedMessage = this.markdownToSafeHtml(dto.message);
    const attachmentUrl = dto.attachmentUrl
      ? await this.persistAttachment(dto.attachmentUrl, ticket.publicId)
      : null;
    const message = await this.createMessage(ticket, 'user', sanitizedMessage, {
      attachmentUrl,
    });
    const nextState = this.deriveStateAfterUserMessage(ticket.state);
    await this.ticketsRepository.update(ticket.id, {
      state: nextState,
      lastMessageAt: new Date(),
      subject:
        ticket.subject ??
        (await this.titleGenerator.generateTitle(dto.message)),
    });
    void this.notifyAdmins(ticket, 'user_reply', sanitizedMessage);
    return this.serializeTicket(ticket, [message]);
  }

  async replyAsAdmin(publicId: string, dto: AdminReplyDto) {
    const ticket = await this.ticketsRepository.findOne({
      where: { publicId: this.normalizePublicId(publicId) },
      relations: ['user'],
    });
    if (!ticket) {
      throw new NotFoundException('Ticket not found');
    }
    if (ticket.state === 'closed') {
      throw new BadRequestException('Ticket is closed');
    }

    const attachmentUrl = dto.attachmentUrl
      ? await this.persistAttachment(dto.attachmentUrl, ticket.publicId)
      : null;
    const message = await this.createMessage(ticket, 'admin', dto.message, {
      attachmentUrl,
      inlineButtons: dto.inlineButtons,
    });

    await this.ticketsRepository.update(ticket.id, {
      state: 'in_progress',
      lastMessageAt: new Date(),
      subject:
        ticket.subject ??
        (dto.title
          ? dto.title
          : await this.titleGenerator.generateTitle(dto.message)),
    });

    // Set first response time once, based on the first user and admin messages.
    if (
      ticket.firstResponseSeconds === null ||
      ticket.firstResponseSeconds === undefined
    ) {
      const firstMessageTimes = await this.messagesRepository
        .createQueryBuilder('message')
        .select(
          `MIN(CASE WHEN message.sender = :userSender THEN message.createdAt END)`,
          'firstUserMessageAt'
        )
        .addSelect(
          `MIN(CASE WHEN message.sender = :adminSender THEN message.createdAt END)`,
          'firstAdminMessageAt'
        )
        .where('message.ticketId = :ticketId', { ticketId: ticket.id })
        .setParameters({ userSender: 'user', adminSender: 'admin' })
        .getRawOne<{
          firstUserMessageAt: Date | string | null;
          firstAdminMessageAt: Date | string | null;
        }>();

      if (
        firstMessageTimes?.firstUserMessageAt &&
        firstMessageTimes.firstAdminMessageAt
      ) {
        const firstUserAt = new Date(firstMessageTimes.firstUserMessageAt);
        const firstAdminAt = new Date(firstMessageTimes.firstAdminMessageAt);
        if (
          !Number.isNaN(firstUserAt.getTime()) &&
          !Number.isNaN(firstAdminAt.getTime())
        ) {
          const diffSeconds = Math.max(
            0,
            (firstAdminAt.getTime() - firstUserAt.getTime()) / 1000
          );
          await this.ticketsRepository.update(ticket.id, {
            firstResponseSeconds: Math.round(diffSeconds),
            firstRespondedAt: firstAdminAt,
          });
        }
      }
    }

    await this.outboundMessagesService.enqueueTicketMessage(
      ticket,
      message,
      {
        text: dto.message,
        parseMode: dto.parseMode ?? 'HTML',
        inlineKeyboard: dto.inlineButtons,
        attachmentUrl,
      },
      { addReplyShortcut: dto.addReplyShortcut !== false }
    );

    return this.serializeTicket(ticket, [message]);
  }

  async close(publicId: string, dto?: CloseTicketDto) {
    const ticket = await this.ticketsRepository.findOne({
      where: { publicId: this.normalizePublicId(publicId) },
      relations: ['user'],
    });
    if (!ticket) {
      throw new NotFoundException('Ticket not found');
    }
    if (
      dto?.telegramId &&
      Number(ticket.user.telegramId) !== Number(dto.telegramId)
    ) {
      throw new NotFoundException('Ticket not found for this user');
    }
    await this.ticketsRepository.update(ticket.id, { state: 'closed' });
    return this.serializeTicket({ ...ticket, state: 'closed' });
  }

  async changeState(publicId: string, dto: UpdateTicketStateDto) {
    const normalized = this.normalizeState(dto.state);
    const ticket = await this.ticketsRepository.findOne({
      where: { publicId: this.normalizePublicId(publicId) },
      relations: ['user'],
    });
    if (!ticket) {
      throw new NotFoundException('Ticket not found');
    }
    await this.ticketsRepository.update(ticket.id, { state: normalized });
    if (normalized === 'in_progress' && ticket.state !== 'in_progress') {
      await this.notifyInProgress(ticket);
    }
    return this.serializeTicket({ ...ticket, state: normalized });
  }

  private async createMessage(
    ticket: Ticket,
    sender: TicketMessageSender,
    text: string,
    options?: {
      attachmentUrl?: string;
      inlineButtons?: TicketMessage['inlineButtons'];
    }
  ) {
    const message = this.messagesRepository.create({
      ticketId: ticket.id,
      ticket,
      sender,
      text,
      attachmentUrl: options?.attachmentUrl ?? null,
      inlineButtons: options?.inlineButtons ?? null,
    });
    await this.messagesRepository.save(message);
    return message;
  }

  private markdownToSafeHtml(input: string): string {
    const rendered = marked.parse(input ?? '', {
      gfm: true,
      breaks: true,
    });
    return sanitizeHtml(
      typeof rendered === 'string' ? rendered : '',
      this.sanitizeOptions
    ).trim();
  }

  async createAttachmentUpload(publicId: string, file?: Express.Multer.File) {
    const ticket = await this.ticketsRepository.findOne({
      where: { publicId: this.normalizePublicId(publicId) },
    });
    if (!ticket) {
      throw new NotFoundException('Ticket not found');
    }
    if (!file || !file.buffer) {
      throw new BadRequestException('File is required');
    }
    await fs.mkdir(this.attachmentsDir, { recursive: true });
    const ext = extname(file.originalname) || '';
    const filename = `${ticket.publicId}-${Date.now()}-${randomUUID().slice(
      0,
      8
    )}${ext}`;
    await fs.writeFile(join(this.attachmentsDir, filename), file.buffer);
    return { url: this.buildPublicAttachmentUrl(filename) };
  }

  private async persistAttachment(
    sourceUrl: string,
    ticketPublicId: string
  ): Promise<string | null> {
    try {
      const response = await axios.get<ArrayBuffer>(sourceUrl, {
        responseType: 'arraybuffer',
        timeout: 20_000,
      });
      await fs.mkdir(this.attachmentsDir, { recursive: true });
      const contentType =
        (response.headers['content-type'] as string | undefined) ?? '';
      const ext = this.resolveExtension(sourceUrl, contentType);
      const filename = `${ticketPublicId}-${Date.now()}-${randomUUID().slice(
        0,
        8
      )}${ext}`;
      await fs.writeFile(
        join(this.attachmentsDir, filename),
        Buffer.from(response.data)
      );
      return this.buildPublicAttachmentUrl(filename);
    } catch (error) {
      this.logger.warn(
        `Failed to store attachment for ticket ${ticketPublicId} from ${sourceUrl}: ${
          (error as Error).message
        }`
      );
      return sourceUrl;
    }
  }

  private resolveExtension(url: string, contentType: string): string {
    const known = new Map([
      ['image/jpeg', '.jpg'],
      ['image/jpg', '.jpg'],
      ['image/png', '.png'],
      ['image/gif', '.gif'],
      ['image/webp', '.webp'],
      ['application/pdf', '.pdf'],
    ]);
    if (known.has(contentType)) return known.get(contentType) ?? '';
    let pathExt = '';
    try {
      pathExt = extname(new URL(url).pathname);
    } catch {
      pathExt = extname(url);
    }
    return pathExt || '';
  }

  private buildPublicAttachmentUrl(filename: string): string {
    const base = this.publicBase;
    if (base) {
      return `${base}${this.attachmentsPrefix}/${filename}`;
    }
    return `${this.attachmentsPrefix}/${filename}`;
  }

  private async findUserByTelegram(telegramId: number): Promise<User> {
    const user = await this.usersService.findByTelegramId(telegramId);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }

  private async findTicketForUser(publicId: string, telegramId: number) {
    const ticket = await this.ticketsRepository.findOne({
      where: { publicId: this.normalizePublicId(publicId) },
      relations: ['user'],
    });
    if (!ticket || Number(ticket.user.telegramId) !== Number(telegramId)) {
      throw new NotFoundException('Ticket not found for this user');
    }
    return ticket;
  }

  private async generateUniqueId(): Promise<string> {
    const length = 6;
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const id = Array.from({ length }, () =>
        this.idAlphabet.charAt(
          Math.floor(Math.random() * this.idAlphabet.length)
        )
      ).join('');
      const existing = await this.ticketsRepository.findOne({
        where: { publicId: id },
      });
      if (!existing) return id;
    }
    throw new Error('Unable to generate ticket id');
  }

  private deriveStateAfterUserMessage(current: TicketState): TicketState {
    if (current === 'answered' || current === 'in_progress') {
      return 'answered_back_by_user';
    }
    if (current === 'closed') {
      return 'answered_back_by_user';
    }
    return 'open';
  }

  private normalizeState(state: TicketState | 'in-the-progress'): TicketState {
    if (state === 'in-the-progress') return 'in_progress';
    return state;
  }

  private normalizePublicId(id: string) {
    return (id || '').trim().toUpperCase();
  }

  private escapeHtml(value?: string | null) {
    if (!value) return '';
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private formatTemplate(template: string, vars: Record<string, string>) {
    return Object.keys(vars).reduce(
      (acc, key) => acc.replace(new RegExp(`{${key}}`, 'g'), () => vars[key]),
      template
    );
  }

  private async notifyAdmins(
    ticket: Ticket,
    kind: 'created' | 'user_reply',
    messageHtml?: string
  ) {
    try {
      const chatIds = this.adminNotificationChatIds;
      if (!chatIds.length) return;
      const link = this.buildAdminTicketLink(ticket.publicId);
      const header =
        kind === 'created' ? '🆕 تیکت جدید ثبت شد' : '✉️ پاسخ جدید کاربر';
      const subject = ticket.subject ? this.escapeHtml(ticket.subject) : '';
      const previewText = messageHtml
        ? this.truncate(this.decodeEntities(this.stripTags(messageHtml)), 180)
        : '';
      const preview = previewText ? this.escapeHtml(previewText) : '';
      const userLabel = this.formatUserLabel(ticket.user);
      const lines = [
        `<b>${header}</b>`,
        `شناسه: #${this.escapeHtml(ticket.publicId)}`,
        userLabel ? `کاربر: ${userLabel}` : '',
        subject ? `عنوان: ${subject}` : '',
        preview ? `متن: ${preview}` : '',
      ].filter(Boolean);
      await this.outboundMessagesService.enqueueAdminTicketNotifications(
        ticket.id,
        chatIds,
        {
          text: lines.join('\n'),
          parseMode: 'HTML',
          inlineKeyboard: link
            ? [[{ text: 'مشاهده تیکت', url: link }]]
            : undefined,
        }
      );
    } catch (error) {
      this.logger.warn(
        `Failed to notify admins for ticket ${ticket.publicId}: ${
          (error as Error).message
        }`
      );
    }
  }

  private buildAdminTicketLink(publicId: string) {
    if (!this.adminPanelBase) return null;
    return `${this.adminPanelBase}/tickets/${encodeURIComponent(
      this.normalizePublicId(publicId)
    )}`;
  }

  private stripTags(html: string) {
    return html
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private decodeEntities(value: string) {
    return value
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
  }

  private truncate(text: string, max: number) {
    if (!text) return '';
    const trimmed = text.trim();
    return trimmed.length > max ? `${trimmed.slice(0, max)}…` : trimmed;
  }

  private formatUserLabel(user?: User | null) {
    if (!user) return '';
    const base =
      user.displayName ||
      user.username ||
      (user.firstName || user.lastName
        ? `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim()
        : `User ${user.telegramId}`);
    const handle =
      user.username && base.toLowerCase() !== user.username.toLowerCase()
        ? ` (@${user.username})`
        : '';
    return this.escapeHtml(`${base}${handle}`);
  }

  private async notifyInProgress(ticket: Ticket) {
    const user = ticket.user;
    if (!user) return;
    this.logger.debug('User language code: ' + user.languageCode);
    const lang = resolveLang(user.languageCode);
    const t = this.i18n.translatorForLang(lang);
    const settings = await this.settingsService.findAll();

    const safePublicId = this.escapeHtml(ticket.publicId);
    const safeTitle = this.escapeHtml(ticket.subject ?? '');
    const header = t('ticketDetailHeader', { id: safePublicId });
    const defaultTemplate = `<b>${header}</b>\n${t('ticketInProgressNotice')}`;
    const customTemplate =
      lang === 'fa'
        ? settings.ticketInProgressMessageFa
        : lang === 'ar'
          ? settings.ticketInProgressMessageAr
          : settings.ticketInProgressMessageEn;
    const messageTemplate =
      customTemplate && customTemplate.trim().length
        ? customTemplate
        : defaultTemplate;
    const messageText = this.formatTemplate(messageTemplate, {
      publicId: safePublicId,
      title: safeTitle,
    });
    const messageHtml = this.markdownToSafeHtml(messageText);
    const replyLabel = t('ticketReplyButton');
    const viewLabel = t('ticketViewButton');
    try {
      await this.outboundMessagesService.enqueueUserMessage(user, {
        text: messageHtml,
        parseMode: 'HTML',
        inlineKeyboard: [
          [
            {
              text: replyLabel,
              callbackData: `ticket:reply:${ticket.publicId}`,
            },
            { text: viewLabel, callbackData: `ticket:view:${ticket.publicId}` },
          ],
        ],
      });
    } catch (error) {
      this.logger.warn(
        `Failed to notify user about in-progress ticket ${ticket.publicId}: ${
          (error as Error).message
        }`
      );
    }
  }

  serializeTicket(ticket: Ticket, messages?: TicketMessage[]) {
    const orderedMessages = messages
      ? [...messages].sort(
          (a, b) =>
            new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        )
      : undefined;

    const serializedMessages = orderedMessages
      ? orderedMessages.map((message) => ({
          id: message.id,
          sender: message.sender,
          text: message.text,
          attachmentUrl: message.attachmentUrl ?? undefined,
          inlineButtons: message.inlineButtons ?? undefined,
          createdAt: message.createdAt,
        }))
      : undefined;

    return {
      id: ticket.id,
      publicId: ticket.publicId,
      user: ticket.user
        ? {
            id: ticket.user.id,
            telegramId: ticket.user.telegramId,
            username: ticket.user.username ?? undefined,
            displayName: ticket.user.displayName ?? undefined,
            firstName: ticket.user.firstName ?? undefined,
            lastName: ticket.user.lastName ?? undefined,
          }
        : undefined,
      state: ticket.state,
      subject: ticket.subject ?? undefined,
      lastMessageAt: ticket.lastMessageAt,
      createdAt: ticket.createdAt,
      updatedAt: ticket.updatedAt,
      firstResponseSeconds: ticket.firstResponseSeconds ?? undefined,
      messages: serializedMessages,
    };
  }
}
