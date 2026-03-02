import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AuthService } from './auth.service';
import { ALLOW_QUERY_ACCESS_TOKEN_KEY } from './allow-query-access-token.decorator';
import { IS_PUBLIC_KEY } from './public.decorator';
import type { AuthenticatedUser } from './auth.types';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authService: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }
    const allowQueryAccessToken = this.reflector.getAllAndOverride<boolean>(
      ALLOW_QUERY_ACCESS_TOKEN_KEY,
      [context.getHandler(), context.getClass()],
    );
    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const token =
      this.extractBearerToken(request.headers.authorization) ||
      (allowQueryAccessToken ? this.extractQueryAccessToken(request) : null);
    if (!token) {
      throw new UnauthorizedException(
        allowQueryAccessToken
          ? 'Authorization header or access_token query parameter is required'
          : 'Authorization header is required',
      );
    }
    const user = await this.authService.validateToken(token);
    if (!user) {
      throw new UnauthorizedException('Invalid or expired token');
    }
    request.user = user;
    return true;
  }

  private extractBearerToken(authHeader?: string): string | null {
    if (!authHeader || typeof authHeader !== 'string') {
      return null;
    }
    const [scheme, token] = authHeader.split(' ');
    if (scheme !== 'Bearer' || !token) {
      return null;
    }
    return token;
  }

  private extractQueryAccessToken(request: Request): string | null {
    const value = request.query?.access_token;
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
    if (Array.isArray(value)) {
      const first = value.find((entry): entry is string => typeof entry === 'string');
      if (first?.trim()) {
        return first.trim();
      }
      return null;
    }
    return null;
  }
}
