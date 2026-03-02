import Redis, { type RedisOptions } from 'ioredis';

export type RedisConfig = {
  host: string;
  port: number;
  password?: string;
  tls?: boolean;
  keyPrefix?: string;
};

let sharedClient: Redis | null = null;

export function buildRedisConfigFromEnv(env: NodeJS.ProcessEnv = process.env): RedisConfig {
  const host = env.REDIS_HOST || 'localhost';
  const port = Number(env.REDIS_PORT ?? 6379);
  const password = env.REDIS_PASSWORD || undefined;
  const tls = env.REDIS_TLS === 'true';
  const keyPrefix = env.REDIS_KEY_PREFIX || 'app:';
  return { host, port: Number.isNaN(port) ? 6379 : port, password, tls, keyPrefix };
}

export function createRedisClient(config?: Partial<RedisConfig>): Redis {
  const { host, port, password, tls, keyPrefix } = {
    ...buildRedisConfigFromEnv(),
    ...config,
  };
  const options: RedisOptions = {
    host,
    port,
    password,
    keyPrefix,
  };
  if (tls) {
    options.tls = {
      // accept self-signed for internal use; tighten if needed
      rejectUnauthorized: false,
    } as RedisOptions['tls'];
  }
  return new Redis(options);
}

export function getSharedRedisClient(config?: Partial<RedisConfig>): Redis {
  if (!sharedClient) {
    sharedClient = createRedisClient(config);
  }
  return sharedClient;
}

export function closeSharedRedisClient() {
  if (sharedClient) {
    sharedClient.disconnect();
    sharedClient = null;
  }
}
