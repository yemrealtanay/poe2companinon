import type { HttpClient } from './http';

/**
 * Official trade site (PoE2) public data endpoints.
 *   GET https://www.pathofexile.com/api/trade2/data/leagues
 *   GET https://www.pathofexile.com/api/trade2/data/stats
 * Responses carry X-Rate-Limit-* headers, honoured by HttpClient.
 * Search/fetch are wrapped by Trade2SearchClient below (Faz 1).
 */

export const TRADE2_BASE = 'https://www.pathofexile.com/api/trade2';

export interface Trade2League {
  id: string;
  realm?: string;
  text: string;
}

export interface Trade2StatEntry {
  id: string;
  text: string;
  type: string;
  option?: { options: { id: number | string; text: string }[] };
}

export interface Trade2StatGroup {
  id: string;
  label: string;
  entries: Trade2StatEntry[];
}

interface ResultEnvelope<T> {
  result: T[];
}

export class Trade2Client {
  constructor(
    private readonly http: HttpClient,
    private readonly base = TRADE2_BASE,
  ) {}

  async leagues(): Promise<Trade2League[]> {
    const r = await this.http.getJson<ResultEnvelope<Trade2League>>(`${this.base}/data/leagues`, {
      ttlMs: 60 * 60_000,
      limiterKey: 'pathofexile.com/trade2/data',
    });
    return Array.isArray(r.result) ? r.result.filter((l) => !l.realm || l.realm === 'poe2') : [];
  }

  async stats(): Promise<Trade2StatGroup[]> {
    const r = await this.http.getJson<ResultEnvelope<Trade2StatGroup>>(`${this.base}/data/stats`, {
      ttlMs: 24 * 60 * 60_000,
      limiterKey: 'pathofexile.com/trade2/data',
    });
    return Array.isArray(r.result) ? r.result : [];
  }
}

/**
 * Index stat entries by their text with numbers replaced by `#`, so a parsed
 * item mod (`+81 to maximum Life`) can be matched to a trade stat id.
 */
export function buildStatIndex(groups: Trade2StatGroup[]): Map<string, Trade2StatEntry[]> {
  const index = new Map<string, Trade2StatEntry[]>();
  for (const g of groups) {
    for (const e of g.entries ?? []) {
      const key = normalizeStatText(e.text);
      const list = index.get(key);
      if (list) list.push(e);
      else index.set(key, [e]);
    }
  }
  return index;
}

export function normalizeStatText(text: string): string {
  return text
    .replace(/[+-]?\d+(?:\.\d+)?/g, '#')
    .replace(/[+-]#/g, '#')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/* ------------------------------------------------------------------ */
/* Search + fetch (Faz 1). Used only when the user presses the item key. */

export interface Trade2StatFilter {
  id: string;
  value?: { min?: number; max?: number };
  disabled?: boolean;
}

export interface Trade2Query {
  query: {
    status: { option: string };
    name?: string;
    type?: string;
    stats?: { type: 'and' | 'count'; filters: Trade2StatFilter[]; value?: { min?: number } }[];
    filters?: Record<string, { filters: Record<string, unknown>; disabled?: boolean }>;
  };
  sort: { price: 'asc' | 'desc' };
}

export interface Trade2SearchResult {
  id: string;
  result: string[];
  total: number;
  complexity?: number;
}

export interface Trade2Listing {
  id: string;
  listing: {
    indexed?: string;
    price?: { type?: string; amount: number; currency: string };
    account?: { name?: string };
  };
  item?: Record<string, unknown>;
}

export class Trade2SearchClient {
  constructor(
    private readonly http: HttpClient,
    private readonly base = TRADE2_BASE,
  ) {}

  search(league: string, query: Trade2Query): Promise<Trade2SearchResult> {
    return this.http.postJson<Trade2SearchResult>(`${this.base}/search/poe2/${encodeURIComponent(league)}`, query, {
      ttlMs: 2 * 60_000,
      staleOnError: false,
      limiterKey: 'pathofexile.com/trade2/search',
    });
  }

  /** Fetch up to 10 listings of a search result. */
  async fetch(searchId: string, hashes: string[]): Promise<Trade2Listing[]> {
    const ids = hashes.slice(0, 10);
    if (ids.length === 0) return [];
    const r = await this.http.getJson<{ result: (Trade2Listing | null)[] }>(
      `${this.base}/fetch/${ids.join(',')}?query=${encodeURIComponent(searchId)}`,
      { ttlMs: 2 * 60_000, staleOnError:false, limiterKey: 'pathofexile.com/trade2/fetch' },
    );
    return (r.result ?? []).filter((x): x is Trade2Listing => x !== null);
  }

  /** Link that opens the same search on the trade site. */
  static searchUrl(league: string, searchId: string): string {
    return `https://www.pathofexile.com/trade2/search/poe2/${encodeURIComponent(league)}/${encodeURIComponent(searchId)}`;
  }
}
