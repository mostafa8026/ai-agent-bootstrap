import { Test } from '@nestjs/testing';
import { AppService } from './app.service';
import { ConfigService } from '@nestjs/config';
import { REDIS_CLIENT } from '@app/utils/server';
import type Redis from 'ioredis';
import { DataSource } from 'typeorm';

describe('AppService', () => {
  let service: AppService;
  let configService: jest.Mocked<ConfigService>;
  let dataSource: jest.Mocked<DataSource>;
  let redis: Pick<jest.Mocked<Redis>, 'ping'>;

  beforeAll(async () => {
    configService = {
      get: jest.fn().mockImplementation((key, fallback) => {
        if (key === 'BACKEND_URL') return 'http://localhost:3000/api';
        return fallback ?? key;
      }),
    } as unknown as jest.Mocked<ConfigService>;
    dataSource = {
      query: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
    } as unknown as jest.Mocked<DataSource>;
    redis = {
      ping: jest.fn().mockResolvedValue('PONG'),
    };

    const app = await Test.createTestingModule({
      providers: [
        AppService,
        {
          provide: ConfigService,
          useValue: configService,
        },
        {
          provide: DataSource,
          useValue: dataSource,
        },
        {
          provide: REDIS_CLIENT,
          useValue: redis,
        },
      ],
    }).compile();

    service = app.get<AppService>(AppService);
  });

  describe('getHealth', () => {
    it('should return health payload', async () => {
      await expect(service.getHealth()).resolves.toEqual(
        expect.objectContaining({
          status: 'ok',
          checkedAt: expect.any(String),
          backendUrl: 'http://localhost:3000/api',
          dependencies: expect.arrayContaining([
            expect.objectContaining({
              key: 'database',
              status: 'up',
              healthy: true,
            }),
            expect.objectContaining({
              key: 'redis',
              status: 'up',
              healthy: true,
            }),
          ]),
        }),
      );
    });
  });
});
