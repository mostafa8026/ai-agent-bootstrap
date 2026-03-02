import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { promises as fs } from 'fs';
import { extname, join } from 'path';
import { randomUUID } from 'crypto';
import { DataSource, Repository } from 'typeorm';
import { Express } from 'express';
import { OutboundMessage, OutboundPayload } from './entities/outbound-message.entity';
import { Ticket } from './entities/ticket.entity';
import { TicketMessage } from './entities/ticket-message.entity';
import { InlineButton, OutboundMessageState } from './ticket.types';
import { UsersService } from '../users/users.service';
import { User } from '../users/entities/user.entity';
import { I18nService, resolveLang } from '@app/i18n';

@Injectable()
export class OutboundMessagesService {
  private readonly logger = new Logger(OutboundMessagesService.name);
  private readonly attachmentsDir =
    process.env.OUTBOUND_ATTACHMENTS_DIR || join(process.cwd(), 'uploads', 'outbound');
  private readonly attachmentsPrefix = '/uploads/outbound';
  private readonly publicBase =
    (process.env.OUTBOUND_ATTACHMENTS_PUBLIC_URL || process.env.PUBLIC_BACKEND_URL || '').replace(/\/$/, '');

  constructor(
    @InjectRepository(OutboundMessage)
    private readonly outboundRepository: Repository<OutboundMessage>,
    @InjectRepository(Ticket)
    private readonly ticketsRepository: Repository<Ticket>,
    private readonly usersService: UsersService,
    private readonly dataSource: DataSource,
    private readonly i18n: I18nService,
  ) {}

  async enqueueTicketMessage(
    ticket: Ticket,
    ticketMessage: TicketMessage,
    payload: OutboundPayload,
    options?: { addReplyShortcut?: boolean },
  ) {
    const existingButtons = payload.inlineKeyboard ?? [];
    const finalButtons: InlineButton[][] = existingButtons.map((row) =>
      row.map((btn) => ({ ...btn })),
    );
    if (options?.addReplyShortcut !== false) {
      const lang = resolveLang(ticket.user?.languageCode);
      const t = this.i18n.translatorForLang(lang);
      const replyLabel = t('ticketReplyButton');
      finalButtons.push([
        {
          text: replyLabel,
          callbackData: `ticket:reply:${ticket.publicId}`,
        },
      ]);
    }

    const outbound = this.outboundRepository.create({
      ticketId: ticket.id,
      ticketMessageId: ticketMessage.id,
      chatId: ticket.user.telegramId,
      payload: { ...payload, inlineKeyboard: finalButtons },
      state: 'init',
    });
    await this.outboundRepository.save(outbound);
    outbound.state = 'ready';
    await this.outboundRepository.save(outbound);
    return outbound;
  }

  async enqueueUserMessage(user: User, payload: OutboundPayload) {
    const outbound = this.outboundRepository.create({
      userId: user.id,
      user,
      chatId: user.telegramId,
      payload: this.clonePayload(payload),
      state: 'init',
    });
    await this.outboundRepository.save(outbound);
    outbound.state = 'ready';
    await this.outboundRepository.save(outbound);
    return outbound;
  }

  async enqueueUserMessageById(userId: number, payload: OutboundPayload) {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return this.enqueueUserMessage(user, payload);
  }

  async enqueueUsers(
    users: Array<Pick<User, 'id' | 'telegramId'>>,
    payload: OutboundPayload,
  ) {
    const unique = new Map<number, { id: number; telegramId: number }>();
    users.forEach((user) => {
      unique.set(user.id, { id: user.id, telegramId: user.telegramId });
    });
    const values = Array.from(unique.values());
    if (!values.length) {
      return { queued: 0 };
    }
    const payloadClone = this.clonePayload(payload);
    await this.outboundRepository.insert(
      values.map((user) => ({
        userId: user.id,
        chatId: user.telegramId,
        payload: payloadClone,
        state: 'ready',
      })),
    );
    this.logger.debug(`Queued ${values.length} outbound messages for users`);
    return { queued: values.length };
  }

  async enqueueAdminTicketNotifications(
    ticketId: number,
    chatIds: number[],
    payload: OutboundPayload,
  ) {
    return this.enqueueAdminGroupNotifications(chatIds, payload, { ticketId });
  }

  async enqueueAdminGroupNotifications(
    chatIds: number[],
    payload: OutboundPayload,
    options?: { ticketId?: number },
  ) {
    const unique = Array.from(new Set(chatIds));
    if (!unique.length) {
      return { queued: 0 };
    }
    await this.outboundRepository.insert(
      unique.map((chatId) => ({
        ticketId: options?.ticketId ?? null,
        chatId,
        payload: this.clonePayload(payload),
        state: 'ready',
      })),
    );
    this.logger.debug(
      `Queued admin notifications for ${unique.length} group(s)${
        options?.ticketId ? ` (ticket=${options.ticketId})` : ''
      }`,
    );
    return { queued: unique.length };
  }

  async list(
    options?: {
      states?: OutboundMessageState[];
      ticketId?: number;
      ticketPublicId?: string;
      userId?: number;
      skip?: number;
      take?: number;
    },
  ) {
    const query = this.outboundRepository
      .createQueryBuilder('outbound')
      .leftJoinAndSelect('outbound.ticket', 'ticket')
      .leftJoinAndSelect('outbound.user', 'user')
      .orderBy('outbound.createdAt', 'DESC')
      .skip(options?.skip ?? 0)
      .take(options?.take ?? 50);

    if (options?.states?.length) {
      query.andWhere('outbound.state IN (:...states)', {
        states: options.states,
      });
    }
    if (options?.ticketId) {
      query.andWhere('outbound.ticketId = :ticketId', {
        ticketId: options.ticketId,
      });
    }
    if (options?.ticketPublicId) {
      query.andWhere('LOWER(ticket.publicId) = LOWER(:ticketPublicId)', {
        ticketPublicId: options.ticketPublicId,
      });
    }
    if (options?.userId) {
      query.andWhere('outbound.userId = :userId', {
        userId: options.userId,
      });
    }

    const [data, total] = await query.getManyAndCount();
    return {
      data: data.map((item) => this.serialize(item)),
      total,
    };
  }

  async findById(id: number) {
    return this.outboundRepository.findOne({
      where: { id },
      relations: ['ticket', 'user'],
    });
  }

  async nextReady(): Promise<OutboundMessage | null> {
    return this.dataSource.transaction(async (manager) => {
      const nextId = await manager
        .getRepository(OutboundMessage)
        .createQueryBuilder('outbound')
        .setLock('pessimistic_write')
        .where('outbound.state = :state', { state: 'ready' })
        .orderBy('outbound.createdAt', 'ASC')
        .limit(1)
        .getOne();

      if (!nextId) {
        return null;
      }

      nextId.state = 'in_progress';
      await manager.getRepository(OutboundMessage).save(nextId);
      const hydrated = await manager.getRepository(OutboundMessage).findOne({
        where: { id: nextId.id },
        relations: ['ticket', 'user'],
      });
      return hydrated;
    });
  }

  async markSent(id: number, telegramMessageId?: number) {
    const outbound = await this.outboundRepository.findOne({
      where: { id },
      relations: ['ticket', 'user'],
    });
    if (!outbound) return null;

    outbound.state = 'sent';
    outbound.telegramMessageId = telegramMessageId ?? null;
    outbound.sentAt = new Date();
    await this.outboundRepository.save(outbound);

    if (outbound.ticket) {
      await this.ticketsRepository.update(outbound.ticket.id, {
        state: 'answered',
        lastMessageAt: new Date(),
      });
    }

    return this.serialize(outbound);
  }

  async markError(id: number, reason: string) {
    const outbound = await this.outboundRepository.findOne({
      where: { id },
      relations: ['ticket', 'user'],
    });
    if (!outbound) return null;
    outbound.state = 'error';
    outbound.errorReason = reason.slice(0, 500);
    await this.outboundRepository.save(outbound);
    return this.serialize(outbound);
  }

  serialize(outbound: OutboundMessage) {
    return {
      id: outbound.id,
      ticketId: outbound.ticketId ?? undefined,
      ticketPublicId: outbound.ticket?.publicId,
      ticketMessageId: outbound.ticketMessageId ?? undefined,
      userId: outbound.userId ?? undefined,
      user: outbound.user
        ? {
            id: outbound.user.id,
            telegramId: outbound.user.telegramId,
            username: outbound.user.username ?? undefined,
            displayName: outbound.user.displayName ?? undefined,
          }
        : undefined,
      chatId: outbound.chatId,
      state: outbound.state,
      payload: outbound.payload,
      telegramMessageId: outbound.telegramMessageId ?? undefined,
      errorReason: outbound.errorReason ?? undefined,
      sentAt: outbound.sentAt ?? undefined,
      createdAt: outbound.createdAt,
      updatedAt: outbound.updatedAt,
    };
  }

  async enqueueBroadcast(
    payload: OutboundPayload,
    filters?: Parameters<UsersService['findForBroadcast']>[0],
  ) {
    const { users, total } = await this.usersService.findForBroadcast(filters ?? {});
    const result = await this.enqueueUsers(users, payload);
    return { queued: result.queued, total };
  }

  async createAttachmentUpload(file?: Express.Multer.File) {
    if (!file || !file.buffer) {
      throw new BadRequestException('File is required');
    }
    await fs.mkdir(this.attachmentsDir, { recursive: true });
    const ext = extname(file.originalname) || '';
    const filename = `outbound-${Date.now()}-${randomUUID().slice(0, 8)}${ext}`;
    await fs.writeFile(join(this.attachmentsDir, filename), file.buffer);
    return { url: this.buildPublicAttachmentUrl(filename) };
  }

  private buildPublicAttachmentUrl(filename: string) {
    if (this.publicBase) {
      return `${this.publicBase}${this.attachmentsPrefix}/${filename}`;
    }
    return `${this.attachmentsPrefix}/${filename}`;
  }

  private clonePayload(payload: OutboundPayload): OutboundPayload {
    return {
      ...payload,
      inlineKeyboard: payload.inlineKeyboard?.map((row) =>
        row.map((btn) => ({ ...btn })),
      ),
    };
  }
}
