import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Vulnerability } from '../scans/scan.types';
import { readCriticalVulnerabilities } from './report-parser';
import { ScanError } from './scan-error';

let directory: string;

before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'report-parser-'));
});

after(async () => {
  await rm(directory, { recursive: true, force: true });
});

async function parse(content: string): Promise<Vulnerability[]> {
  const path = join(directory, 'report.json');
  await writeFile(path, content);
  const found: Vulnerability[] = [];
  for await (const vulnerability of readCriticalVulnerabilities(path)) found.push(vulnerability);
  return found;
}

const critical = (id: string) => ({ VulnerabilityID: id, PkgName: 'pkg', Severity: 'CRITICAL' });

test('returns only critical vulnerabilities, across all results', async () => {
  const found = await parse(
    JSON.stringify({
      Metadata: { Vulnerabilities: [critical('WRONG-PATH')] },
      Results: [
        { Target: 'a', Vulnerabilities: [critical('CVE-1'), { ...critical('CVE-2'), Severity: 'HIGH' }] },
        { Target: 'b' },
        { Target: 'c', Vulnerabilities: null },
        { Target: 'd', Vulnerabilities: [{ ...critical('CVE-3'), Nested: { Severity: 'LOW' } }] },
      ],
    }),
  );
  assert.deepEqual(found.map((v) => v.vulnerabilityId), ['CVE-1', 'CVE-3']);
});

test('maps fields, using null for missing ones and removing NUL characters', async () => {
  const [found] = await parse(
    JSON.stringify({
      Results: [{ Vulnerabilities: [{ ...critical('CVE-1'), PkgName: 'a\0b', FixedVersion: '2.0.0' }] }],
    }),
  );
  assert.deepEqual(found, {
    vulnerabilityId: 'CVE-1',
    pkgName: 'ab',
    installedVersion: null,
    fixedVersion: '2.0.0',
    title: null,
    primaryUrl: null,
  });
});

test('handles a report without results', async () => {
  assert.deepEqual(await parse('{"SchemaVersion":2}'), []);
});

test('rejects malformed, truncated and empty reports', async () => {
  const truncated = JSON.stringify({ Results: [{ Vulnerabilities: [critical('CVE-1')] }] }).slice(0, -3);
  for (const content of ['{"Results": oops}', truncated, '']) {
    await assert.rejects(
      parse(content),
      (error) => error instanceof ScanError && error.code === 'REPORT_INVALID',
      `accepted: ${content}`,
    );
  }
});
