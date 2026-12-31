import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream';
import { parser } from 'stream-json';
import { pick } from 'stream-json/filters/pick.js';
import { streamValues } from 'stream-json/streamers/stream-values.js';
import type { Vulnerability } from '../scans/scan.types';
import { ScanError } from './scan-error';

const MAX_TEXT_CHARS = 2000;

// Matching each vulnerability, not each result, keeps one huge result from being assembled in memory.
const VULNERABILITY_PATH = /^Results\.\d+\.Vulnerabilities\.\d+$/;

type RawVulnerability = Partial<
  Record<
    | 'VulnerabilityID'
    | 'PkgName'
    | 'InstalledVersion'
    | 'FixedVersion'
    | 'Severity'
    | 'Title'
    | 'PrimaryURL',
    unknown
  >
>;

function text(value: unknown): string | null {
  if (typeof value !== 'string' || value === '') return null;
  // Postgres text columns reject NUL characters.
  return value.slice(0, MAX_TEXT_CHARS).replaceAll('\0', '');
}

function toVulnerability(raw: RawVulnerability): Vulnerability {
  return {
    vulnerabilityId: text(raw.VulnerabilityID) ?? 'UNKNOWN',
    pkgName: text(raw.PkgName) ?? 'unknown',
    installedVersion: text(raw.InstalledVersion),
    fixedVersion: text(raw.FixedVersion),
    title: text(raw.Title),
    primaryUrl: text(raw.PrimaryURL),
  };
}

export async function* readCriticalVulnerabilities(
  reportPath: string,
  signal?: AbortSignal,
): AsyncGenerator<Vulnerability> {
  const values = pipeline(
    createReadStream(reportPath, { signal }),
    parser.asStream({ streamValues: false }),
    pick.asStream({ filter: VULNERABILITY_PATH }),
    streamValues.asStream(),
    // Errors reach the loop below because pipeline destroys the last stream with them.
    () => undefined,
  ) as AsyncIterable<{ value: RawVulnerability | null }>;

  try {
    for await (const { value } of values) {
      if (value?.Severity === 'CRITICAL') yield toVulnerability(value);
    }
  } catch (cause) {
    signal?.throwIfAborted();
    throw new ScanError('REPORT_INVALID', 'The Trivy report could not be parsed', {
      cause,
      retryable: false,
    });
  }
}
