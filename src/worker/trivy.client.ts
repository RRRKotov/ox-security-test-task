import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config';
import { runCommand } from './run-command';

@Injectable()
export class TrivyClient {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  async scan(
    repoDir: string,
    workspace: string,
    reportPath: string,
    signal: AbortSignal,
  ): Promise<void> {
    const { trivyServerUrl, trivyTimeoutMs } = this.config;
    await runCommand(
      'trivy',
      [
        'fs',
        '--scanners', 'vuln',
        '--format', 'json',
        '--output', reportPath,
        '--timeout', `${trivyTimeoutMs / 1000}s`,
        '--no-progress',
        ...(trivyServerUrl ? ['--server', trivyServerUrl] : []),
        '--', repoDir,
      ],
      {
        // Trivy reads trivy.yaml and .trivyignore from its cwd, so it must not be the repository.
        cwd: workspace,
        timeoutMs: trivyTimeoutMs,
        signal,
        failure: { code: 'TRIVY_FAILED', message: 'Trivy could not scan the repository' },
      },
    );
  }
}
