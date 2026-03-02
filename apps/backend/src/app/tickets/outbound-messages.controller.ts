import {
  Body,
  Controller,
  DefaultValuePipe,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
  UseGuards,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Express } from 'express';
import { RBAC_PERMISSIONS } from '@app/utils';
import { OutboundMessagesService } from './outbound-messages.service';
import { OutboundErrorDto, OutboundSentDto } from './dto/outbound.dto';
import { BroadcastMessageDto, OutboundUserMessageDto } from './dto/outbound-user.dto';
import { OutboundMessageState } from './ticket.types';
import { JwtAuthGuard } from '../auth/auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permissions } from '../auth/permissions.decorator';
import { Public } from '../auth/public.decorator';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('messages/outbound')
export class OutboundMessagesController {
  constructor(private readonly outboundMessagesService: OutboundMessagesService) {}

  @Permissions(RBAC_PERMISSIONS.MessagesManage)
  @Get()
  async list(
    @Query('states', new DefaultValuePipe('')) statesRaw: string,
    @Query('skip', new DefaultValuePipe(0), ParseIntPipe) skip = 0,
    @Query('take', new DefaultValuePipe(50), ParseIntPipe) take = 50,
    @Query('ticket') ticketRaw?: string,
    @Query('ticketId', new DefaultValuePipe(0), ParseIntPipe) ticketId = 0,
    @Query('userId', new DefaultValuePipe(0), ParseIntPipe) userId = 0,
  ) {
    const states = statesRaw
      .split(',')
      .map((state) => state.trim())
      .filter(Boolean) as OutboundMessageState[];
    const normalizedTicket = ticketRaw?.trim() ?? '';
    const normalizedTicketWithoutPrefix = normalizedTicket.replace(/^#+/, '');
    const ticketFromText =
      Number.isInteger(Number(normalizedTicketWithoutPrefix)) &&
      Number(normalizedTicketWithoutPrefix) > 0
        ? Number(normalizedTicketWithoutPrefix)
        : undefined;

    const effectiveTicketId = ticketFromText ?? (ticketId || undefined);
    const ticketPublicId =
      !ticketFromText && normalizedTicketWithoutPrefix
        ? normalizedTicketWithoutPrefix
        : undefined;

    return this.outboundMessagesService.list({
      states,
      ticketId: effectiveTicketId,
      ticketPublicId,
      userId: userId || undefined,
      skip,
      take,
    });
  }

  @Permissions(RBAC_PERMISSIONS.MessagesManage)
  @Get(':id')
  async findById(@Param('id', ParseIntPipe) id: number) {
    const message = await this.outboundMessagesService.findById(id);
    if (!message) {
      throw new NotFoundException('Outbound message not found');
    }
    return this.outboundMessagesService.serialize(message);
  }

  @Public()
  @Post('next')
  async next() {
    const message = await this.outboundMessagesService.nextReady();
    return message ? this.outboundMessagesService.serialize(message) : null;
  }

  @Permissions(RBAC_PERMISSIONS.MessagesManage)
  @Post('users/:userId')
  async sendToUser(
    @Param('userId', ParseIntPipe) userId: number,
    @Body() dto: OutboundUserMessageDto,
  ) {
    const outbound = await this.outboundMessagesService.enqueueUserMessageById(userId, {
      text: dto.message,
      parseMode: dto.parseMode ?? 'HTML',
      inlineKeyboard: dto.inlineButtons,
      attachmentUrl: dto.attachmentUrl,
    });
    return this.outboundMessagesService.serialize(outbound);
  }

  @Permissions(RBAC_PERMISSIONS.MessagesManage)
  @Post('broadcast')
  async broadcast(@Body() dto: BroadcastMessageDto) {
    return this.outboundMessagesService.enqueueBroadcast(
      {
        text: dto.message,
        parseMode: dto.parseMode ?? 'HTML',
        inlineKeyboard: dto.inlineButtons,
        attachmentUrl: dto.attachmentUrl,
      },
      {
        search: dto.filters?.search,
        languageCode: dto.filters?.language,
      },
    );
  }

  @Permissions(RBAC_PERMISSIONS.MessagesManage)
  @Post('attachments')
  @UseInterceptors(FileInterceptor('file'))
  async uploadAttachment(@UploadedFile() file?: Express.Multer.File) {
    return this.outboundMessagesService.createAttachmentUpload(file);
  }

  @Public()
  @Post(':id/sent')
  async markSent(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: OutboundSentDto,
  ) {
    return this.outboundMessagesService.markSent(id, dto.telegramMessageId);
  }

  @Public()
  @Post(':id/error')
  async markError(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: OutboundErrorDto,
  ) {
    return this.outboundMessagesService.markError(id, dto.reason);
  }
}
