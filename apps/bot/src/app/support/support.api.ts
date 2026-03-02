import { Injectable, Logger } from '@nestjs/common';
import { AxiosError } from 'axios';
import { BotApiService } from '../auth/bot-api.service';

export interface TicketMessageDto {
  id: number;
  sender: 'user' | 'admin';
  text: string;
  attachmentUrl?: string;
  inlineButtons?: Array<Array<{ text: string; url?: string; callbackData?: string }>>;
  createdAt: string;
}

export interface TicketDto {
  id: number;
  publicId: string;
  state: 'open' | 'in_progress' | 'answered' | 'answered_back_by_user' | 'closed';
  subject?: string;
  lastMessageAt?: string;
  createdAt?: string;
  updatedAt?: string;
  messages?: TicketMessageDto[];
}

export interface OutboundMessageDto {
  id: number;
  ticketId?: number;
  ticketPublicId?: string;
  userId?: number;
  user?: {
    id: number;
    telegramId: number;
    username?: string;
    displayName?: string;
  };
  chatId: number;
  state: 'init' | 'ready' | 'in_progress' | 'sent' | 'error';
  payload: {
    text: string;
    parseMode?: 'Markdown' | 'MarkdownV2' | 'HTML';
    inlineKeyboard?: Array<Array<{ text: string; url?: string; callbackData?: string }>>;
    attachmentUrl?: string;
  };
}

@Injectable()
export class SupportApiService {
  private readonly logger = new Logger(SupportApiService.name);

  constructor(
    private readonly api: BotApiService,
  ) {}

  async createTicket(payload: {
    telegramId: number;
    message: string;
    attachmentUrl?: string;
    attachmentType?: string;
  }): Promise<TicketDto | null> {
    try {
      const response = await this.api.post<TicketDto>('/tickets', payload, payload.telegramId);
      return response.data ?? null;
    } catch (error) {
      this.logger.warn(`Failed to create ticket: ${(error as AxiosError).message}`);
      return null;
    }
  }

  async listTickets(
    telegramId: number,
    includeClosed = false,
    options?: { page?: number; pageSize?: number },
  ): Promise<{ data: TicketDto[]; total: number }> {
    try {
    const page = options?.page ?? 0;
    const pageSize = options?.pageSize ?? 20;
    const skip = page * pageSize;
    const take = pageSize;
    const response = await this.api.get<{ data: TicketDto[]; total: number }>(
      `/tickets/user/${telegramId}?includeClosed=${includeClosed}&skip=${skip}&take=${take}`,
      telegramId,
    );
    return response.data ?? { data: [], total: 0 };
  } catch (error) {
    this.logger.warn(`Failed to list tickets: ${(error as AxiosError).message}`);
    return { data: [], total: 0 };
    }
  }

  async fetchTicket(publicId: string, telegramId: number): Promise<TicketDto | null> {
    try {
      const response = await this.api.get<TicketDto>(`/tickets/${publicId}?telegramId=${telegramId}`, telegramId);
      return response.data ?? null;
    } catch (error) {
      const status = error instanceof AxiosError ? error.response?.status : undefined;
      const detail =
        error instanceof AxiosError && error.response?.data
          ? typeof error.response.data === 'string'
            ? error.response.data
            : JSON.stringify(error.response.data)
          : '';
      this.logger.warn(
        `Failed to load ticket ${publicId} for ${telegramId}: ${(error as AxiosError).message}${
          status ? ` (status ${status})` : ''
        }${detail ? ` body=${detail.slice(0, 300)}` : ''}`,
      );
      return null;
    }
  }

  async replyToTicket(publicId: string, payload: { telegramId: number; message: string; attachmentUrl?: string }) {
    try {
      const response = await this.api.post<TicketDto>(
        `/tickets/${publicId}/messages`,
        payload,
        payload.telegramId,
      );
      return response.data ?? null;
    } catch (error) {
      this.logger.warn(`Failed to reply to ticket ${publicId}: ${(error as AxiosError).message}`);
      return null;
    }
  }

  async closeTicket(publicId: string, telegramId: number) {
    try {
      await this.api.post(
        `/tickets/${publicId}/close`,
        { telegramId },
        telegramId,
      );
      return true;
    } catch (error) {
      this.logger.warn(`Failed to close ticket ${publicId}: ${(error as AxiosError).message}`);
      return false;
    }
  }

  async fetchNextOutboundMessage(): Promise<OutboundMessageDto | null> {
    try {
      const response = await this.api.post<OutboundMessageDto | null>('/messages/outbound/next');
      return response.data ?? null;
    } catch (error) {
      this.logger.debug(`Outbound fetch failed: ${(error as AxiosError).message}`);
      return null;
    }
  }

  async markOutboundSent(id: number, telegramMessageId?: number) {
    try {
      await this.api.post(`/messages/outbound/${id}/sent`, { telegramMessageId });
    } catch (error) {
      this.logger.debug(`Outbound mark sent failed: ${(error as AxiosError).message}`);
    }
  }

  async markOutboundError(id: number, reason: string) {
    try {
      await this.api.post(`/messages/outbound/${id}/error`, { reason });
    } catch (error) {
      this.logger.debug(`Outbound mark error failed: ${(error as AxiosError).message}`);
    }
  }
}
