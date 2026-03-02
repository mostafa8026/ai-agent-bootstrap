import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { TicketMessage } from './ticket-message.entity';
import { TicketState } from '../ticket.types';

@Entity({ name: 'tickets' })
@Index(['publicId'], { unique: true })
export class Ticket {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'varchar', length: 12 })
  publicId!: string;

  @Column({ type: 'int' })
  userId!: number;

  @ManyToOne(() => User, { nullable: false })
  user!: User;

  @Column({ type: 'varchar', length: 32, default: 'open' })
  state!: TicketState;

  @Column({ type: 'varchar', length: 255, nullable: true })
  subject?: string | null;

  @Column({ type: 'timestamp with time zone' })
  lastMessageAt!: Date;

  @Column({ type: 'integer', nullable: true })
  firstResponseSeconds?: number | null;

  @Column({ type: 'timestamp with time zone', nullable: true })
  firstRespondedAt?: Date | null;

  @OneToMany(() => TicketMessage, (message) => message.ticket, {
    cascade: ['remove'],
  })
  messages?: TicketMessage[];

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updatedAt!: Date;
}
