import { describe, expect, it } from 'vitest';
import { ASSETS, compareVersions, fetchLatestRelease, isNewer, parseRelease, parseVersion } from '../src/core/update';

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
