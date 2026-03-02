import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RolesModule } from '../roles/roles.module';
import { User } from './entities/user.entity';
import { UserAccessService } from './user-access.service';

@Module({
  imports: [TypeOrmModule.forFeature([User]), RolesModule],
  providers: [UserAccessService],
  exports: [UserAccessService],
})
export class UserAccessModule {}
