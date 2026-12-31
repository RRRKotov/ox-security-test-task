import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ScanService } from '../scans/scan.service';
import type { ScanView } from '../scans/scan.types';
import { CreateScanDto, GetScanQueryDto } from './scan.dto';

@Controller('api/scan')
export class ScanController {
  constructor(private readonly scans: ScanService) {}

  @Post()
  @HttpCode(202)
  create(@Body() body: CreateScanDto): Promise<{ scanId: string; status: 'Queued' }> {
    return this.scans.enqueue(body.repoUrl);
  }

  @Get(':scanId')
  get(
    @Param('scanId', ParseUUIDPipe) scanId: string,
    @Query() query: GetScanQueryDto,
  ): Promise<ScanView> {
    return this.scans.getScan(scanId, query.limit, query.cursor);
  }
}
