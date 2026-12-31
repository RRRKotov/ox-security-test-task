import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ExpressAdapter } from '@bull-board/express';
import type { RequestHandler } from 'express';
import type { ScanQueue } from '../queue/scan.queue';

export const DASHBOARD_PATH = '/admin/queues';

export function createQueueDashboard({ queue }: ScanQueue): RequestHandler {
  const serverAdapter = new ExpressAdapter().setBasePath(DASHBOARD_PATH);
  createBullBoard({
    // Read-only because the dashboard has no authentication.
    queues: [new BullMQAdapter(queue, { readOnlyMode: true })],
    serverAdapter,
  });
  return serverAdapter.getRouter() as RequestHandler;
}
