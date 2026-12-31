import { spawn } from 'node:child_process';
import { diskFullError, ScanError } from './scan-error';

const STDERR_TAIL_CHARS = 4096;

// Child processes handle untrusted repositories, so they must not see DATABASE_URL.
const FORWARDED_ENV = [
  'PATH',
  'HOME',
  'TMPDIR',
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'NO_PROXY',
  'SSL_CERT_FILE',
  'GOMEMLIMIT',
  'TRIVY_CACHE_DIR',
  'DOCKER_CONFIG',
];

export interface CommandOptions {
  cwd: string;
  timeoutMs: number;
  signal: AbortSignal;
  env?: Record<string, string>;
  failure: {
    code: 'CLONE_FAILED' | 'TRIVY_FAILED';
    message: string;
    /** Matches stderr of failures that a retry cannot fix. */
    permanent?: RegExp;
  };
}

export async function runCommand(
  command: string,
  args: readonly string[],
  options: CommandOptions,
): Promise<void> {
  const { cwd, timeoutMs, signal, env, failure } = options;
  signal.throwIfAborted();

  const forwarded = Object.fromEntries(
    FORWARDED_ENV.flatMap((name) => {
      const value = process.env[name];
      return value === undefined ? [] : [[name, value]];
    }),
  );
  const child = spawn(command, args, {
    cwd,
    env: { ...forwarded, ...env },
    stdio: ['ignore', 'ignore', 'pipe'],
    detached: true,
  });

  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
    stderr = (stderr + chunk).slice(-STDERR_TAIL_CHARS);
  });

  // The negative PID kills the whole group, including helpers such as git-remote-https.
  const kill = (): void => {
    if (child.pid === undefined) return;
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      child.kill('SIGKILL');
    }
  };
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    kill();
  }, timeoutMs);
  signal.addEventListener('abort', kill, { once: true });

  try {
    const outcome = await new Promise<string | null>((resolve, reject) => {
      child.once('error', reject);
      child.once('close', (code, exitSignal) => {
        resolve(code === 0 ? null : (exitSignal ?? `exit code ${code}`));
      });
    }).catch((cause: unknown) => {
      throw new ScanError(failure.code, `Could not start ${command}`, { cause });
    });

    signal.throwIfAborted();
    if (timedOut) {
      throw new ScanError('TIMEOUT', `${command} did not finish within ${timeoutMs / 1000}s`, {
        retryable: false,
      });
    }
    if (outcome === null) return;

    const cause = new Error(`${command} ended with ${outcome}: ${stderr.trim()}`);
    if (/no space left on device/i.test(stderr)) throw diskFullError(cause);
    throw new ScanError(failure.code, failure.message, {
      cause,
      retryable: !failure.permanent?.test(stderr),
    });
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', kill);
  }
}
