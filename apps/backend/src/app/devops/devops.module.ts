import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Setting } from '../settings/entities/setting.entity';
import { DevopsController } from './devops.controller';
import { DevopsService } from './devops.service';

@Module({
  imports: [TypeOrmModule.forFeature([Setting])],
  controllers: [DevopsController],
  providers: [DevopsService],
})
export class DevopsModule {}
