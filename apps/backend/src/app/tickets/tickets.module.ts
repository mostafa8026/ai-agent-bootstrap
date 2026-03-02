import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersModule } from '../users/users.module';
import { Ticket } from './entities/ticket.entity';
import { TicketMessage } from './entities/ticket-message.entity';
import { OutboundMessage } from './entities/outbound-message.entity';
import { TicketsController } from './tickets.controller';
import { TicketsService } from './tickets.service';
import { OutboundMessagesService } from './outbound-messages.service';
import { OutboundMessagesController } from './outbound-messages.controller';
import { TitleGeneratorService } from './title-generator.service';
import { I18nModule } from '@app/i18n';
import { backendBundles } from '../backend.i18n';
import { SettingsModule } from '../settings/settings.module';
import { OpenAiModule } from '@app/openai';

@Module({
  imports: [
    TypeOrmModule.forFeature([Ticket, TicketMessage, OutboundMessage]),
    UsersModule,
    I18nModule.forRoot({ bundles: backendBundles }),
    SettingsModule,
    OpenAiModule,
  ],
  controllers: [TicketsController, OutboundMessagesController],
  providers: [TicketsService, OutboundMessagesService, TitleGeneratorService],
  exports: [TicketsService, OutboundMessagesService],
})
export class TicketsModule {}
