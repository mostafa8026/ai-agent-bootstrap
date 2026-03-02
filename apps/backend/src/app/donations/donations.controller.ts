import {
  BadRequestException,
  Body,
  Controller,
  DefaultValuePipe,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { RBAC_PERMISSIONS } from '@app/utils';
import { DonationCurrency, DonationStatus } from './donation.types';
import { DonationsService } from './donations.service';
import { CreateDonationDto } from './dto/create-donation.dto';
import { UpdateDonationOptionsDto } from './dto/update-options.dto';
import { SubmitTetherDto } from './dto/submit-tether.dto';
import { JwtAuthGuard } from '../auth/auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permissions } from '../auth/permissions.decorator';
import { Public } from '../auth/public.decorator';

@Controller('donations')
export class DonationsController {
  constructor(private readonly donationsService: DonationsService) {}

  @Public()
  @Get('options')
  async options() {
    return this.donationsService.listOptions();
  }

  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(RBAC_PERMISSIONS.DonationsManage, RBAC_PERMISSIONS.SettingsManage)
  @Post('options')
  async saveOptions(@Body() dto: UpdateDonationOptionsDto) {
    return this.donationsService.updateOptions(dto);
  }

  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(RBAC_PERMISSIONS.DashboardView, RBAC_PERMISSIONS.DonationsManage)
  @Get('stats')
  async stats() {
    return this.donationsService.stats();
  }

  @Public()
  @Post()
  async start(@Body() dto: CreateDonationDto) {
    return this.donationsService.createDonation(dto);
  }

  @Public()
  @Post(':id/tether')
  async submitTether(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SubmitTetherDto,
  ) {
    return this.donationsService.submitTetherHash(id, dto);
  }

  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(RBAC_PERMISSIONS.DonationsManage)
  @Get()
  async list(
    @Query('skip', new DefaultValuePipe(0), ParseIntPipe) skip = 0,
    @Query('take', new DefaultValuePipe(50), ParseIntPipe) take = 50,
    @Query('userId', new DefaultValuePipe(0), ParseIntPipe) userId = 0,
    @Query('status') status?: DonationStatus,
    @Query('currency') currency?: DonationCurrency,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('minAmount') minAmount?: string,
    @Query('maxAmount') maxAmount?: string,
  ) {
    const fromDate = from ? new Date(from) : undefined;
    const toDate = to ? new Date(to) : undefined;
    const min = minAmount !== undefined ? Number(minAmount) : undefined;
    const max = maxAmount !== undefined ? Number(maxAmount) : undefined;
    return this.donationsService.listTransactions(skip, take, {
      userId: userId || undefined,
      status: status && ['pending', 'completed', 'failed', 'cancelled'].includes(status)
        ? status
        : undefined,
      currency: currency && ['toman', 'usd'].includes(currency) ? currency : undefined,
      from: fromDate && !Number.isNaN(fromDate.getTime()) ? fromDate : undefined,
      to: toDate && !Number.isNaN(toDate.getTime()) ? toDate : undefined,
      minAmount: min !== undefined && !Number.isNaN(min) ? min : undefined,
      maxAmount: max !== undefined && !Number.isNaN(max) ? max : undefined,
    });
  }

  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(RBAC_PERMISSIONS.DonationsManage)
  @Get('top')
  async top(
    @Query('take', new DefaultValuePipe(20), ParseIntPipe) take = 20,
  ) {
    return this.donationsService.topDonors(take);
  }

  @Public()
  @Get('user/:telegramId/summary')
  async userSummary(@Param('telegramId', ParseIntPipe) telegramId: number) {
    return this.donationsService.userSummary(telegramId);
  }

  @Public()
  @Get('zarinpal/callback')
  async zarinpalCallback(
    @Res() res: Response,
    @Query('Authority') authority?: string,
    @Query('Status') status?: string,
  ) {
    if (!authority) {
      throw new BadRequestException('Authority is required');
    }
    const result = await this.donationsService.verifyZarinpal(authority, status);
    const html = this.donationsService.renderZarinpalResultPage(result);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  }

  @Public()
  @Get('zarinpal/redirect')
  async zarinpalRedirect(
    @Res() res: Response,
    @Query('authority') authority?: string,
    @Query('Authority') authorityLegacy?: string,
  ) {
    const resolvedAuthority = authority ?? authorityLegacy;
    if (!resolvedAuthority) {
      throw new BadRequestException('Authority is required');
    }
    const html = await this.donationsService.renderZarinpalRedirect(resolvedAuthority);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  }

  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(RBAC_PERMISSIONS.DonationsManage)
  @Get(':id')
  async findOne(
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.donationsService.findTransactionById(id);
  }
}
