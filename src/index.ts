import 'reflect-metadata';
import { join } from 'node:path';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ApiModule } from './api/api.module';
import { createQueueDashboard, DASHBOARD_PATH } from './api/queue-dashboard';
import { APP_CONFIG, AppConfig } from './config';
import { ScanQueue } from './queue/scan.queue';
import { superviseWorker } from './worker/supervisor';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(ApiModule);
  const config = app.get<AppConfig>(APP_CONFIG);

  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useStaticAssets(join(__dirname, '..', 'public'));
  app.use(DASHBOARD_PATH, createQueueDashboard(app.get(ScanQueue)));
  app.enableShutdownHooks();
  await app.listen(config.port);
  new Logger('Api').log(`Listening on port ${config.port}`);

  if (config.embeddedWorker) superviseWorker();
}

bootstrap().catch((error: unknown) => {
  new Logger('Api').error(error);
  process.exit(1);
});
