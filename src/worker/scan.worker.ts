import {
  BeforeApplicationShutdown,
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { type Job, UnrecoverableError, WaitingError, Worker } from 'bullmq';
import { APP_CONFIG, AppConfig } from '../config';
import { SCAN_QUEUE_NAME, ScanJobData } from '../queue/scan.queue';
import { ScanRepository } from '../scans/scan.repository';
import type { ScanJob } from '../scans/scan.types';
import { ScanError, toScanFailure } from './scan-error';
import { ScanProcessor } from './scan.processor';

@Injectable()
export class ScanWorker implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger(ScanWorker.name);
  private worker: Worker<ScanJobData> | undefined;
  private stopping = false;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly scans: ScanRepository,
    private readonly processor: ScanProcessor,
  ) {}

  onApplicationBootstrap(): void {
    const worker = new Worker<ScanJobData>(
      SCAN_QUEUE_NAME,
      (job, token, signal) => this.handle(job, token, signal ?? new AbortController().signal),
      {
        connection: { url: this.config.redisUrl },
        concurrency: 1,
        lockDuration: 60_000,
        stalledInterval: 30_000,
        maxStalledCount: 2,
      },
    );
    worker.on('error', (error) => this.logger.error(error.message));
    worker.on('stalled', (id) => this.logger.warn(`Scan ${id} was interrupted and will run again`));
    worker.on('lockRenewalFailed', (ids) => ids.forEach((id) => worker.cancelJob(id)));
    this.worker = worker;
  }

  async beforeApplicationShutdown(): Promise<void> {
    this.stopping = true;
    this.worker?.cancelAllJobs();
    await this.worker?.close();
  }

  private async handle(
    job: Job<ScanJobData>,
    token: string | undefined,
    signal: AbortSignal,
  ): Promise<void> {
    const scan = await this.scans.beginAttempt(String(job.id));
    if (!scan) return;

    this.logger.log(`Scan ${scan.id} started (attempt ${scan.attempt})`);
    try {
      const criticalCount = await this.processor.process(scan, signal);
      await this.scans.markFinished(scan);
      this.logger.log(`Scan ${scan.id} finished with ${criticalCount} critical vulnerabilities`);
    } catch (error) {
      if (!signal.aborted) return this.fail(job, scan, error);

      await this.scans.markQueued(scan);
      if (!this.stopping) throw new Error('The worker lost its lock on this job');
      // Returning the job to the queue keeps a deployment from using up an attempt.
      await job.moveToWait(token);
      this.logger.warn(`Scan ${scan.id} returned to the queue because the worker is stopping`);
      throw new WaitingError();
    }
  }

  private async fail(job: Job<ScanJobData>, scan: ScanJob, error: unknown): Promise<never> {
    const failure = toScanFailure(error);
    const retryable = !(error instanceof ScanError) || error.retryable;
    const willRetry = retryable && job.attemptsMade + 1 < (job.opts.attempts ?? 1);

    this.logger.error(`Scan ${scan.id} failed${willRetry ? ' and will be retried' : ''}`, error);
    if (willRetry) await this.scans.markQueued(scan);
    else await this.scans.markFailed(scan, failure);

    const reason = `${failure.code}: ${failure.message}`;
    throw retryable ? new Error(reason) : new UnrecoverableError(reason);
  }
}
