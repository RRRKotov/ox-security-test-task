import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config';
import { runCommand } from './run-command';

@Injectable()
export class GitClient {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  async clone(repoUrl: string, workspace: string, target: string, signal: AbortSignal): Promise<void> {
    await runCommand(
      'git',
      [
        '-c', 'protocol.allow=never',
        '-c', 'protocol.https.allow=always',
        // Checks links out as plain files so a repository cannot point the scanner at host paths.
        '-c', 'core.symlinks=false',
        'clone', '--quiet', '--depth=1', '--single-branch', '--no-tags',
        '--', repoUrl, target,
      ],
      {
        cwd: workspace,
        timeoutMs: this.config.cloneTimeoutMs,
        signal,
        env: {
          GIT_TERMINAL_PROMPT: '0',
          GIT_LFS_SKIP_SMUDGE: '1',
          GIT_CONFIG_NOSYSTEM: '1',
          LC_ALL: 'C',
        },
        failure: {
          code: 'CLONE_FAILED',
          message: 'Could not clone the repository. Check that it exists and is public.',
          // GitHub asks for credentials when a repository is private or does not exist.
          permanent: /could not read Username|Authentication failed|Repository not found/i,
        },
      },
    );
  }
}
