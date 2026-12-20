import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildStatIndex,
  HttpClient,
  HttpError,
  normalizeStatText,
  PoeNinjaClient,
  Trade2Client,
  type Clock,
  type FetchLike,
} from '../src/core/market';

/** Replays recorded responses from fixtures/market. No live calls. */
interface Recording {
  url: string;
  status: number;
  headers: Record<string, string>;
  body: unknown;
}
const rec = (name: string): Recording => JSON.parse(readFileSync(join(__dirname, '..', 'fixtures', 'market', name), 'utf8'));

function replay(byUrl: Record<string, Recording>) {
  const calls: string[] = [];
  const fetch: FetchLike = async (url, init) => {
    calls.push(url);
    expect(init?.headers?.['User-Agent']).toMatch(/^PoE2Companion\//);
    const r = byUrl[url];
    if (!r) throw new Error(`no recording for ${url}`);
    return {
      status: r.status,
      ok: r.status >= 200 && r.status < 300,
      headers: { get: (n: string) => r.headers[n.toLowerCase()] ?? null },
      text: async () => JSON.stringify(r.body),
    };
  };
  return { fetch, calls };
}

const clock = (): Clock => {
  let t = 0;
  return { now: () => t, sleep: async (ms) => void (t += ms) };
};

describe('poe.ninja client (recorded 2026-12-20)', () => {
  const index = rec('ninja-index-state.json');
  const exchange = rec('ninja-exchange-currency.json');
  const { fetch, calls } = replay({ [index.url]: index, [exchange.url]: exchange });
  const ninja = new PoeNinjaClient(new HttpClient({ userAgent: 'PoE2Companion/test', fetch, clock: clock() }));

  it('lists economy leagues', async () => {
    const leagues = await ninja.leagues();
    expect(leagues.length).toBeGreaterThan(0);
    expect(leagues.map((l) => l.name)).toContain('Standard');
    expect(leagues[0]).toMatchObject({ name: expect.any(String), url: expect.any(String), displayName: expect.any(String) });
  });

  it('builds the exchange URL and normalises currency prices', async () => {
    const prices = await ninja.currencyPrices('Conquerors of Wraeclast');
    expect(calls).toContain(
      'https://poe.ninja/poe2/api/economy/exchange/current/overview?league=Conquerors%20of%20Wraeclast&type=Currency',
    );
    const ex = prices.find((p) => p.id === 'exalted')!;
    expect(ex.name).toBe('Exalted Orb');
    expect(ex.primary).toBe('divine');
    // 1 divine = core.rates.exalted exalted → an exalted is worth 1/rate divine, and ~1 exalted.
    expect(ex.valueIn['exalted']).toBeGreaterThan(0.8);
    expect(ex.valueIn['exalted']).toBeLessThan(1.2);
    expect(prices.every((p) => p.name && p.value > 0)).toBe(true);
    // Sorted by value, most valuable first.
    for (let i = 1; i < prices.length; i++) expect(prices[i - 1]!.value).toBeGreaterThanOrEqual(prices[i]!.value);
  });

  it('serves repeated calls from the cache', async () => {
    const before = calls.length;
    await ninja.leagues();
    await ninja.currencyPrices('Conquerors of Wraeclast');
    expect(calls.length).toBe(before);
  });
});

describe('trade2 client', () => {
  it('reads leagues and stats (synthetic recordings)', async () => {
    const leagues = rec('trade2-leagues.synthetic.json');
    const stats = rec('trade2-stats.synthetic.json');
    const http = new HttpClient({ userAgent: 'PoE2Companion/test', ...replay({ [leagues.url]: leagues, [stats.url]: stats }), clock: clock() });
    const trade = new Trade2Client(http);
    expect((await trade.leagues()).map((l) => l.id)).toContain('Standard');
    const groups = await trade.stats();
    expect(groups.map((g) => g.id)).toEqual(['pseudo', 'explicit', 'implicit']);
    // Rate-limit headers were learned for the shared data limiter.
    expect(http.limiter('pathofexile.com/trade2/data').delayFor()).toBeGreaterThanOrEqual(0);

    const index = buildStatIndex(groups);
    expect(index.get(normalizeStatText('+81 to maximum Life'))?.[0]?.id).toBe('explicit.stat_3299347043');
    expect(index.get(normalizeStatText('+25% to Cold Resistance'))?.map((e) => e.type)).toEqual(['explicit', 'implicit']);
  });

  it('surfaces a real 403 without retrying', async () => {
    const forbidden = rec('trade2-leagues-403-cloud.json');
    const { fetch, calls } = replay({ [forbidden.url]: forbidden });
    const trade = new Trade2Client(new HttpClient({ userAgent: 'PoE2Companion/test', fetch, clock: clock() }));
    await expect(trade.leagues()).rejects.toBeInstanceOf(HttpError);
    expect(calls).toHaveLength(1);
  });
});
