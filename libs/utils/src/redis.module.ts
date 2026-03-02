import { Global, Module } from '@nestjs/common';
import type Redis from 'ioredis';
import { createRedisClient, getSharedRedisClient, type RedisConfig } from './redis';

export const REDIS_CLIENT = 'REDIS_CLIENT';

@Global()
@Module({
  providers: [
    {
      provide: REDIS_CLIENT,
      useFactory: (): Redis => {
        // reuse singleton to avoid multiple connections
        return getSharedRedisClient();
      },
    },
  ],
  exports: [REDIS_CLIENT],
})
export class RedisModule {}
