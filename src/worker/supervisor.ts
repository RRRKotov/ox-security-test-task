import { fork } from 'node:child_process';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';

const RESTART_DELAY_MS = 2000;

export function superviseWorker(): void {
  const logger = new Logger('Supervisor');
  let stopping = false;

  const start = (): void => {
    if (stopping) return;
    // fork() passes on Node flags, so --max-old-space-size also limits the worker.
    const worker = fork(join(__dirname, 'main.js'));
    const stop = (): void => {
      stopping = true;
      worker.kill('SIGTERM');
    };
    process.once('SIGTERM', stop);
    process.once('SIGINT', stop);
    worker.once('exit', (code, signal) => {
      process.off('SIGTERM', stop);
      process.off('SIGINT', stop);
      if (stopping) return;
      logger.error(`Worker exited (${signal ?? code}); restarting`);
      setTimeout(start, RESTART_DELAY_MS).unref();
    });
  };

  start();
}
