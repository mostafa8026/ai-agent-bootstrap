import {
  Body,
  Controller,
  DefaultValuePipe,
  Delete,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { RBAC_PERMISSIONS } from '@app/utils';
import { StartUserDto } from './dto/start-user.dto';
import { UpdateCurrencyDto } from './dto/update-currency.dto';
import { UsersService } from './users.service';
import { UpdateUserDto } from './dto/update-user.dto';
import { AcceptRulesDto } from './dto/accept-rules.dto';
import { ConfirmChannelJoinDto } from './dto/confirm-channel-join.dto';
import { JwtAuthGuard } from '../auth/auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permissions } from '../auth/permissions.decorator';
import { Public } from '../auth/public.decorator';

@Controller('users')
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
  ) {}

  @Public()
  @Post('start')
  async start(@Body() dto: StartUserDto) {
    const result = await this.usersService.upsertFromStart(dto);
    return {
      ...this.usersService.serializeUser(result.user),
      isNew: result.isNew,
    };
  }

  @Public()
  @Post('rules/accept')
  async acceptRules(@Body() dto: AcceptRulesDto) {
    return this.usersService.acceptRules(dto.telegramId, dto.rulesVersion);
  }

  @Public()
  @Post('channel/joined')
  async confirmChannelJoined(@Body() dto: ConfirmChannelJoinDto) {
    return this.usersService.confirmChannelJoin(dto.telegramId);
  }

  @Public()
  @Post('currency')
  async updateCurrency(@Body() dto: UpdateCurrencyDto) {
    return this.usersService.updateDonationCurrency(dto.telegramId, dto.currency);
  }

  @Public()
  @Post('update')
  async updateUser(@Body() dto: UpdateUserDto) {
    const user = await this.usersService.updateUser(dto, { allowAccessChanges: false });
    return this.usersService.serializeUser(user);
  }

  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(RBAC_PERMISSIONS.UsersManage)
  @Post('access')
  async updateAccess(@Body() dto: UpdateUserDto) {
    const user = await this.usersService.updateUser(dto, { allowAccessChanges: true });
    return this.usersService.serializeUser(user);
  }

  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(RBAC_PERMISSIONS.UsersManage)
  @Get()
  async findAll(
    @Query('skip', new DefaultValuePipe(0), ParseIntPipe) skip = 0,
    @Query('take', new DefaultValuePipe(50), ParseIntPipe) take = 50,
    @Query('search') search?: string,
    @Query('language') language?: string,
  ) {
    return this.usersService.findAll({
      skip,
      take,
      filters: {
        search,
        languageCode: language || undefined,
      },
    });
  }

  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(RBAC_PERMISSIONS.DashboardView, RBAC_PERMISSIONS.UsersManage)
  @Get('stats')
  async stats() {
    return this.usersService.stats();
  }

  @Public()
  @Get('by-telegram/:telegramId')
  async findByTelegramId(
    @Param('telegramId', ParseIntPipe) telegramId: number,
  ) {
    const user = await this.usersService.findByTelegramId(telegramId);
    return user ? this.usersService.serializeUser(user) : null;
  }

  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(RBAC_PERMISSIONS.UsersManage)
  @Get(':id')
  async findById(@Param('id', ParseIntPipe) id: number) {
    const user = await this.usersService.findByIdWithRelations(id);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return this.usersService.serializeUser(user);
  }

  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(RBAC_PERMISSIONS.UsersManage)
  @Delete(':id')
  async remove(@Param('id', ParseIntPipe) id: number) {
    return this.usersService.removeWithRelations(id);
  }
}
