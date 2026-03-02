import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OutboundMessage } from '../tickets/entities/outbound-message.entity';
import { OutboundQueueService } from './outbound-queue.service';

@Module({
  imports: [TypeOrmModule.forFeature([OutboundMessage])],
  providers: [OutboundQueueService],
  exports: [OutboundQueueService],
})
export class OutboundModule {}
