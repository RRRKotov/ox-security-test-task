import { readCriticalVulnerabilities } from '../worker/report-parser';

async function main(): Promise<void> {
  const reportPath = process.argv[2];
  if (!reportPath) throw new Error('Usage: node dist/tools/parse-report.js <report.json>');

  const startedAt = performance.now();
  let criticalCount = 0;
  for await (const _vulnerability of readCriticalVulnerabilities(reportPath)) criticalCount += 1;

  console.log({
    criticalCount,
    seconds: Number(((performance.now() - startedAt) / 1000).toFixed(1)),
    peakRssMb: Math.round(process.resourceUsage().maxRSS / 1024),
  });
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
