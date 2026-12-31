import { type FormEvent, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { ScanView, Vulnerability } from '../src/scans/scan.types';

const POLL_INTERVAL_MS = 2000;

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const body = await response.json();
  if (!response.ok) throw new Error([body.message].flat().join(', '));
  return body as T;
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

function App() {
  const [repoUrl, setRepoUrl] = useState('https://github.com/OWASP/NodeGoat');
  const [scanId, setScanId] = useState<string | null>(null);
  const [scan, setScan] = useState<ScanView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!scanId) return;
    let cancelled = false;
    let timer: number | undefined;

    const poll = async () => {
      let done = false;
      try {
        const next = await request<ScanView>(`/api/scan/${scanId}`);
        if (cancelled) return;
        setScan(next);
        setError(null);
        done = next.status === 'Finished' || next.status === 'Failed';
      } catch (cause) {
        if (cancelled) return;
        setError(messageOf(cause));
      }
      if (!done) timer = window.setTimeout(poll, POLL_INTERVAL_MS);
    };

    void poll();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [scanId]);

  const start = async (event: FormEvent) => {
    event.preventDefault();
    setScan(null);
    setScanId(null);
    setError(null);
    try {
      const created = await request<{ scanId: string }>('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repoUrl }),
      });
      setScanId(created.scanId);
    } catch (cause) {
      setError(messageOf(cause));
    }
  };

  const loadMore = async () => {
    if (!scan?.nextCursor) return;
    try {
      const next = await request<ScanView>(`/api/scan/${scan.scanId}?cursor=${scan.nextCursor}`);
      setScan({
        ...next,
        criticalVulnerabilities: [
          ...(scan.criticalVulnerabilities ?? []),
          ...(next.criticalVulnerabilities ?? []),
        ],
      });
    } catch (cause) {
      setError(messageOf(cause));
    }
  };

  const running = scan?.status === 'Queued' || scan?.status === 'Scanning';

  return (
    <main>
      <h1>Code Guardian</h1>
      <form onSubmit={start}>
        <input
          aria-label="GitHub repository URL"
          value={repoUrl}
          onChange={(event) => setRepoUrl(event.target.value)}
          required
        />
        <button disabled={running}>Start</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {scan && <p role="status">Status: <strong>{scan.status}</strong></p>}
      {scan?.error && <p className="error">{scan.error.message}</p>}
      {scan?.status === 'Finished' && (
        <Results count={scan.criticalCount ?? 0} items={scan.criticalVulnerabilities ?? []} />
      )}
      {scan?.nextCursor && <button onClick={loadMore}>Load more</button>}
    </main>
  );
}

function Results({ count, items }: { count: number; items: Vulnerability[] }) {
  if (count === 0) return <p>No critical vulnerabilities found.</p>;
  return (
    <>
      <p>{count} critical vulnerabilities</p>
      <table>
        <thead>
          <tr><th>ID</th><th>Package</th><th>Installed</th><th>Fixed in</th><th>Title</th></tr>
        </thead>
        <tbody>
          {items.map((item, index) => (
            <tr key={index}>
              <td>
                {item.primaryUrl?.startsWith('https://') ? (
                  <a href={item.primaryUrl} target="_blank" rel="noreferrer">{item.vulnerabilityId}</a>
                ) : (
                  item.vulnerabilityId
                )}
              </td>
              <td>{item.pkgName}</td>
              <td>{item.installedVersion}</td>
              <td>{item.fixedVersion ?? 'No fix'}</td>
              <td>{item.title}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
