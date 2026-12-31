import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { test } from 'node:test';
import { runCommand } from './run-command';
import { ScanError, toScanFailure } from './scan-error';

const run = (script: string, timeoutMs = 10_000, signal = new AbortController().signal) =>
  runCommand('sh', ['-c', script], {
    cwd: tmpdir(),
    timeoutMs,
    signal,
    failure: { code: 'TRIVY_FAILED', message: 'failed' },
  });

const hasCode = (code: string) => (error: unknown) =>
  error instanceof ScanError && error.code === code;

test('resolves on exit code 0', () => run('exit 0'));

test('reports a non-zero exit code', () => assert.rejects(run('exit 3'), hasCode('TRIVY_FAILED')));

test('reports a missing binary', () =>
  assert.rejects(
    runCommand('no-such-binary', [], {
      cwd: tmpdir(),
      timeoutMs: 1000,
      signal: new AbortController().signal,
      failure: { code: 'TRIVY_FAILED', message: 'failed' },
    }),
    hasCode('TRIVY_FAILED'),
  ));

test('recognises a full disk from stderr', () =>
  assert.rejects(
    run('echo "write report.json: no space left on device" >&2; exit 1'),
    hasCode('DISK_FULL'),
  ));

test('kills the process group on timeout', () =>
  assert.rejects(run('sleep 30 & wait', 200), hasCode('TIMEOUT')));

test('marks only matching failures as permanent', async () => {
  const clone = (stderr: string) =>
    runCommand('sh', ['-c', `echo "${stderr}" >&2; exit 128`], {
      cwd: tmpdir(),
      timeoutMs: 10_000,
      signal: new AbortController().signal,
      failure: { code: 'CLONE_FAILED', message: 'failed', permanent: /not found/ },
    });
  const retryable = (expected: boolean) => (error: unknown) =>
    error instanceof ScanError && error.retryable === expected;
  await assert.rejects(clone('repository not found'), retryable(false));
  await assert.rejects(clone('connection reset'), retryable(true));
});

test('stops when aborted', async () => {
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 100);
  await assert.rejects(run('sleep 30', 10_000, controller.signal), { name: 'AbortError' });
});

test('does not expose DATABASE_URL to child processes', async () => {
  process.env.DATABASE_URL = 'postgres://secret';
  await run('test -z "$DATABASE_URL"');
});

test('maps ENOSPC and hides unexpected error details', () => {
  assert.equal(toScanFailure(Object.assign(new Error('x'), { code: 'ENOSPC' })).code, 'DISK_FULL');
  const failure = toScanFailure(new Error('password is hunter2'));
  assert.equal(failure.code, 'INTERNAL_ERROR');
  assert.doesNotMatch(failure.message, /hunter2/);
});
