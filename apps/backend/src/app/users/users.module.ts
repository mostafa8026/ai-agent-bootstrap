import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from './entities/user.entity';
import { DonationTransaction } from '../donations/entities/donation-transaction.entity';
import { Ticket } from '../tickets/entities/ticket.entity';
import { OutboundMessage } from '../tickets/entities/outbound-message.entity';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { SettingsModule } from '../settings/settings.module';
import { UserAccessModule } from './user-access.module';
import { I18nModule } from '@app/i18n';
import { backendBundles } from '../backend.i18n';
import { OutboundModule } from '../outbound/outbound.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      User,
      DonationTransaction,
      Ticket,
      OutboundMessage,
    ]),
    I18nModule.forRoot({ bundles: backendBundles }),
    SettingsModule,
    UserAccessModule,
    OutboundModule,
  ],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
