import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { OutboundMessage, OutboundPayload } from '../tickets/entities/outbound-message.entity';
import type { User } from '../users/entities/user.entity';

@Injectable()
export class OutboundQueueService {
  constructor(
    @InjectRepository(OutboundMessage)
    private readonly outboundRepository: Repository<OutboundMessage>,
  ) {}

  async enqueueUserMessage(
    user: Pick<User, 'id' | 'telegramId'>,
    payload: OutboundPayload,
  ) {
    const outbound = this.outboundRepository.create({
      userId: user.id,
      chatId: user.telegramId,
      payload: this.clonePayload(payload),
      state: 'init',
    });
    await this.outboundRepository.save(outbound);
    outbound.state = 'ready';
    await this.outboundRepository.save(outbound);
    return outbound;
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
