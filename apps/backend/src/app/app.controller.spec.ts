import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ConfigService } from '@nestjs/config';
import { REDIS_CLIENT } from '@app/utils/server';
import type Redis from 'ioredis';
import { DataSource } from 'typeorm';

describe('AppController', () => {
  let app: TestingModule;
  let dataSource: jest.Mocked<DataSource>;
  let redis: Pick<jest.Mocked<Redis>, 'ping'>;

  beforeAll(async () => {
    dataSource = {
      query: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
    } as unknown as jest.Mocked<DataSource>;
    redis = {
      ping: jest.fn().mockResolvedValue('PONG'),
    };

    app = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn().mockImplementation((key: string, fallback?: string) => {
              if (key === 'BACKEND_URL') return 'http://localhost:3000/api';
              return fallback ?? key;
            }),
          },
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
  });

  describe('getHealth', () => {
    it('should return api health data', async () => {
      const appController = app.get<AppController>(AppController);
      await expect(appController.getHealth()).resolves.toEqual(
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
