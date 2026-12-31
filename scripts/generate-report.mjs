import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const [output = 'tmp/report.json', sizeMb = '500'] = process.argv.slice(2);
const targetBytes = Number(sizeMb) * 1024 * 1024;
if (!(targetBytes > 0)) throw new Error('Usage: generate-report.mjs [output] [sizeMb]');

const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const DESCRIPTION = 'A "quoted" description with escapes \\ and unicode \u2713. '.repeat(30);
let criticalCount = 0;

// All vulnerabilities go into one result, which is the worst case for a naive streaming parser.
function* report() {
  yield '{"SchemaVersion":2,"ArtifactName":"generated","Results":[{"Target":"package-lock.json","Class":"lang-pkgs","Type":"npm","Vulnerabilities":[';
  let written = 0;
  for (let i = 0; written < targetBytes; i += 1) {
    const severity = SEVERITIES[i % 100 === 0 ? 3 : i % 3];
    if (severity === 'CRITICAL') criticalCount += 1;
    const item = JSON.stringify({
      VulnerabilityID: `CVE-2026-${i}`,
      PkgName: `package-${i % 5000}`,
      InstalledVersion: '1.0.0',
      FixedVersion: '1.0.1',
      Severity: severity,
      Title: `Generated vulnerability ${i}`,
      PrimaryURL: `https://avd.aquasec.com/nvd/cve-2026-${i}`,
      Description: DESCRIPTION,
      References: ['https://example.com/a', 'https://example.com/b'],
    });
    written += item.length + 1;
    yield i === 0 ? item : `,${item}`;
  }
  yield ']}]}';
}

await mkdir(dirname(output), { recursive: true });
await pipeline(Readable.from(report()), createWriteStream(output));
console.log(`Wrote ${output}: about ${sizeMb}MB, ${criticalCount} critical vulnerabilities`);
