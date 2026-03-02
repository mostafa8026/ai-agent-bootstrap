import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { UsersModule } from '../users/users.module';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtAuthGuard } from './auth.guard';
import { PermissionsGuard } from './permissions.guard';
import { AdminBootstrapService } from './admin-bootstrap.service';
import { BotServiceGuard } from './bot-service.guard';

@Global()
@Module({
  imports: [ConfigModule, UsersModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtAuthGuard,
    PermissionsGuard,
    BotServiceGuard,
    AdminBootstrapService,
  ],
  exports: [AuthService, JwtAuthGuard, PermissionsGuard, BotServiceGuard],
})
export class AuthModule {}
