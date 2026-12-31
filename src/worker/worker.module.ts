import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { QueueModule } from '../queue/queue.module';
import { ScanRepository } from '../scans/scan.repository';
import { GitClient } from './git.client';
import { ScanMaintenance } from './scan.maintenance';
import { ScanProcessor } from './scan.processor';
import { ScanWorker } from './scan.worker';
import { TrivyClient } from './trivy.client';
import { WorkspaceManager } from './workspace.manager';

@Module({
  imports: [DatabaseModule, QueueModule],
  providers: [
    ScanRepository,
    WorkspaceManager,
    GitClient,
    TrivyClient,
    ScanProcessor,
    ScanWorker,
    ScanMaintenance,
  ],
})
export class WorkerModule {}
