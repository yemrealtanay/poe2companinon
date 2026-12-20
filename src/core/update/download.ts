import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { rename, rm } from 'node:fs/promises';

/**
 * Portable self-update.
 *
 * Windows lets a running exe be renamed but not overwritten, so the new exe is
 * downloaded next to the current one (`<exe>.update`), checked against the
 * sha256 GitHub publishes for the release asset, and on restart the current
 * exe becomes `<exe>.old` and the new one takes its name. The next start
 * deletes `<exe>.old`. Settings and profiles live in %APPDATA% and stay.
 */
export function portablePaths(exe: string): { exe: string; update: string; old: string } {
  return { exe, update: `${exe}.update`, old: `${exe}.old` };
}

type StreamFetch = (
  url: string,
  init: { headers: Record<string, string>; redirect: 'follow' },
) => Promise<{ status: number; headers: { get(name: string): string | null }; body: ReadableStream<Uint8Array> | null }>;

export interface DownloadOptions {
  url: string;
  sha256: string;
  dest: string;
  userAgent: string;
  /** Expected size when known (from the GitHub API), for progress. */
  size?: number;
  onProgress?: (percent: number) => void;
}

/** Download to `dest` and verify the sha256; on any failure nothing is left at `dest`. */
export async function downloadVerified(fetchFn: StreamFetch, o: DownloadOptions): Promise<void> {
  if (!/^[0-9a-f]{64}$/.test(o.sha256)) throw new Error('sürümün sha256 özeti yok');
  const tmp = `${o.dest}.part`;
  try {
    const res = await fetchFn(o.url, { headers: { 'User-Agent': o.userAgent }, redirect: 'follow' });
    if (res.status !== 200 || !res.body) throw new Error(`indirme ${res.status}`);
    const total = Number(res.headers.get('content-length')) || o.size || 0;
    const hash = createHash('sha256');
    const out = createWriteStream(tmp);
    const done = new Promise<void>((resolve, reject) => {
      out.on('finish', resolve);
      out.on('error', reject);
    });
    let got = 0;
    let lastPct = -1;
    const reader = res.body.getReader();
    try {
      for (;;) {
        const { done: end, value } = await reader.read();
        if (end) break;
        hash.update(value);
        got += value.length;
        if (!out.write(value)) await new Promise<void>((r) => out.once('drain', () => r()));
        const pct = total ? Math.min(99, Math.floor((got / total) * 100)) : 0;
        if (pct !== lastPct) {
          lastPct = pct;
          o.onProgress?.(pct);
        }
      }
    } finally {
      out.end();
      await done;
    }
    if (hash.digest('hex') !== o.sha256) throw new Error('indirilen dosyanın özeti tutmuyor');
    await rename(tmp, o.dest);
    o.onProgress?.(100);
  } catch (err) {
    await rm(tmp, { force: true });
    throw err;
  }
}

/** Put the downloaded exe in place of the running one. Rolls back if the second step fails. */
export async function swapPortable(exe: string): Promise<void> {
  const p = portablePaths(exe);
  await rm(p.old, { force: true });
  await rename(p.exe, p.old);
  try {
    await rename(p.update, p.exe);
  } catch (err) {
    await rename(p.old, p.exe);
    throw err;
  }
}

/** Remove what an earlier update left behind; errors (file still locked) are ignored. */
export async function cleanupPortable(exe: string): Promise<void> {
  const p = portablePaths(exe);
  await rm(p.old, { force: true }).catch(() => undefined);
  await rm(`${p.update}.part`, { force: true }).catch(() => undefined);
}
