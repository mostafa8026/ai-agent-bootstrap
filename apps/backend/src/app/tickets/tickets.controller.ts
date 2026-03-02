import {
  Body,
  Controller,
  DefaultValuePipe,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
  UseGuards,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { RBAC_PERMISSIONS } from '@app/utils';
import { CreateTicketDto } from './dto/create-ticket.dto';
import { ReplyTicketDto } from './dto/reply-ticket.dto';
import { TicketsService } from './tickets.service';
import { AdminReplyDto } from './dto/admin-reply.dto';
import { UpdateTicketStateDto } from './dto/update-ticket-state.dto';
import { CloseTicketDto } from './dto/close-ticket.dto';
import { JwtAuthGuard } from '../auth/auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permissions } from '../auth/permissions.decorator';
import { Public } from '../auth/public.decorator';

@Controller('tickets')
export class TicketsController {
  constructor(private readonly ticketsService: TicketsService) {}

  @Public()
  @Post()
  async create(@Body() dto: CreateTicketDto) {
    return this.ticketsService.create(dto);
  }

  @Public()
  @Get('user/:telegramId')
  async listForUser(
    @Param('telegramId', ParseIntPipe) telegramId: number,
    @Query('includeClosed') includeClosedRaw?: string,
    @Query('skip', new DefaultValuePipe(0), ParseIntPipe) skip = 0,
    @Query('take', new DefaultValuePipe(20), ParseIntPipe) take = 20,
  ) {
    const includeClosed = includeClosedRaw === 'true';
    return this.ticketsService.listForUser(telegramId, { includeClosed, skip, take });
  }

  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(RBAC_PERMISSIONS.TicketsManage)
  @Get()
  async listAll(
    @Query('states') statesRaw?: string,
    @Query('search') search?: string,
    @Query('includeClosed') includeClosedRaw?: string,
    @Query('userId') userIdRaw?: string,
    @Query('skip', new DefaultValuePipe(0), ParseIntPipe) skip = 0,
    @Query('take', new DefaultValuePipe(50), ParseIntPipe) take = 50,
  ) {
    const states = (statesRaw ?? '')
      .split(',')
      .map((state) => state.trim())
      .filter(Boolean);
    const userId = userIdRaw ? Number(userIdRaw) : undefined;
    return this.ticketsService.listAll({
      states: states as Parameters<typeof this.ticketsService.listAll>[0]['states'],
      search,
      includeClosed: includeClosedRaw === 'true',
      userId:
        typeof userId === 'number' && Number.isInteger(userId) && userId > 0
          ? userId
          : undefined,
      skip,
      take,
    });
  }

  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(RBAC_PERMISSIONS.DashboardView, RBAC_PERMISSIONS.TicketsManage)
  @Get('stats')
  async stats() {
    return this.ticketsService.stats();
  }

  @Public()
  @Get(':publicId')
  async detail(
    @Param('publicId') publicId: string,
    @Query('telegramId') telegramIdRaw?: string,
  ) {
    const telegramId = telegramIdRaw ? Number(telegramIdRaw) : undefined;
    return this.ticketsService.findByPublicId(publicId, telegramId);
  }

  @Post(':publicId/messages')
  async reply(
    @Param('publicId') publicId: string,
    @Body() dto: ReplyTicketDto,
  ) {
    return this.ticketsService.replyAsUser(publicId, dto);
  }

  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(RBAC_PERMISSIONS.TicketsManage)
  @Post(':publicId/respond')
  async respond(
    @Param('publicId') publicId: string,
    @Body() dto: AdminReplyDto,
  ) {
    return this.ticketsService.replyAsAdmin(publicId, dto);
  }

  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(RBAC_PERMISSIONS.TicketsManage)
  @Post(':publicId/attachments')
  @UseInterceptors(FileInterceptor('file'))
  async uploadAttachment(
    @Param('publicId') publicId: string,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.ticketsService.createAttachmentUpload(publicId, file);
  }

  @Public()
  @Post(':publicId/close')
  async close(
    @Param('publicId') publicId: string,
    @Body() dto: CloseTicketDto,
  ) {
    return this.ticketsService.close(publicId, dto);
  }

  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(RBAC_PERMISSIONS.TicketsManage)
  @Patch(':publicId/state')
  async updateState(
    @Param('publicId') publicId: string,
    @Body() dto: UpdateTicketStateDto,
  ) {
    return this.ticketsService.changeState(publicId, dto);
  }
}
