import { Injectable } from '@nestjs/common';
import { Pool } from 'pg';
import type {
  Scan,
  ScanErrorCode,
  ScanFailure,
  ScanJob,
  ScanStatus,
  Vulnerability,
  VulnerabilityPage,
} from './scan.types';

interface ScanRow {
  id: string;
  repo_url: string;
  status: ScanStatus;
  error_code: ScanErrorCode | null;
  error_message: string | null;
}

interface AttemptRow {
  id: string;
  repo_url: string;
  attempts: number;
}

interface VulnerabilityRow extends Vulnerability {
  id: string;
}

@Injectable()
export class ScanRepository {
  constructor(private readonly pool: Pool) {}

  async create(id: string, repoUrl: string): Promise<void> {
    await this.pool.query('INSERT INTO scans (id, repo_url) VALUES ($1, $2)', [id, repoUrl]);
  }

  async findById(id: string): Promise<Scan | null> {
    const { rows } = await this.pool.query<ScanRow>(
      'SELECT id, repo_url, status, error_code, error_message FROM scans WHERE id = $1',
      [id],
    );
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      repoUrl: row.repo_url,
      status: row.status,
      error: row.error_code ? { code: row.error_code, message: row.error_message ?? '' } : null,
    };
  }

  /** Returns null when the scan is already finished or does not exist. */
  async beginAttempt(id: string): Promise<ScanJob | null> {
    const { rows } = await this.pool.query<AttemptRow>(
      `UPDATE scans
          SET status = 'Scanning', attempts = attempts + 1,
              error_code = NULL, error_message = NULL, finished_at = NULL
        WHERE id = $1 AND status <> 'Finished'
        RETURNING id, repo_url, attempts`,
      [id],
    );
    const row = rows[0];
    if (!row) return null;
    await this.deleteVulnerabilities(row.id);
    return { id: row.id, repoUrl: row.repo_url, attempt: row.attempts };
  }

  /** Returns false when a newer attempt has taken over. */
  async markFinished(job: ScanJob): Promise<boolean> {
    return this.updateOwned(job, `status = 'Finished', finished_at = now()`);
  }

  async markFailed(job: ScanJob, failure: ScanFailure): Promise<void> {
    const updated = await this.updateOwned(
      job,
      `status = 'Failed', finished_at = now(), error_code = $3, error_message = $4`,
      [failure.code, failure.message],
    );
    if (updated) await this.deleteVulnerabilities(job.id);
  }

  async markQueued(job: ScanJob): Promise<void> {
    await this.updateOwned(job, `status = 'Queued'`);
  }

  async listUnsettled(
    olderThanMs: number,
    afterId: string,
    limit: number,
  ): Promise<{ id: string; repoUrl: string }[]> {
    const { rows } = await this.pool.query<{ id: string; repoUrl: string }>(
      `SELECT id, repo_url AS "repoUrl"
         FROM scans
        WHERE status IN ('Queued', 'Scanning')
          AND created_at < now() - $1 * interval '1 millisecond'
          AND id > $2
        ORDER BY id
        LIMIT $3`,
      [olderThanMs, afterId, limit],
    );
    return rows;
  }

  async failUnsettled(id: string, failure: ScanFailure): Promise<void> {
    const { rowCount } = await this.pool.query(
      `UPDATE scans
          SET status = 'Failed', finished_at = now(), error_code = $2, error_message = $3
        WHERE id = $1 AND status IN ('Queued', 'Scanning')`,
      [id, failure.code, failure.message],
    );
    if (rowCount) await this.deleteVulnerabilities(id);
  }

  async listActive(): Promise<Pick<ScanJob, 'id' | 'attempt'>[]> {
    const { rows } = await this.pool.query<{ id: string; attempt: number }>(
      `SELECT id, attempts AS attempt FROM scans WHERE status = 'Scanning'`,
    );
    return rows;
  }

  async addVulnerabilities(job: ScanJob, batch: readonly Vulnerability[]): Promise<void> {
    await this.pool.query(
      `INSERT INTO vulnerabilities
         (scan_id, vulnerability_id, pkg_name, installed_version, fixed_version, title, primary_url)
       SELECT $1::uuid, v.*
         FROM unnest($3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::text[]) AS v
        WHERE EXISTS (
          SELECT 1 FROM scans WHERE id = $1::uuid AND attempts = $2 AND status = 'Scanning'
        )`,
      [
        job.id,
        job.attempt,
        batch.map((v) => v.vulnerabilityId),
        batch.map((v) => v.pkgName),
        batch.map((v) => v.installedVersion),
        batch.map((v) => v.fixedVersion),
        batch.map((v) => v.title),
        batch.map((v) => v.primaryUrl),
      ],
    );
  }

  async countVulnerabilities(scanId: string): Promise<number> {
    const { rows } = await this.pool.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM vulnerabilities WHERE scan_id = $1',
      [scanId],
    );
    return rows[0]?.count ?? 0;
  }

  async listVulnerabilities(
    scanId: string,
    limit: number,
    cursor: string,
  ): Promise<VulnerabilityPage> {
    const { rows } = await this.pool.query<VulnerabilityRow>(
      `SELECT id,
              vulnerability_id  AS "vulnerabilityId",
              pkg_name          AS "pkgName",
              installed_version AS "installedVersion",
              fixed_version     AS "fixedVersion",
              title,
              primary_url       AS "primaryUrl"
         FROM vulnerabilities
        WHERE scan_id = $1 AND id > $2
        ORDER BY id
        LIMIT $3`,
      [scanId, cursor, limit + 1],
    );
    const page = rows.slice(0, limit);
    return {
      items: page.map(({ id: _id, ...vulnerability }) => vulnerability),
      nextCursor: rows.length > limit ? (page.at(-1)?.id ?? null) : null,
    };
  }

  private async deleteVulnerabilities(scanId: string): Promise<void> {
    await this.pool.query('DELETE FROM vulnerabilities WHERE scan_id = $1', [scanId]);
  }

  private async updateOwned(
    job: ScanJob,
    assignments: string,
    values: readonly string[] = [],
  ): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      `UPDATE scans SET ${assignments} WHERE id = $1 AND attempts = $2 AND status = 'Scanning'`,
      [job.id, job.attempt, ...values],
    );
    return rowCount === 1;
  }
}
