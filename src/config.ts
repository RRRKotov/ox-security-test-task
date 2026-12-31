import { tmpdir } from 'node:os';
import { join } from 'node:path';

export interface AppConfig {
  port: number;
  databaseUrl: string;
  redisUrl: string;
  embeddedWorker: boolean;
  workDir: string;
  trivyServerUrl: string | undefined;
  cloneTimeoutMs: number;
  trivyTimeoutMs: number;
  minFreeDiskBytes: number;
  scanAttempts: number;
  retryDelayMs: number;
}

export const APP_CONFIG = Symbol('APP_CONFIG');

function positiveInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }
  return value;
}

export function loadConfig(): AppConfig {
  return {
    port: positiveInt('PORT', 3000),
    databaseUrl:
      process.env.DATABASE_URL ?? 'postgres://guardian:guardian@localhost:5433/guardian',
    redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6380',
    embeddedWorker: process.env.EMBEDDED_WORKER !== 'false',
    workDir: process.env.WORK_DIR ?? join(tmpdir(), 'code-guardian'),
    trivyServerUrl: process.env.TRIVY_SERVER_URL || undefined,
    cloneTimeoutMs: positiveInt('CLONE_TIMEOUT_SECONDS', 300) * 1000,
    trivyTimeoutMs: positiveInt('TRIVY_TIMEOUT_SECONDS', 900) * 1000,
    minFreeDiskBytes: positiveInt('MIN_FREE_DISK_MB', 1024) * 1024 * 1024,
    scanAttempts: positiveInt('SCAN_ATTEMPTS', 3),
    retryDelayMs: positiveInt('RETRY_DELAY_SECONDS', 10) * 1000,
  };
}
