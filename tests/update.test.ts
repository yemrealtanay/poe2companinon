import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ASSETS,
  cleanupPortable,
  compareVersions,
  downloadVerified,
  fetchLatestRelease,
  isNewer,
  parseRelease,
  parseVersion,
  portablePaths,
  swapPortable,
} from '../src/core/update';

describe('versions', () => {
  it('parses and orders semver, pre-releases before their release', () => {
    expect(parseVersion('v0.2.0')).toEqual({ major: 0, minor: 2, patch: 0, pre: '' });
    expect(parseVersion('0.2.0-beta.1')).toMatchObject({ pre: 'beta.1' });
    expect(parseVersion('latest')).toBeUndefined();
    const sorted = ['0.10.0', '0.2.0', '0.2.0-beta.2', '0.2.0-beta.10', '0.2.1', '1.0.0', '0.2.0-alpha'].sort(compareVersions);
    expect(sorted).toEqual(['0.2.0-alpha', '0.2.0-beta.2', '0.2.0-beta.10', '0.2.0', '0.2.1', '0.10.0', '1.0.0']);
    expect(isNewer('v0.2.1', '0.2.0')).toBe(true);
    expect(isNewer('0.2.0', '0.2.0')).toBe(false);
    expect(isNewer('0.1.9', '0.2.0')).toBe(false);
  });
});

describe('latest release', () => {
  const raw = {
    tag_name: 'v0.2.1',
    html_url: 'https://github.com/yemrealtanay/poe2companinon/releases/tag/v0.2.1',
    published_at: '2026-12-21T10:00:00Z',
    body: 'Düzeltmeler\r\n- a\r\n- b',
    draft: false,
    assets: [
      { name: ASSETS.setup, browser_download_url: 'https://github.com/yemrealtanay/poe2companinon/releases/download/v0.2.1/PoE2-Companion-Setup.exe' },
      { name: ASSETS.portable, browser_download_url: 'https://github.com/yemrealtanay/poe2companinon/releases/download/v0.2.1/PoE2-Companion-Portable.exe' },
      { name: 'latest.yml', browser_download_url: 'https://github.com/x/latest.yml' },
      { name: ASSETS.extension, browser_download_url: 'https://evil.example/poe2-companion.mcpb' },
    ],
  };

  it('reads version, notes and only github.com asset links', () => {
    const r = parseRelease(raw)!;
    expect(r).toMatchObject({ version: '0.2.1', tag: 'v0.2.1', notes: 'Düzeltmeler\n- a\n- b' });
    expect(Object.keys(r.assets).sort()).toEqual(['portable', 'setup']);
    expect(parseRelease({ ...raw, tag_name: 'nightly' })).toBeUndefined();
    expect(parseRelease({ ...raw, draft: true })).toBeUndefined();
  });

  it('asks the GitHub API once with the app User-Agent and treats 404 as no release', async () => {
    const seen: { url: string; ua: string }[] = [];
    const ok = await fetchLatestRelease(async (url, init) => {
      seen.push({ url, ua: init.headers['User-Agent']! });
      return { status: 200, json: async () => raw };
    }, 'PoE2Companion/0.2.0');
    expect(ok?.version).toBe('0.2.1');
    expect(seen).toEqual([{ url: 'https://api.github.com/repos/yemrealtanay/poe2companinon/releases/latest', ua: 'PoE2Companion/0.2.0' }]);
    expect(await fetchLatestRelease(async () => ({ status: 404, json: async () => ({}) }), 'x')).toBeUndefined();
    await expect(fetchLatestRelease(async () => ({ status: 403, json: async () => ({}) }), 'x')).rejects.toThrow('GitHub 403');
  });
});

describe('asset digests', () => {
  it('keeps GitHub sha256 digests and sizes of known assets', () => {
    const r = parseRelease({
      tag_name: 'v0.2.1',
      assets: [
        { name: ASSETS.portable, size: 10, digest: 'sha256:' + 'AB'.repeat(32), browser_download_url: 'https://github.com/a/b/releases/download/v0.2.1/PoE2-Companion-Portable.exe' },
        { name: ASSETS.setup, digest: 'md5:xyz', browser_download_url: 'https://github.com/a/b/releases/download/v0.2.1/PoE2-Companion-Setup.exe' },
      ],
    })!;
    expect(r.digests).toEqual({ portable: 'ab'.repeat(32) });
    expect(r.sizes).toEqual({ portable: 10 });
  });
});

describe('portable self-update', () => {
  const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
  const stream = (chunks: Buffer[]) =>
    new ReadableStream<Uint8Array>({
      start(c) {
        for (const x of chunks) c.enqueue(new Uint8Array(x));
        c.close();
      },
    });
  const fake = (chunks: Buffer[], status = 200) => async () => ({
    status,
    headers: { get: (n: string) => (n === 'content-length' ? String(Buffer.concat(chunks).length) : null) },
    body: stream(chunks),
  });

  it('downloads, verifies the digest, reports progress and swaps the exe', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'upd-'));
    const exe = join(dir, 'PoE2-Companion-Portable.exe');
    await writeFile(exe, 'old');
    const chunks = [Buffer.from('new-'), Buffer.from('version')];
    const pct: number[] = [];
    const p = portablePaths(exe);
    await downloadVerified(fake(chunks), { url: 'https://github.com/x', sha256: sha(Buffer.concat(chunks)), dest: p.update, userAgent: 'ua', onProgress: (n) => pct.push(n) });
    expect(await readFile(p.update, 'utf8')).toBe('new-version');
    expect(pct.at(-1)).toBe(100);
    await swapPortable(exe);
    expect(await readFile(exe, 'utf8')).toBe('new-version');
    expect(await readFile(p.old, 'utf8')).toBe('old');
    await cleanupPortable(exe);
    expect(existsSync(p.old)).toBe(false);
  });

  it('leaves nothing behind when the digest or the response is wrong', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'upd-'));
    const dest = join(dir, 'x.exe.update');
    await expect(downloadVerified(fake([Buffer.from('evil')]), { url: 'u', sha256: 'a'.repeat(64), dest, userAgent: 'ua' })).rejects.toThrow('özeti tutmuyor');
    await expect(downloadVerified(fake([], 404), { url: 'u', sha256: 'a'.repeat(64), dest, userAgent: 'ua' })).rejects.toThrow('404');
    await expect(downloadVerified(fake([]), { url: 'u', sha256: '', dest, userAgent: 'ua' })).rejects.toThrow('sha256');
    expect(await readdir(dir)).toEqual([]);
  });

  it('rolls back when the new exe is missing', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'upd-'));
    const exe = join(dir, 'app.exe');
    await writeFile(exe, 'old');
    await expect(swapPortable(exe)).rejects.toThrow();
    expect(await readFile(exe, 'utf8')).toBe('old');
  });
});
