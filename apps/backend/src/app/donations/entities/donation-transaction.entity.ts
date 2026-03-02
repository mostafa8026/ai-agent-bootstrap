import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import {
  DonationCurrency,
  DonationKind,
  DonationProvider,
  DonationStatus,
} from '../donation.types';
import { DonationOption } from './donation-option.entity';

@Entity({ name: 'donation_transactions' })
@Index(['reference'])
export class DonationTransaction {
  @PrimaryGeneratedColumn()
  id!: number;

  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column({ type: 'int' })
  userId!: number;

  @ManyToOne(() => DonationOption, { nullable: true })
  @JoinColumn({ name: 'optionId' })
  option?: DonationOption | null;

  @Column({ type: 'int', nullable: true })
  optionId?: number | null;

  @Column({ type: 'varchar', length: 24, default: 'donation' })
  kind!: DonationKind;

  @Column({ type: 'varchar', length: 10 })
  currency!: DonationCurrency;

  @Column({ type: 'numeric', precision: 14, scale: 2 })
  amount!: number;

  @Column({ type: 'varchar', length: 20 })
  provider!: DonationProvider;

  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status!: DonationStatus;

  @Column({ type: 'varchar', length: 255, nullable: true })
  reference?: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  gatewayUrl?: string | null;

  @Column({ type: 'jsonb', nullable: true })
  metadata?: Record<string, unknown> | null;

  @Column({ type: 'timestamp with time zone', nullable: true })
  completedAt?: Date | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updatedAt!: Date;
}
