import { Inject, Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { Queue } from 'bullmq';
import { APP_CONFIG, AppConfig } from '../config';

export const SCAN_QUEUE_NAME = 'scans';

export interface ScanJobData {
  repoUrl: string;
}

@Injectable()
export class ScanQueue implements OnApplicationShutdown {
  readonly queue: Queue<ScanJobData>;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.queue = new Queue<ScanJobData>(SCAN_QUEUE_NAME, {
      connection: { url: config.redisUrl },
      defaultJobOptions: {
        attempts: config.scanAttempts,
        backoff: { type: 'exponential', delay: config.retryDelayMs },
        removeOnComplete: { count: 1000 },
        removeOnFail: { count: 1000 },
      },
    });
    const logger = new Logger(ScanQueue.name);
    this.queue.on('error', (error) => logger.error(error.message));
  }

  /** Does nothing when the scan already has a job, because the scan ID is the job ID. */
  async add(scanId: string, repoUrl: string): Promise<void> {
    await this.queue.add('scan', { repoUrl }, { jobId: scanId });
  }

  async onApplicationShutdown(): Promise<void> {
    await this.queue.close();
  }
}
