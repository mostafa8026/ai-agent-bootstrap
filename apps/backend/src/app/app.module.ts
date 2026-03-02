import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { UsersModule } from './users/users.module';
import { SettingsModule } from './settings/settings.module';
import { DonationsModule } from './donations/donations.module';
import { TicketsModule } from './tickets/tickets.module';
import { RolesModule } from './roles/roles.module';
import { AuthModule } from './auth/auth.module';
import { RedisModule } from '@app/utils/server';
import { ProxiesModule } from './proxies/proxies.module';
import { DevopsModule } from './devops/devops.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const isProduction = config.get<string>('NODE_ENV') === 'production';
        const defaultSync = isProduction ? 'false' : 'true';
        return {
          type: 'postgres',
          host: config.get<string>('DB_HOST', 'localhost'),
          port: parseInt(config.get<string>('DB_PORT', '5432'), 10),
          username: config.get<string>('DB_USERNAME', 'postgres'),
          password: config.get<string>('DB_PASSWORD', 'postgres'),
          database: config.get<string>('DB_NAME', 'appdb'),
          autoLoadEntities: true,
          synchronize: config.get<string>('DB_SYNCHRONIZE', defaultSync) === 'true',
          logging: config.get<string>('DB_LOGGING', 'false') === 'true',
        };
      },
    }),
    RedisModule,
    AuthModule,
    RolesModule,
    UsersModule,
    SettingsModule,
    DonationsModule,
    TicketsModule,
    ProxiesModule,
    DevopsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
