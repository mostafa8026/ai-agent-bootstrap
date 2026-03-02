import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';

@Injectable()
export class BotServiceGuard implements CanActivate {
  constructor(private readonly configService: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const secret = this.configService.get<string>('BOT_SERVICE_SECRET');
    if (!secret) {
      throw new UnauthorizedException('Bot service auth not configured');
    }
    const request = context.switchToHttp().getRequest<Request>();
    const header = request.headers['x-bot-secret'];
    if (!header || typeof header !== 'string') {
      throw new UnauthorizedException('Bot secret header is required');
    }
    if (header !== secret) {
      throw new UnauthorizedException('Invalid bot secret');
    }
    return true;
  }
}
