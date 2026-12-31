# Code Guardian

Scans public GitHub repositories with [Trivy](https://trivy.dev) and stores the `CRITICAL` vulnerabilities. Reports are streamed, so the service's own memory use stays flat however large the report is.

![Critical vulnerabilities found in NodeGoat](docs/images/scan-results.png)

## Run with Docker

```sh
docker compose up --build
```

Open <http://localhost:3000>, or <http://localhost:3000/admin/queues> for the queue dashboard. The first start downloads the Trivy vulnerability database, and the worker waits for it.

## Run locally

Requires Node.js 22.12+, `git` and `trivy` on your `PATH`.

```sh
docker compose up -d db redis
npm install
npm run build
node --max-old-space-size=150 dist/index.js
```

This starts the API and forks a worker process, which inherits the heap limit.

## API

```sh
curl -X POST http://localhost:3000/api/scan \
  -H 'Content-Type: application/json' \
  -d '{"repoUrl":"https://github.com/OWASP/NodeGoat"}'
# 202 {"scanId":"...","status":"Queued"}

curl http://localhost:3000/api/scan/<scanId>
```

`status` is `Queued`, `Scanning`, `Finished` or `Failed`. A finished scan includes `criticalCount`, `criticalVulnerabilities` and `nextCursor`. Results are paginated: pass `?cursor=<nextCursor>&limit=<1-1000>` (default 500) for the next page.

A failed scan includes `error.code`: `CLONE_FAILED`, `TRIVY_FAILED`, `REPORT_INVALID`, `TIMEOUT`, `DISK_FULL`, `WORKER_CRASHED` or `INTERNAL_ERROR`.

## Architecture

```mermaid
flowchart LR
  client["Browser / API client"]
  github["GitHub"]

  subgraph compose["Docker Compose"]
    app["app<br/>REST API, React page, dashboard"]
    redis[("redis<br/>BullMQ queue")]
    worker["worker<br/>clone, scan, stream, clean up"]
    trivy["trivy<br/>vulnerability database"]
    db[("db<br/>scans and results")]
    disk[/"work volume<br/>repo and report.json"/]
  end

  client -->|"POST and GET /api/scan"| app
  app -->|"1. save scan, read status"| db
  app -->|"2. enqueue"| redis
  redis -->|"3. job, retried with backoff"| worker
  github -->|"4. shallow clone"| worker
  worker <-->|"5. look up vulnerabilities"| trivy
  worker <-->|"6. write report, stream it back"| disk
  worker -->|"7. CRITICAL findings in batches"| db
```

| Container | Role | Memory limit |
|---|---|---|
| `app` | REST API, React page and queue dashboard | 200MB |
| `worker` | Clones, runs Trivy, streams the report | 200MB |
| `trivy` | Trivy server holding the vulnerability database | none |
| `redis` | BullMQ job queue | none |
| `db` | Postgres: scan status and results | none |

- **Streaming:** the parser assembles one vulnerability at a time. Streaming whole `Results[]` items would not be enough, because one item can hold nearly the entire report. Findings are inserted in batches of 100, and reading pauses during each insert.
- **Trivy's own memory:** Trivy builds its report in memory before writing it, so a repository that really produces a 500MB report may need a higher worker limit. `npm run test:oom` covers the parser only.
- **Retries:** BullMQ retries failed scans with exponential backoff (10s, then 20s), and the status returns to `Queued` in between. Failures a retry cannot fix, such as a missing repository, a timeout or an invalid report, fail at once.
- **Crashes:** BullMQ detects a dead worker when its job lock expires after 60 seconds, then runs the scan again. After three interruptions the scan fails with `WORKER_CRASHED`.
- **Redis outages:** a scan is saved in Postgres before it is enqueued, so `POST` still works while Redis is down. The worker checks every 30 seconds for scans without a job and enqueues them.
- **Dashboard:** Bull Board is read-only and has no authentication, so do not expose it publicly.

  ![Scan jobs in the queue dashboard](docs/images/queue-dashboard.png)

- **Cleanup:** each scan has its own directory, deleted on success and failure. Directories left by a killed worker are removed periodically.
- **Severity filter:** `trivy --severity CRITICAL` would produce a smaller report, but filtering in the stream is the point of this exercise.
- **Untrusted input:** only `https://github.com/{owner}/{repo}` URLs are accepted. Commands run without a shell, and child processes do not receive the database or Redis credentials.

## Tests

```sh
npm test           # unit tests
npm run test:oom   # parses a generated 500MB report with a 100MB heap
```

## Configuration

| Variable | Default |
|---|---|
| `PORT` | `3000` |
| `DATABASE_URL` | `postgres://guardian:guardian@localhost:5433/guardian` |
| `REDIS_URL` | `redis://localhost:6380` |
| `SCAN_ATTEMPTS` | `3` |
| `RETRY_DELAY_SECONDS` | `10`, doubled after each retry |
| `EMBEDDED_WORKER` | `true`; set to `false` to run `dist/worker/main.js` separately |
| `TRIVY_SERVER_URL` | unset, so Trivy runs standalone |
| `WORK_DIR` | `code-guardian` in the system temp directory |
| `CLONE_TIMEOUT_SECONDS` | `300` |
| `TRIVY_TIMEOUT_SECONDS` | `900` |
| `MIN_FREE_DISK_MB` | `1024` |
