import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OpenAiService } from './openai.service';
import { OpenAiCache } from './openai-cache.entity';

@Global()
@Module({
  imports: [ConfigModule, TypeOrmModule.forFeature([OpenAiCache])],
  providers: [OpenAiService],
  exports: [OpenAiService],
})
export class OpenAiModule {}
