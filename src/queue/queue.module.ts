import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { ScanQueue } from './scan.queue';

@Module({
  imports: [DatabaseModule],
  providers: [ScanQueue],
  exports: [ScanQueue],
})
export class QueueModule {}
