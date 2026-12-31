import { setTimeout as delay } from 'node:timers/promises';
import {
  BeforeApplicationShutdown,
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { ScanQueue } from '../queue/scan.queue';
import { ScanRepository } from '../scans/scan.repository';
import { WorkspaceManager } from './workspace.manager';

const INTERVAL_MS = 30_000;
const MIN_AGE_MS = 60_000;
const PAGE_SIZE = 500;
const FIRST_ID = '00000000-0000-0000-0000-000000000000';

@Injectable()
export class ScanMaintenance implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger(ScanMaintenance.name);
  private readonly shutdown = new AbortController();
  private loop: Promise<void> = Promise.resolve();

  constructor(
    private readonly scans: ScanRepository,
    private readonly scanQueue: ScanQueue,
    private readonly workspaces: WorkspaceManager,
  ) {}

  onApplicationBootstrap(): void {
    this.loop = this.run();
  }

  async beforeApplicationShutdown(): Promise<void> {
    this.shutdown.abort();
    await this.loop;
  }

  private async run(): Promise<void> {
    const { signal } = this.shutdown;
    while (!signal.aborted) {
      try {
        await this.workspaces.removeOrphans(() => this.scans.listActive());
        await this.reconcile();
      } catch (error) {
        this.logger.error(error);
      }
      await delay(INTERVAL_MS, undefined, { signal }).catch(() => undefined);
    }
  }

  /** Repairs scans whose Postgres status and Redis job disagree after a crash or an outage. */
  private async reconcile(): Promise<void> {
    let afterId = FIRST_ID;
    for (;;) {
      const page = await this.scans.listUnsettled(MIN_AGE_MS, afterId, PAGE_SIZE);
      for (const { id, repoUrl } of page) {
        if (this.shutdown.signal.aborted) return;
        const state = await this.scanQueue.queue.getJobState(id);
        if (state === 'unknown') {
          await this.scanQueue.add(id, repoUrl);
          this.logger.warn(`Scan ${id} had no job and was enqueued again`);
        } else if (state === 'failed') {
          await this.scans.failUnsettled(id, {
            code: 'WORKER_CRASHED',
            message: 'The worker stopped before it could finish this scan',
          });
          this.logger.warn(`Scan ${id} was marked as failed because its job had failed`);
        }
      }
      const last = page.at(-1);
      if (!last || page.length < PAGE_SIZE) return;
      afterId = last.id;
    }
  }
}
