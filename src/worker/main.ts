import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { WorkerModule } from './worker.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.createApplicationContext(WorkerModule);
  app.enableShutdownHooks();
  // Fires only when forked by the API: stops the worker if its parent dies.
  process.once('disconnect', () => process.kill(process.pid, 'SIGTERM'));
}

bootstrap().catch((error: unknown) => {
  new Logger('Worker').error(error);
  process.exit(1);
});
