import type { ScanErrorCode, ScanFailure } from '../scans/scan.types';

interface ScanErrorOptions extends ErrorOptions {
  /** False when running the scan again would fail the same way. */
  retryable?: boolean;
}

export class ScanError extends Error {
  readonly retryable: boolean;

  constructor(
    readonly code: ScanErrorCode,
    message: string,
    { retryable = true, ...options }: ScanErrorOptions = {},
  ) {
    super(message, options);
    this.name = 'ScanError';
    this.retryable = retryable;
  }
}

export function diskFullError(cause?: unknown): ScanError {
  return new ScanError('DISK_FULL', 'The worker does not have enough disk space for this scan', {
    cause,
  });
}

export function toScanFailure(error: unknown): ScanFailure {
  if (error instanceof ScanError) return { code: error.code, message: error.message };
  if (error instanceof Error && 'code' in error && error.code === 'ENOSPC') {
    return toScanFailure(diskFullError(error));
  }
  return { code: 'INTERNAL_ERROR', message: 'The scan failed because of an internal error' };
}
