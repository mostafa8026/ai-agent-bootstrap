import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { RBAC_PERMISSIONS } from '@app/utils';
import { JwtAuthGuard } from '../auth/auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permissions } from '../auth/permissions.decorator';
import { Public } from '../auth/public.decorator';
import { BotServiceGuard } from '../auth/bot-service.guard';
import { CreateProxyDto } from './dto/create-proxy.dto';
import { UpdateProxyDto } from './dto/update-proxy.dto';
import { ProxyReportDto } from './dto/proxy-report.dto';
import { ProxiesService } from './proxies.service';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('proxies')
export class ProxiesController {
  constructor(private readonly proxiesService: ProxiesService) {}

  @Get()
  @Permissions(RBAC_PERMISSIONS.ProxiesManage)
  async findAll() {
    return this.proxiesService.findAll();
  }

  @Post()
  @Permissions(RBAC_PERMISSIONS.ProxiesManage)
  async create(@Body() dto: CreateProxyDto) {
    return this.proxiesService.create(dto);
  }

  @Patch(':id')
  @Permissions(RBAC_PERMISSIONS.ProxiesManage)
  async update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateProxyDto) {
    return this.proxiesService.update(id, dto);
  }

  @Post(':id/reset-stats')
  @Permissions(RBAC_PERMISSIONS.ProxiesManage)
  async resetStats(@Param('id', ParseIntPipe) id: number) {
    return this.proxiesService.resetStats(id);
  }

  @Delete(':id')
  @Permissions(RBAC_PERMISSIONS.ProxiesManage)
  async remove(@Param('id', ParseIntPipe) id: number) {
    await this.proxiesService.remove(id);
    return { ok: true };
  }

  @Public()
  @UseGuards(BotServiceGuard)
  @Get('pool')
  async listActive() {
    return this.proxiesService.listActive();
  }

  @Public()
  @UseGuards(BotServiceGuard)
  @Post(':id/report')
  async report(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ProxyReportDto,
  ) {
    return this.proxiesService.recordResult(id, dto);
  }
}
