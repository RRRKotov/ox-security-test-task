export type ScanStatus = 'Queued' | 'Scanning' | 'Finished' | 'Failed';

export type ScanErrorCode =
  | 'CLONE_FAILED'
  | 'TRIVY_FAILED'
  | 'REPORT_INVALID'
  | 'TIMEOUT'
  | 'DISK_FULL'
  | 'WORKER_CRASHED'
  | 'INTERNAL_ERROR';

export interface Vulnerability {
  vulnerabilityId: string;
  pkgName: string;
  installedVersion: string | null;
  fixedVersion: string | null;
  title: string | null;
  primaryUrl: string | null;
}

export interface ScanFailure {
  code: ScanErrorCode;
  message: string;
}

export interface Scan {
  id: string;
  repoUrl: string;
  status: ScanStatus;
  error: ScanFailure | null;
}

export interface ScanJob {
  id: string;
  repoUrl: string;
  /** Identifies the run: a worker whose attempt was superseded can no longer update the scan. */
  attempt: number;
}

export interface VulnerabilityPage {
  items: Vulnerability[];
  nextCursor: string | null;
}

export interface ScanView {
  scanId: string;
  repoUrl: string;
  status: ScanStatus;
  error?: ScanFailure;
  criticalCount?: number;
  criticalVulnerabilities?: Vulnerability[];
  nextCursor?: string | null;
}
