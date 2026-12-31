import type { Pool } from 'pg';

const SCHEMA_LOCK_ID = 727_001;

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS scans (
    id            uuid PRIMARY KEY,
    repo_url      text NOT NULL,
    status        text NOT NULL DEFAULT 'Queued'
                  CHECK (status IN ('Queued', 'Scanning', 'Finished', 'Failed')),
    attempts      integer NOT NULL DEFAULT 0,
    error_code    text,
    error_message text,
    created_at    timestamptz NOT NULL DEFAULT now(),
    finished_at   timestamptz
  );

  CREATE INDEX IF NOT EXISTS scans_active_idx
    ON scans (status, created_at) WHERE status IN ('Queued', 'Scanning');

  CREATE TABLE IF NOT EXISTS vulnerabilities (
    id                bigserial PRIMARY KEY,
    scan_id           uuid NOT NULL REFERENCES scans (id) ON DELETE CASCADE,
    vulnerability_id  text NOT NULL,
    pkg_name          text NOT NULL,
    installed_version text,
    fixed_version     text,
    title             text,
    primary_url       text
  );

  CREATE INDEX IF NOT EXISTS vulnerabilities_scan_idx ON vulnerabilities (scan_id, id);
`;

export async function applySchema(pool: Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // CREATE IF NOT EXISTS can still collide when the API and worker start together.
    await client.query('SELECT pg_advisory_xact_lock($1)', [SCHEMA_LOCK_ID]);
    await client.query(SCHEMA);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
