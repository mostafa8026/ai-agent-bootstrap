import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProxyPool } from './entities/proxy.entity';
import { ProxiesService } from './proxies.service';
import { ProxiesController } from './proxies.controller';

@Module({
  imports: [TypeOrmModule.forFeature([ProxyPool])],
  controllers: [ProxiesController],
  providers: [ProxiesService],
})
export class ProxiesModule {}
