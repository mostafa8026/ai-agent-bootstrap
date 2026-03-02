/**
 * This is not a production server yet!
 * This is only a minimal backend to get started.
 */

import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'path';
import { json, urlencoded } from 'express';
import { AppModule } from './app/app.module';
import { FileLogger } from './app/logging/file-logger';

async function bootstrap() {
  const logger = new FileLogger();
  Logger.overrideLogger(logger);
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger,
  });
  app.use(json({ limit: '50mb' }));
  app.use(urlencoded({ limit: '50mb', extended: true }));
  const globalPrefix = 'api';
  app.setGlobalPrefix(globalPrefix);
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  const corsOriginsRaw = process.env.CORS_ORIGINS;
  const corsOrigins =
    !corsOriginsRaw || corsOriginsRaw === '*'
      ? true
      : corsOriginsRaw.split(',').map((o) => o.trim()).filter(Boolean);
  app.enableCors({
    origin: true,
    credentials: true,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });
  const attachmentsDir =
    process.env.TICKET_ATTACHMENTS_DIR || join(process.cwd(), 'uploads', 'tickets');
  app.useStaticAssets(attachmentsDir, { prefix: '/uploads/tickets/' });
  const outboundDir =
    process.env.OUTBOUND_ATTACHMENTS_DIR || join(process.cwd(), 'uploads', 'outbound');
  app.useStaticAssets(outboundDir, { prefix: '/uploads/outbound/' });
  const helpMediaDir = join(process.cwd(), 'uploads', 'help');
  app.useStaticAssets(helpMediaDir, { prefix: '/uploads/help/' });
  const port = process.env.BACKEND_PORT || 3000;
  await app.listen(port);
  Logger.log(
    `🚀 Application is running on: http://localhost:${port}/${globalPrefix}`
  );
}

bootstrap();
