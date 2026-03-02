import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { AuthUser } from './auth-user.decorator';
import type { AuthenticatedUser } from './auth.types';
import { JwtAuthGuard } from './auth.guard';
import { Public } from './public.decorator';
import { BotAuthDto } from './dto/bot-auth.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  async login(@Body() dto: LoginDto) {
    return this.authService.login(dto.username, dto.password);
  }

  @Public()
  @Post('refresh')
  async refresh(@Body() dto: RefreshTokenDto) {
    return this.authService.refresh(dto.refreshToken);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  async me(@AuthUser() user: AuthenticatedUser) {
    const profile = await this.authService.getProfile(user.id);
    return { user: profile };
  }

  @Public()
  @Post('bot-token')
  async botToken(@Body() dto: BotAuthDto) {
    return this.authService.issueBotToken(dto);
  }
}
