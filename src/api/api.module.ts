import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { QueueModule } from '../queue/queue.module';
import { ScanRepository } from '../scans/scan.repository';
import { ScanService } from '../scans/scan.service';
import { ScanController } from './scan.controller';

@Module({
  imports: [DatabaseModule, QueueModule],
  controllers: [ScanController],
  providers: [ScanService, ScanRepository],
})
export class ApiModule {}
