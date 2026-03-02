import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity({ name: 'donation_options' })
export class DonationOption {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'jsonb', nullable: false, default: () => "'{}'" })
  title!: Record<string, string>;

  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0 })
  amountToman!: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0 })
  amountUsd!: number;

  @Column({ type: 'int', default: 0 })
  sortOrder!: number;

  @Column({ type: 'boolean', default: true })
  active!: boolean;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updatedAt!: Date;
}
