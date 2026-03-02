import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { TicketMessage } from './ticket-message.entity';
import { Ticket } from './ticket.entity';
import { User } from '../../users/entities/user.entity';
import { InlineButton, OutboundMessageState } from '../ticket.types';

export type OutboundPayload = {
  text: string;
  parseMode?: 'Markdown' | 'MarkdownV2' | 'HTML';
  inlineKeyboard?: InlineButton[][];
  attachmentUrl?: string;
};

@Entity({ name: 'outbound_messages' })
export class OutboundMessage {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int', nullable: true })
  ticketId?: number | null;

  @ManyToOne(() => Ticket, { nullable: true, onDelete: 'CASCADE' })
  ticket?: Ticket | null;

  @Column({ type: 'int', nullable: true })
  ticketMessageId?: number | null;

  @ManyToOne(() => TicketMessage, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  ticketMessage?: TicketMessage | null;

  @Column({ type: 'int', nullable: true })
  userId?: number | null;

  @ManyToOne(() => User, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  user?: User | null;

  @Column({ type: 'bigint' })
  chatId!: number;

  @Index()
  @Column({ type: 'varchar', length: 16, default: 'init' })
  state!: OutboundMessageState;

  @Column({ type: 'jsonb' })
  payload!: OutboundPayload;

  @Column({ type: 'varchar', length: 500, nullable: true })
  errorReason?: string | null;

  @Column({ type: 'bigint', nullable: true })
  telegramMessageId?: number | null;

  @Column({ type: 'timestamp with time zone', nullable: true })
  sentAt?: Date | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updatedAt!: Date;
}
