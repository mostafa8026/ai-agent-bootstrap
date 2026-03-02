import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToMany,
  JoinTable,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { DonationCurrency } from '../../donations/donation.types';
import { Role } from '../../roles/entities/role.entity';

@Entity({ name: 'users' })
@Index(['telegramId'], { unique: true })
export class User {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'bigint' })
  telegramId!: number;

  @Column({ type: 'varchar', nullable: true })
  username?: string | null;

  @Column({ type: 'varchar', nullable: true })
  displayName?: string | null;

  @Column({ type: 'varchar', nullable: true })
  firstName?: string | null;

  @Column({ type: 'varchar', nullable: true })
  lastName?: string | null;

  @Column({ type: 'varchar', nullable: true })
  photoUrl?: string | null;

  @Column({ type: 'varchar', length: 10, default: 'toman' })
  donationCurrency!: DonationCurrency;

  @Column({ type: 'varchar', length: 16, default: 'regular' })
  userType!: 'admin' | 'regular';

  @Column({ type: 'varchar', length: 120, unique: true, nullable: true })
  authUsername?: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  authPasswordHash?: string | null;

  @Column({ type: 'varchar', default: 'fa' })
  languageCode!: string;

  @ManyToMany(() => Role, (role) => role.users, {
    cascade: false,
    eager: true,
  })
  @JoinTable({
    name: 'user_roles',
    joinColumn: { name: 'userId', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'roleId', referencedColumnName: 'id' },
  })
  roles?: Role[];

  @Column({ type: 'timestamp with time zone', nullable: true })
  rulesAcceptedAt?: Date | null;

  @Column({ type: 'int', default: 0 })
  rulesAcceptedVersion!: number;

  @Column({ type: 'timestamp with time zone', nullable: true })
  channelJoinedAt?: Date | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  lastSeen!: Date;
}
