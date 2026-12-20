import type { HttpClient } from './http';

/**
 * poe.ninja Path of Exile 2 economy client.
 * Endpoints (checked 2026-12-20, docs/faz0-bulgular.md):
 *   GET https://poe.ninja/poe2/api/data/index-state
 *   GET https://poe.ninja/poe2/api/economy/exchange/current/overview?league=<name>&type=Currency
 * poe.ninja does not document rate limits; the shared HttpClient spaces requests
 * (min interval) and caches results, and data only refreshes about hourly anyway.
 */

export const POE_NINJA_BASE = 'https://poe.ninja/poe2/api';

export interface NinjaLeague {
  name: string;
  url: string;
  displayName: string;
  hardcore?: boolean;
  indexed?: boolean;
}

export interface NinjaIndexState {
  economyLeagues: NinjaLeague[];
  oldEconomyLeagues?: NinjaLeague[];
  buildLeagues?: NinjaLeague[];
  [key: string]: unknown;
}

export interface NinjaExchangeItem {
  id: string;
  name: string;
  image?: string;
  category?: string;
  detailsId?: string;
}

export interface NinjaExchangeLine {
  id: string;
  /** Value in the primary currency (`core.primary`). */
  primaryValue: number;
  volumePrimaryValue?: number;
  maxVolumeCurrency?: string;
  maxVolumeRate?: number;
  sparkline?: { totalChange?: number; data?: (number | null)[] };
}

export interface NinjaExchangeOverview {
  core: {
    items: NinjaExchangeItem[];
    /** How many units of each currency equal one primary unit. */
    rates: Record<string, number>;
    primary: string;
    secondary?: string;
  };
  lines: NinjaExchangeLine[];
  items: NinjaExchangeItem[];
}

export interface CurrencyPrice {
  id: string;
  name: string;
  /** Value in `primary` (usually `divine`). */
  value: number;
  primary: string;
  /** Value expressed in other core currencies, e.g. { exalted: 380, chaos: 12 }. */
  valueIn: Record<string, number>;
  volume?: number;
  change7d?: number;
}

export type NinjaOverviewType = 'Currency' | (string & {});

export class PoeNinjaClient {
  constructor(
    private readonly http: HttpClient,
    private readonly base = POE_NINJA_BASE,
  ) {}

  indexState(): Promise<NinjaIndexState> {
    return this.http.getJson<NinjaIndexState>(`${this.base}/data/index-state`, { ttlMs: 60 * 60_000, limiterKey: 'poe.ninja' });
  }

  async leagues(): Promise<NinjaLeague[]> {
    const s = await this.indexState();
    return Array.isArray(s.economyLeagues) ? s.economyLeagues : [];
  }

  exchangeOverview(league: string, type: NinjaOverviewType = 'Currency'): Promise<NinjaExchangeOverview> {
    const q = `league=${encodeURIComponent(league)}&type=${encodeURIComponent(type)}`;
    return this.http.getJson<NinjaExchangeOverview>(`${this.base}/economy/exchange/current/overview?${q}`, {
      ttlMs: 15 * 60_000,
      limiterKey: 'poe.ninja',
    });
  }

  async currencyPrices(league: string): Promise<CurrencyPrice[]> {
    return normalizeExchangeOverview(await this.exchangeOverview(league, 'Currency'));
  }
}

/** Join lines with item names and convert values into every core currency. */
export function normalizeExchangeOverview(o: NinjaExchangeOverview): CurrencyPrice[] {
  const names = new Map<string, string>();
  for (const it of [...(o.core?.items ?? []), ...(o.items ?? [])]) names.set(it.id, it.name);
  const rates = o.core?.rates ?? {};
  const primary = o.core?.primary ?? 'divine';
  const out: CurrencyPrice[] = [];
  for (const line of o.lines ?? []) {
    if (typeof line.primaryValue !== 'number') continue;
    const valueIn: Record<string, number> = { [primary]: line.primaryValue };
    for (const [cur, rate] of Object.entries(rates)) {
      if (typeof rate === 'number') valueIn[cur] = line.primaryValue * rate;
    }
    const p: CurrencyPrice = { id: line.id, name: names.get(line.id) ?? line.id, value: line.primaryValue, primary, valueIn };
    if (typeof line.volumePrimaryValue === 'number') p.volume = line.volumePrimaryValue;
    if (typeof line.sparkline?.totalChange === 'number') p.change7d = line.sparkline.totalChange;
    out.push(p);
  }
  return out.sort((a, b) => b.value - a.value);
}
