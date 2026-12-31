import { mkdir, readdir, rm, statfs } from 'node:fs/promises';
import { join } from 'node:path';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config';
import type { ScanJob } from '../scans/scan.types';
import { diskFullError } from './scan-error';

const WORKSPACE_NAME = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\.\d+$/;

type Claim = Pick<ScanJob, 'id' | 'attempt'>;

@Injectable()
export class WorkspaceManager {
  private readonly logger = new Logger(WorkspaceManager.name);

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  async use<T>(job: Claim, task: (directory: string) => Promise<T>): Promise<T> {
    const directory = join(this.config.workDir, this.nameOf(job));
    try {
      await mkdir(directory, { recursive: true });
      const { bavail, bsize } = await statfs(directory);
      if (bavail * bsize < this.config.minFreeDiskBytes) throw diskFullError();
      return await task(directory);
    } finally {
      await this.remove(directory);
    }
  }

  /** Deletes directories left behind by workers that were killed mid-scan. */
  async removeOrphans(listActive: () => Promise<Claim[]>): Promise<void> {
    await mkdir(this.config.workDir, { recursive: true });
    // Listing before querying means a scan claimed in between is never mistaken for an orphan.
    const names = (await readdir(this.config.workDir)).filter((name) => WORKSPACE_NAME.test(name));
    if (names.length === 0) return;
    const active = new Set((await listActive()).map((claim) => this.nameOf(claim)));
    for (const name of names) {
      if (!active.has(name)) await this.remove(join(this.config.workDir, name));
    }
  }

  private nameOf(claim: Claim): string {
    return `${claim.id}.${claim.attempt}`;
  }

  private async remove(directory: string): Promise<void> {
    try {
      await rm(directory, { recursive: true, force: true, maxRetries: 3 });
    } catch (error) {
      this.logger.error(`Could not delete ${directory}; it will be retried`, error);
    }
  }
}
