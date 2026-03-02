import {
  Column,
  CreateDateColumn,
  Entity,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Ticket } from './ticket.entity';
import { InlineButton, TicketMessageSender } from '../ticket.types';

@Entity({ name: 'ticket_messages' })
export class TicketMessage {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int' })
  ticketId!: number;

  @ManyToOne(() => Ticket, (ticket) => ticket.messages, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  ticket!: Ticket;

  @Column({ type: 'varchar', length: 16 })
  sender!: TicketMessageSender;

  @Column({ type: 'text' })
  text!: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  attachmentUrl?: string | null;

  @Column({ type: 'jsonb', nullable: true })
  inlineButtons?: InlineButton[][] | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt!: Date;
}
