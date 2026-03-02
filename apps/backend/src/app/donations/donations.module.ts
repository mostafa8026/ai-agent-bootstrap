import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { DonationsService } from './donations.service';
import { DonationsController } from './donations.controller';
import { DonationOption } from './entities/donation-option.entity';
import { DonationTransaction } from './entities/donation-transaction.entity';
import { UsersModule } from '../users/users.module';
import { SettingsModule } from '../settings/settings.module';
import { TicketsModule } from '../tickets/tickets.module';

@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forFeature([DonationOption, DonationTransaction]),
    UsersModule,
    SettingsModule,
    TicketsModule,
  ],
  controllers: [DonationsController],
  providers: [DonationsService],
  exports: [DonationsService],
})
export class DonationsModule {}
