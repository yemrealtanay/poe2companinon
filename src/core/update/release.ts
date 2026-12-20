/**
 * New-version check against the project's GitHub releases.
 *
 * Only `GET https://api.github.com/repos/<repo>/releases/latest` with the
 * app's User-Agent: no account, no personal data. Installed builds download
 * and install through electron-updater (main process); the portable build
 * downloads its new exe (checked against GitHub's sha256 digest) and swaps it
 * in on restart (`download.ts`).
 */

export const REPO = 'yemrealtanay/poe2companinon';
export const RELEASES_URL = `https://github.com/${REPO}/releases`;
export const DOWNLOAD_PAGE = 'https://yemrealtanay.github.io/poe2companinon/';

/** Asset names are fixed so that `releases/latest/download/<name>` always works. */
export const ASSETS = {
  setup: 'PoE2-Companion-Setup.exe',
  portable: 'PoE2-Companion-Portable.exe',
  extension: 'poe2-companion.mcpb',
} as const;

export interface ParsedVersion {
  major: number;
  minor: number;
  patch: number;
  /** e.g. `beta.1`; empty for a normal release. */
  pre: string;
}

export function parseVersion(v: string): ParsedVersion | undefined {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/.exec(v.trim());
  if (!m) return undefined;
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), pre: m[4] ?? '' };
}

/** Semver order: negative when a < b. A pre-release sorts before its release. */
export function compareVersions(a: string, b: string): number {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) return 0;
  for (const k of ['major', 'minor', 'patch'] as const) if (x[k] !== y[k]) return x[k] - y[k];
  if (x.pre === y.pre) return 0;
  if (!x.pre) return 1;
  if (!y.pre) return -1;
  const xa = x.pre.split('.');
  const ya = y.pre.split('.');
  for (let i = 0; i < Math.max(xa.length, ya.length); i++) {
    const p = xa[i];
    const q = ya[i];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    const pn = /^\d+$/.test(p) ? Number(p) : NaN;
    const qn = /^\d+$/.test(q) ? Number(q) : NaN;
    if (!Number.isNaN(pn) && !Number.isNaN(qn)) {
      if (pn !== qn) return pn - qn;
    } else if (p !== q) return p < q ? -1 : 1;
  }
  return 0;
}

export const isNewer = (latest: string, current: string): boolean => compareVersions(latest, current) > 0;

export interface ReleaseInfo {
  version: string;
  tag: string;
  url: string;
  publishedAt?: string;
  /** Release notes (markdown), shortened. */
  notes: string;
  assets: Partial<Record<keyof typeof ASSETS, string>>;
  /** GitHub's sha256 of each asset (lowercase hex), when the API gives it. */
  digests: Partial<Record<keyof typeof ASSETS, string>>;
  sizes: Partial<Record<keyof typeof ASSETS, number>>;
}

/** Read the GitHub "latest release" response; undefined when it is not usable. */
export function parseRelease(raw: unknown): ReleaseInfo | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const tag = typeof r['tag_name'] === 'string' ? r['tag_name'] : '';
  const v = parseVersion(tag);
  if (!v || r['draft'] === true) return undefined;
  const version = tag.replace(/^v/, '');
  const info: ReleaseInfo = {
    version,
    tag,
    url: typeof r['html_url'] === 'string' && r['html_url'].startsWith('https://github.com/') ? r['html_url'] : `${RELEASES_URL}/tag/${tag}`,
    notes: typeof r['body'] === 'string' ? shorten(r['body'], 1200) : '',
    assets: {},
    digests: {},
    sizes: {},
  };
  if (typeof r['published_at'] === 'string') info.publishedAt = r['published_at'];
  if (Array.isArray(r['assets'])) {
    for (const a of r['assets'] as Record<string, unknown>[]) {
      const url = a['browser_download_url'];
      if (typeof url !== 'string' || !url.startsWith('https://github.com/')) continue;
      for (const [key, name] of Object.entries(ASSETS) as [keyof typeof ASSETS, string][]) {
        if (a['name'] !== name) continue;
        info.assets[key] = url;
        const d = typeof a['digest'] === 'string' ? /^sha256:([0-9a-f]{64})$/i.exec(a['digest']) : null;
        if (d) info.digests[key] = d[1]!.toLowerCase();
        if (typeof a['size'] === 'number') info.sizes[key] = a['size'];
      }
    }
  }
  return info;
}

function shorten(text: string, max: number): string {
  const t = text.replace(/\r\n/g, '\n').trim();
  return t.length > max ? `${t.slice(0, max).replace(/\s+\S*$/, '')} …` : t;
}

type FetchFn = (url: string, init: { headers: Record<string, string> }) => Promise<{ status: number; json(): Promise<unknown> }>;

/** One request to the GitHub API. Returns undefined when there is no release yet (404). */
export async function fetchLatestRelease(fetchFn: FetchFn, userAgent: string, repo = REPO): Promise<ReleaseInfo | undefined> {
  const res = await fetchFn(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers: { 'User-Agent': userAgent, Accept: 'application/vnd.github+json' },
  });
  if (res.status === 404) return undefined;
  if (res.status !== 200) throw new Error(`GitHub ${res.status}`);
  return parseRelease(await res.json());
}
