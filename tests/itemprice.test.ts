import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseItemText, type ParsedItem } from '../src/core/item';
import {
  buildStatIndex,
  buildTradeQuery,
  filterMin,
  formatDivine,
  HttpClient,
  ItemPriceService,
  ninjaTypesFor,
  PoeNinjaClient,
  ratesFromPrices,
  Trade2SearchClient,
  type Clock,
  type FetchLike,
  type Trade2StatGroup,
} from '../src/core/market';

// Items are SYNTHETIC; the poe.ninja Currency overview is a real recording (2026-12-20).
// trade2 search/fetch bodies below are hand-written in the documented shape: the
// cloud test machine gets 403 from trade2, so no real recording exists yet.
const item = (name: string): ParsedItem =>
  parseItemText(readFileSync(join(__dirname, '..', 'fixtures', 'clipboard-items', name), 'utf8'))!;
const ninjaCurrency = JSON.parse(readFileSync(join(__dirname, '..', 'fixtures', 'market', 'ninja-exchange-currency.json'), 'utf8'));

const LEAGUE = 'Conquerors of Wraeclast';
const clock = (): Clock => {
  let t = 0;
  return { now: () => t, sleep: async (ms) => void (t += ms) };
};

const STATS: Trade2StatGroup[] = [
  {
    id: 'explicit',
    label: 'Explicit',
    entries: [
      { id: 'explicit.stat_proj', text: '+# to Level of all Projectile Skills', type: 'explicit' },
      { id: 'explicit.stat_phys', text: '#% increased Physical Damage', type: 'explicit' },
      { id: 'explicit.stat_flat', text: 'Adds # to # Physical Damage', type: 'explicit' },
      { id: 'explicit.stat_speed', text: '#% increased Attack Speed', type: 'explicit' },
    ],
  },
  { id: 'fractured', label: 'Fractured', entries: [{ id: 'fractured.stat_speed', text: '#% increased Attack Speed', type: 'fractured' }] },
  { id: 'implicit', label: 'Implicit', entries: [{ id: 'implicit.stat_grenade', text: 'Grenade Skills Fire an additional Projectile', type: 'implicit' }] },
  {
    id: 'pseudo',
    label: 'Pseudo',
    entries: [
      { id: 'pseudo.pseudo_total_fire_resistance', text: '+#% total to Fire Resistance', type: 'pseudo' },
      { id: 'pseudo.pseudo_total_cold_resistance', text: '+#% total to Cold Resistance', type: 'pseudo' },
      { id: 'pseudo.pseudo_total_lightning_resistance', text: '+#% total to Lightning Resistance', type: 'pseudo' },
      { id: 'pseudo.pseudo_total_life', text: '+# total maximum Life', type: 'pseudo' },
    ],
  },
  {
    id: 'explicit2',
    label: 'Explicit',
    entries: [
      { id: 'explicit.stat_flat_eva', text: '+# to Evasion Rating', type: 'explicit' },
      { id: 'explicit.stat_inc_eva', text: '#% increased Evasion Rating', type: 'explicit' },
      { id: 'explicit.stat_spirit', text: '+# to Spirit', type: 'explicit' },
      { id: 'explicit.stat_dex', text: '+# to Dexterity', type: 'explicit' },
      { id: 'explicit.stat_fire_res', text: '+#% to Fire Resistance', type: 'explicit' },
    ],
  },
];

interface Call { method: string; url: string; body?: unknown }

function setup(opts: { tradeStatus?: number; emptyFirstSearch?: boolean } = {}) {
  let searches = 0;
  const calls: Call[] = [];
  let t = 0;
  const fetch: FetchLike = async (url, init) => {
    const method = init?.method ?? 'GET';
    calls.push({ method, url, body: init?.body ? JSON.parse(init.body) : undefined });
    let status = 200;
    let body: unknown;
    if (url.includes('/economy/exchange/current/overview')) {
      body = url.endsWith('type=Currency') ? ninjaCurrency.body : { core: ninjaCurrency.body.core, lines: [], items: [] };
    } else if (url.includes('/trade2/') && opts.tradeStatus) {
      status = opts.tradeStatus;
      body = { error: { code: 6, message: 'Forbidden' } };
    } else if (url.includes('/trade2/search/')) {
      searches++;
      body =
        opts.emptyFirstSearch && searches === 1
          ? { id: 'Empty0', result: [], total: 0 }
          : { id: 'AbC123', result: ['h1', 'h2', 'h3'], total: 57 };
    } else if (url.includes('/trade2/fetch/')) {
      body = {
        result: [
          { id: 'h1', listing: { indexed: '2026-12-20T09:00:00Z', price: { type: '~price', amount: 150, currency: 'exalted' } } },
          { id: 'h2', listing: { price: { type: '~price', amount: 1, currency: 'divine' } } },
          { id: 'h3', listing: { price: { type: '~price', amount: 3, currency: 'mystery-orb' } } },
        ],
      };
    } else {
      status = 404;
      body = {};
    }
    return { status, ok: status < 300, headers: { get: () => null }, text: async () => JSON.stringify(body) };
  };
  const http = new HttpClient({ userAgent: 'PoE2Companion/test', fetch, clock: clock() });
  const svc = new ItemPriceService({
    ninja: new PoeNinjaClient(http),
    trade: new Trade2SearchClient(http),
    stats: async () => STATS,
    now: () => t,
  });
  return { svc, calls, advance: (ms: number) => void (t += ms) };
}

describe('item price helpers', () => {
  it('guesses poe.ninja overview types from the item class', () => {
    expect(ninjaTypesFor('Omen')[0]).toBe('Ritual');
    expect(ninjaTypesFor('Stackable Currency')[0]).toBe('Currency');
    expect(new Set(ninjaTypesFor(undefined)).size).toBe(ninjaTypesFor(undefined).length);
  });

  it('derives currency-per-divine rates from poe.ninja prices', async () => {
    const http = new HttpClient({
      userAgent: 'PoE2Companion/test',
      fetch: async () => ({ status: 200, ok: true, headers: { get: () => null }, text: async () => JSON.stringify(ninjaCurrency.body) }),
      clock: clock(),
    });
    const rates = ratesFromPrices(await new PoeNinjaClient(http).currencyPrices(LEAGUE));
    expect(rates.divine).toBe(1);
    expect(rates.exalted).toBeGreaterThan(200);
  });

  it('uses 80% of the rolled value as the filter minimum', () => {
    const crossbow = item('synthetic-rare-crossbow.txt');
    expect(filterMin(crossbow.explicitMods[1]!)).toBe(89); // 112% → 89
    expect(filterMin(crossbow.explicitMods[2]!)).toBe(22); // Adds 21 to 36 → avg 28.5 → 22
    expect(filterMin(crossbow.explicitMods[0]!)).toBe(4); // +5 → 4
  });

  it('builds a rare query with matched stats and keeps unmatched lines', () => {
    const plan = buildTradeQuery(item('synthetic-rare-crossbow.txt'), buildStatIndex(STATS));
    if (typeof plan === 'string') throw new Error(plan);
    expect(plan.query.query.type).toBeUndefined();
    expect(plan.query.query.filters?.type_filters?.filters.category).toEqual({option:'weapon.crossbow'});
    expect(plan.query.query.status.option).toBe('available');
    const ids = plan.query.query.stats![0]!.filters.map((f) => f.id);
    expect(ids).toEqual([
      'explicit.stat_proj',
      'explicit.stat_phys',
      'explicit.stat_flat',
      'fractured.stat_speed',
    ]);
    // implicits come with the base and are not searched
    expect(plan.unmatched).toEqual(['+152 to Accuracy Rating', 'Leeches 8.12% of Physical Damage as Life']);
    expect(plan.query.sort).toEqual({ price: 'asc' });
  });

  it('builds unique and gem queries, refuses unidentified rares and magic items', () => {
    const u = buildTradeQuery(item('synthetic-unique-belt.txt'), undefined);
    expect(typeof u !== 'string' && u.query.query).toMatchObject({ name: 'Darkness Enthroned', type: 'Fine Belt' });
    const g = buildTradeQuery(item('synthetic-skill-gem.txt'), undefined);
    expect(typeof g !== 'string' && g.query.query.type).toBe('Explosive Shot');
    expect(buildTradeQuery(item('synthetic-unidentified-ring.txt'), undefined)).toMatch(/identify/);
    expect(buildTradeQuery(item('synthetic-magic-amulet.txt'), undefined)).toMatch(/Magic/);
  });

  it('formats divine amounts', () => {
    expect(formatDivine(2.5)).toBe('2.50 div');
    expect(formatDivine(0.2, 300)).toBe('60 ex');
  });
});

describe('ItemPriceService', () => {
  it('prices a stackable from poe.ninja with one request', async () => {
    const { svc, calls } = setup();
    const r = await svc.price(item('synthetic-currency-exalted.txt'), LEAGUE);
    expect(r).toMatchObject({ kind: 'ninja', name: 'Exalted Orb', overview: 'Currency' });
    if (r.kind !== 'ninja') throw new Error();
    expect(r.stackDivine).toBeCloseTo(r.divine * 7);
    expect(calls).toHaveLength(1);
  });

  it('prices a rare with one search and one fetch, converting to divine', async () => {
    const { svc, calls } = setup();
    const r = await svc.price(item('synthetic-rare-crossbow.txt'), LEAGUE);
    if (r.kind !== 'trade') throw new Error(JSON.stringify(r));
    expect(r.url).toBe('https://www.pathofexile.com/trade2/search/poe2/Conquerors%20of%20Wraeclast/AbC123');
    expect(r.total).toBe(57);
    expect(r.listings).toHaveLength(3);
    expect(r.listings[2]!.divine).toBeUndefined(); // unknown currency stays unconverted
    expect(r.minDivine).toBeCloseTo(150 / 295.7, 2);
    expect(r.medianDivine).toBeCloseTo((150 / 295.7 + 1) / 2, 2);
    const search = calls.find((c) => c.method === 'POST')!;
    expect(search.url).toBe('https://www.pathofexile.com/api/trade2/search/poe2/Conquerors%20of%20Wraeclast');
    expect(calls.filter((c) => c.url.includes('/fetch/'))[0]!.url).toContain('/fetch/h1,h2,h3?query=AbC123');
    expect(calls.filter((c) => c.url.includes('/trade2/'))).toHaveLength(2);
  });

  it('returns unpriced without any request for magic items or a missing league', async () => {
    const { svc, calls } = setup();
    expect((await svc.price(item('synthetic-magic-amulet.txt'), LEAGUE)).kind).toBe('unpriced');
    expect((await svc.price(item('synthetic-rare-crossbow.txt'), '')).kind).toBe('unpriced');
    expect(calls).toHaveLength(0);
  });

  it('stops asking trade2 for a while after a 403', async () => {
    const { svc, calls, advance } = setup({ tradeStatus: 403 });
    await expect(svc.price(item('synthetic-unique-belt.txt'), LEAGUE)).rejects.toMatchObject({ status: 403 });
    const first = calls.length;
    expect((await svc.price(item('synthetic-unique-belt.txt'), LEAGUE)).kind).toBe('unpriced');
    expect(calls.length).toBe(first);
    advance(11 * 60_000);
    await expect(svc.price(item('synthetic-unique-belt.txt'), LEAGUE)).rejects.toMatchObject({ status: 403 });
  });

  it('relaxes a search that found nothing into one "count" search', async () => {
    const { svc, calls } = setup({ emptyFirstSearch: true });
    const r = await svc.price(item('synthetic-rare-body-corruption-enhancement.txt'), LEAGUE);
    if (r.kind !== 'trade') throw new Error(JSON.stringify(r));
    const searches = calls.filter((c) => c.method === 'POST');
    expect(searches).toHaveLength(2);
    const relaxed = (searches[1]!.body as { query: { stats: { type: string; value: { min: number } }[] } }).query.stats[0]!;
    expect(relaxed.type).toBe('count');
    expect(r.relaxed).toEqual({ min: relaxed.value.min, of: 6 });
    expect(r.total).toBe(57);
  });
});

describe('rare query for a corrupted body armour (user report 2026-12-20)', () => {
  it('searches the prefix/suffix block, not the corruption line, with pseudo resistances', () => {
    const plan = buildTradeQuery(item('synthetic-rare-body-corruption-enhancement.txt'), buildStatIndex(STATS));
    if (typeof plan === 'string') throw new Error(plan);
    const filters = plan.query.query.stats![0]!.filters;
    expect(filters).toEqual([
      { id: 'pseudo.pseudo_total_fire_resistance', value: { min: 21 } },
      { id: 'pseudo.pseudo_total_cold_resistance', value: { min: 11 } },
      { id: 'explicit.stat_flat_eva', value: { min: 186 } },
      { id: 'explicit.stat_inc_eva', value: { min: 73 } },
      { id: 'explicit.stat_spirit', value: { min: 42 } },
      { id: 'explicit.stat_dex', value: { min: 14 } },
    ]);
    expect(plan.statFilterCount).toBe(filters.length);
    expect(plan.searched.join('\n')).not.toContain('20% increased Evasion Rating');
  });
});
