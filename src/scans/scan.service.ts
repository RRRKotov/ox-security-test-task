import { randomUUID } from 'node:crypto';
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ScanQueue } from '../queue/scan.queue';
import { normalizeGithubUrl } from './github-url';
import { ScanRepository } from './scan.repository';
import type { ScanView } from './scan.types';

@Injectable()
export class ScanService {
  private readonly logger = new Logger(ScanService.name);

  constructor(
    private readonly scans: ScanRepository,
    private readonly queue: ScanQueue,
  ) {}

  async enqueue(repoUrl: string): Promise<{ scanId: string; status: 'Queued' }> {
    const cloneUrl = normalizeGithubUrl(repoUrl);
    if (!cloneUrl) {
      throw new BadRequestException('repoUrl must look like https://github.com/{owner}/{repo}');
    }
    const scanId = randomUUID();
    await this.scans.create(scanId, cloneUrl);
    // Not awaited: the scan is already saved, and ScanMaintenance enqueues it if Redis is down.
    this.queue.add(scanId, cloneUrl).catch((error: unknown) => {
      this.logger.error(`Could not enqueue scan ${scanId}; it will be retried`, error);
    });
    return { scanId, status: 'Queued' };
  }

  async getScan(scanId: string, limit: number, cursor: string): Promise<ScanView> {
    const scan = await this.scans.findById(scanId);
    if (!scan) throw new NotFoundException('Scan not found');

    const view: ScanView = { scanId: scan.id, repoUrl: scan.repoUrl, status: scan.status };
    if (scan.error) view.error = scan.error;
    if (scan.status !== 'Finished') return view;

    const [criticalCount, page] = await Promise.all([
      this.scans.countVulnerabilities(scanId),
      this.scans.listVulnerabilities(scanId, limit, cursor),
    ]);
    return {
      ...view,
      criticalCount,
      criticalVulnerabilities: page.items,
      nextCursor: page.nextCursor,
    };
  }
}
