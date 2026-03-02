import { Inject, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { REDIS_CLIENT } from '@app/utils/server';
import type Redis from 'ioredis';
import { DataSource } from 'typeorm';

type DependencyHealth = {
  key: 'database' | 'redis';
  label: string;
  status: 'up' | 'down';
  healthy: boolean;
  target?: string;
  message?: string;
};

@Injectable()
export class AppService {
  constructor(
    private readonly configService: ConfigService,
    private readonly dataSource: DataSource,
    @Optional()
    @Inject(REDIS_CLIENT)
    private readonly redis?: Redis,
  ) {}

  async getHealth() {
    const [database, redis] = await Promise.all([
      this.getDatabaseHealth(),
      this.getRedisHealth(),
    ]);
    const dependencies = [database, redis];
    const healthyCount = dependencies.filter((item) => item.healthy).length;
    const status =
      healthyCount === dependencies.length
        ? 'ok'
        : healthyCount > 0
          ? 'degraded'
          : 'down';
    const checkedAt = new Date().toISOString();

    return {
      status,
      checkedAt,
      dependencies,
      backendUrl: this.configService.get<string>(
        'BACKEND_URL',
        'http://localhost:3000/api',
      ),
    };
  }

  private async getDatabaseHealth(): Promise<DependencyHealth> {
    try {
      await this.dataSource.query('SELECT 1');
      return {
        key: 'database',
        label: 'PostgreSQL',
        status: 'up',
        healthy: true,
      };
    } catch (error) {
      return {
        key: 'database',
        label: 'PostgreSQL',
        status: 'down',
        healthy: false,
        message: (error as Error).message,
      };
    }
  }

  private async getRedisHealth(): Promise<DependencyHealth> {
    if (!this.redis) {
      return {
        key: 'redis',
        label: 'Redis',
        status: 'down',
        healthy: false,
        message: 'Redis client is not configured',
      };
    }

    try {
      const ping = await this.redis.ping();
      const healthy = ping === 'PONG';
      return {
        key: 'redis',
        label: 'Redis',
        status: healthy ? 'up' : 'down',
        healthy,
        ...(healthy
          ? {}
          : { message: `Unexpected Redis ping response: ${String(ping)}` }),
      };
    } catch (error) {
      return {
        key: 'redis',
        label: 'Redis',
        status: 'down',
        healthy: false,
        message: (error as Error).message,
      };
    }
  }

}
