import { join } from 'node:path';
import { Injectable } from '@nestjs/common';
import { ScanRepository } from '../scans/scan.repository';
import type { ScanJob, Vulnerability } from '../scans/scan.types';
import { GitClient } from './git.client';
import { readCriticalVulnerabilities } from './report-parser';
import { TrivyClient } from './trivy.client';
import { WorkspaceManager } from './workspace.manager';

const BATCH_SIZE = 100;

@Injectable()
export class ScanProcessor {
  constructor(
    private readonly scans: ScanRepository,
    private readonly workspaces: WorkspaceManager,
    private readonly git: GitClient,
    private readonly trivy: TrivyClient,
  ) {}

  async process(job: ScanJob, signal: AbortSignal): Promise<number> {
    return this.workspaces.use(job, async (workspace) => {
      const repoDir = join(workspace, 'repo');
      const reportPath = join(workspace, 'report.json');

      await this.git.clone(job.repoUrl, workspace, repoDir, signal);
      await this.trivy.scan(repoDir, workspace, reportPath, signal);
      return this.storeCriticals(job, reportPath, signal);
    });
  }

  private async storeCriticals(
    job: ScanJob,
    reportPath: string,
    signal: AbortSignal,
  ): Promise<number> {
    let batch: Vulnerability[] = [];
    let total = 0;
    for await (const vulnerability of readCriticalVulnerabilities(reportPath, signal)) {
      batch.push(vulnerability);
      total += 1;
      if (batch.length === BATCH_SIZE) {
        await this.scans.addVulnerabilities(job, batch);
        batch = [];
      }
    }
    if (batch.length > 0) await this.scans.addVulnerabilities(job, batch);
    return total;
  }
}
