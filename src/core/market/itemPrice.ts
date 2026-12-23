import { gearCategory } from '../../shared/categories';
import { customPlan } from './customPlan';
import type { CustomTrade } from '../../shared/tradeEditor';
import { tradeText } from './offers';
import type { ItemMod, ParsedItem } from '../item/types';
import { HttpError } from './http';
import { normalizeExchangeOverview, type CurrencyPrice, type PoeNinjaClient } from './poeninja';
import {
  buildStatIndex,
  normalizeStatText,
  Trade2SearchClient,
  type Trade2Listing,
  type Trade2Query,
  type Trade2StatEntry,
  type Trade2StatFilter,
  type Trade2StatGroup,
} from './trade2';

/**
 * Simple market check for one copied item, no AI.
 *  - stackables (currency, runes, omens, essences…): poe.ninja exchange overview
 *  - unique / gem / rare: one trade2 search + one fetch of the cheapest 10
 * Called only after the user's item hotkey, at most once per press.
 */

export interface NinjaItemPrice {
  kind: 'ninja';
  name: string;
  /** poe.ninja overview type the item was found in, e.g. `Currency`, `Ritual`. */
  overview: string;
  /** Price of one unit in divine. */
  divine: number;
  exalted?: number;
  chaos?: number;
  /** Whole stack, in divine, when the item has a stack size. */
  stackDivine?: number;
  change7d?: number;
  volume?: number;
}

export interface TradeListingPrice {
  amount: number;
  currency: string;
  /** Converted to divine with poe.ninja rates, when the currency is known. */
  divine?: number;
  indexed?: string;
  duplicateSeller?: boolean;
}

export interface TradeItemPrice {
  kind: 'trade';
  searchId: string;
  url: string;
  total: number;
  listings: TradeListingPrice[];
  /** Cheapest and median of the fetched listings, in divine (converted listings only). */
  minDivine?: number;
  medianDivine?: number;
  /** Set when the strict search found nothing and a "count" search was used. */
  relaxed?: { min: number; of: number };
  /** poe.ninja rate used for conversion, for display in exalted. */
  exaltedPerDivine?: number;
  statCount?: number;
  league?: string;
  similarDivines?: number[];
  /** Human-readable description of what was searched (Turkish). */
  searched: string[];
  /** Stat lines of the item that had no trade stat match and were left out. */
  unmatched: string[];
}

export interface UnpricedItem {
  kind: 'unpriced';
  reason: string;
}

export type ItemPriceResult = NinjaItemPrice | TradeItemPrice | UnpricedItem;

/** poe.ninja exchange types, in the order tried when the item class gives no hint. */
export const NINJA_TYPES = [
  'Currency', 'Fragments', 'Essences', 'Runes', 'SoulCores', 'Ritual', 'Breach', 'Delirium',
  'Expedition', 'Abyss', 'UncutGems', 'Idols',
];

/** Best-guess poe.ninja types for an item class, tried before the rest. */
export function ninjaTypesFor(itemClass: string | undefined): string[] {
  const c = (itemClass ?? '').toLowerCase();
  const first: string[] = [];
  if (c.includes('omen')) first.push('Ritual');
  if (c.includes('rune') || c.includes('socketable')) first.push('Runes', 'SoulCores', 'Idols');
  if (c.includes('soul core')) first.push('SoulCores');
  if (c.includes('essence')) first.push('Essences');
  if (c.includes('fragment') || c.includes('splinter') || c.includes('key')) first.push('Fragments', 'Breach', 'Delirium');
  if (c.includes('catalyst')) first.push('Breach');
  if (c.includes('emotion') || c.includes('delirium')) first.push('Delirium');
  if (c.includes('uncut') || c.includes('gem')) first.push('UncutGems');
  if (c.includes('stackable currency')) first.push('Currency');
  return [...new Set([...first, ...NINJA_TYPES])];
}

export function isStackable(item: ParsedItem): boolean {
  if (item.rarity === 'Currency') return true;
  if (item.stackSize) return true;
  const c = (item.itemClass ?? '').toLowerCase();
  return c.includes('stackable') || c.includes('omen') || c.includes('socketable');
}

/** Units of each currency per one divine, from poe.ninja's Currency overview. */
export function ratesFromPrices(prices: CurrencyPrice[]): Record<string, number> {
  const rates: Record<string, number> = { divine: 1 };
  for (const p of prices) {
    const div = p.primary === 'divine' ? p.value : p.valueIn['divine'];
    if (div !== undefined && Number.isFinite(div) && div > 0 && rates[p.id] === undefined) rates[p.id] = 1 / div;
  }
  return rates;
}

export function toDivine(amount: number, currency: string, rates: Record<string, number>): number | undefined {
  const r = rates[currency];
  return r && r > 0 ? amount / r : undefined;
}

function median(sorted: number[]): number | undefined {
  if (sorted.length === 0) return undefined;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

const STAT_TYPE_BY_SOURCE: Record<string, string> = {
  explicit: 'explicit',
  implicit: 'implicit',
  rune: 'rune',
  enchant: 'enchant',
};

/** Pick the trade stat for an item mod, preferring the mod's own source type. */
export function matchStat(mod: ItemMod, index: Map<string, Trade2StatEntry[]>): Trade2StatEntry | undefined {
  const entries = index.get(normalizeStatText(mod.text));
  if (!entries || entries.length === 0) return undefined;
  const wanted = mod.flags.includes('fractured') ? 'fractured' : STAT_TYPE_BY_SOURCE[mod.source] ?? 'explicit';
  return (
    entries.find((e) => e.type.toLowerCase() === wanted) ??
    entries.find((e) => e.type.toLowerCase() === 'explicit') ??
    entries[0]
  );
}

/** Minimum value for a stat filter: 80% of the rolled value (average of `Adds a to b`). */
export function filterMin(mod: ItemMod): number | undefined {
  if (mod.values.length === 0) return undefined;
  const v = mod.values.length >= 2 && /\bto\b/i.test(mod.text) ? (mod.values[0]! + mod.values[1]!) / 2 : mod.values[0]!;
  const min = v * 0.8;
  return Math.abs(v) >= 10 ? Math.floor(min) : Math.floor(min * 10) / 10;
}

const MAX_STAT_FILTERS = 8;

const ELEMENTS = ['Fire', 'Cold', 'Lightning'] as const;

/** Pseudo-total keys (normalised trade text) a mod contributes to, with its value. */
export function pseudoTargets(mod: ItemMod): { key: string; value: number }[] {
  const t = mod.text;
  let m = /^\+?(-?\d+)% to (Fire|Cold|Lightning|Chaos) Resistance$/.exec(t);
  if (m) return [{ key: `#% total to ${m[2]!.toLowerCase()} resistance`, value: Number(m[1]) }];
  m = /^\+?(-?\d+)% to all Elemental Resistances$/.exec(t);
  if (m) return ELEMENTS.map((e) => ({ key: `#% total to ${e.toLowerCase()} resistance`, value: Number(m![1]) }));
  m = /^\+?(\d+) to maximum Life$/.exec(t);
  if (m) return [{ key: '# total maximum life', value: Number(m[1]) }];
  return [];
}

function findPseudo(index: Map<string, Trade2StatEntry[]>, key: string): Trade2StatEntry | undefined {
  return index.get(key)?.find((e) => e.type.toLowerCase() === 'pseudo');
}

/** Second search when the strict one finds nothing: listings with most of the stats. */
export function relaxQuery(plan: TradeQueryPlan): { query: Trade2Query; min: number } | undefined {
  const group = plan.query.query.stats?.[0];
  if (!group || plan.statFilterCount < 3) return undefined;
  const min = Math.max(2, Math.ceil(plan.statFilterCount * 0.6));
  const query: Trade2Query = structuredClone(plan.query);
  query.query.stats = [{ type: 'count', filters: group.filters, value: { min } }];
  return { query, min };
}

export interface TradeQueryPlan {
  query: Trade2Query;
  searched: string[];
  unmatched: string[];
  statFilterCount: number;
}

/** Build the trade2 query for a unique, gem or rare. Returns a reason string when the item can't be searched. */
export function buildTradeQuery(item: ParsedItem, statIndex: Map<string, Trade2StatEntry[]> | undefined): TradeQueryPlan | string {
  const query: Trade2Query = { query: { status: { option: 'available' } }, sort: { price: 'asc' } };
  const searched: string[] = [];
  const unmatched: string[] = [];

  if (item.unidentified && item.rarity !== 'Unique') return 'Tanımlanmamış eşyanın fiyatı modlarına bağlı; önce tanımla (identify).';

  if (item.rarity === 'Unique') {
    if (item.unidentified) {
      if (!item.base) return 'Tanımlanmamış unique: taban bilinmiyor.';
      query.query.type = item.base;
      searched.push(`Unique taban: ${item.base}`);
    } else {
      if (!item.name) return 'Unique adı okunamadı.';
      query.query.name = item.name;
      if (item.base) query.query.type = item.base;
      searched.push(`Unique: ${item.name}`);
    }
    query.query.filters = { misc_filters: { filters: { corrupted: { option: String(item.corrupted) } } } };
    searched.push(item.corrupted ? 'Bozulmuş (corrupted)' : 'Bozulmamış');
    return { query, searched, unmatched, statFilterCount: 0 };
  }

  if (item.rarity === 'Gem') {
    if (!item.name) return 'Gem adı okunamadı.';
    query.query.type = item.name;
    searched.push(`Gem: ${item.name}`);
    const level = Number(item.properties.find((p) => p.name === 'Level')?.value?.replace(/[^\d].*$/, ''));
    if (Number.isFinite(level) && level > 0) {
      query.query.filters = { misc_filters: { filters: { gem_level: { min: level } } } };
      searched.push(`Seviye ≥ ${level}`);
    }
    return { query, searched, unmatched, statFilterCount: 0 };
  }

  if (item.rarity === 'Rare') {
    if (!item.base) return 'Taban (base) okunamadı.';
    if (!statIndex) return 'Trade stat listesi yüklenemedi.';
    const category = gearCategory(item.itemClass,item.base);
    if (!category) query.query.type=item.base;
    searched.push(category ?? item.base, 'Instant Buyout and In Person');
    query.query.filters = {
      ...(category && {type_filters:{filters:{category:{option:category},rarity:{option:'rare'}}}}),
      misc_filters: { filters: { corrupted: { option: String(item.corrupted) } } }
    };
    searched.push(item.corrupted ? 'Bozulmuş (corrupted)' : 'Bozulmamış');
    const filters: Trade2StatFilter[] = [];
    const used = new Set<string>();
    const add = (id: string, min: number | undefined, label: string) => {
      if (used.has(id) || filters.length >= MAX_STAT_FILTERS) {
        unmatched.push(label);
        return;
      }
      used.add(id);
      const f: Trade2StatFilter = { id };
      if (min !== undefined) f.value = { min };
      filters.push(f);
      searched.push(min !== undefined ? `${label} (min ${min})` : label);
    };

    // Only the main prefix/suffix block: implicits come with the base, and
    // secondary lines (e.g. corruption enhancements) are not what buyers search for.
    // Resistances and life go through the trade site's pseudo totals.
    const pseudo = new Map<string, { entry: Trade2StatEntry; total: number }>();
    const direct: ItemMod[] = [];
    for (const mod of [...item.explicitMods, ...[...item.implicitMods,...item.enchantMods,...item.secondaryMods]
      .filter(m => /^\+?\d+ to maximum Life$/i.test(m.text))]) {
      const targets = pseudoTargets(mod);
      const entries = targets.map((t) => ({ t, e: findPseudo(statIndex, t.key) }));
      if (targets.length === 0 || entries.some((x) => !x.e)) {
        direct.push(mod);
        continue;
      }
      for (const { t, e } of entries) {
        const cur = pseudo.get(e!.id);
        if (cur) cur.total += t.value;
        else pseudo.set(e!.id, { entry: e!, total: t.value });
      }
    }
    for (const { entry, total } of pseudo.values()) {
      add(entry.id, Math.floor(total * 0.8), entry.text.replace('#', String(total)));
    }
    for (const mod of direct) {
      const stat = matchStat(mod, statIndex);
      if (!stat) {
        unmatched.push(mod.text);
        continue;
      }
      add(stat.id, filterMin(mod), mod.text);
    }
    if (filters.length > 0) query.query.stats = [{ type: 'and', filters }];
    return { query, searched, unmatched, statFilterCount: filters.length };
  }

  if (item.rarity === 'Magic') return 'Magic eşyalar genelde değersiz; fiyat araması yapılmadı.';
  if (item.rarity === 'Normal') return 'Normal (beyaz) eşya; fiyat araması yapılmadı.';
  return 'Bu eşya türü için fiyat kaynağı yok.';
}

export interface ItemPriceDeps {
  ninja: PoeNinjaClient;
  trade: Trade2SearchClient;
  /** Trade stat groups (cached by the caller's HttpClient). */
  stats: () => Promise<Trade2StatGroup[]>;
  now?: () => number;
}

/** After the trade site refuses us (401/403), stop asking it for this long: keep 4xx low. */
export const TRADE_BLOCK_MS = 10 * 60_000;

export class ItemPriceService {
  private statIndex?: Map<string, Trade2StatEntry[]>;
  private statGroupsRef?: Trade2StatGroup[];
  private tradeBlockedUntil = 0;

  constructor(private readonly deps: ItemPriceDeps) {}

  async price(item: ParsedItem, league: string, custom?: CustomTrade): Promise<ItemPriceResult> {
    if (!league) return { kind: 'unpriced', reason: 'Lig seçili değil (Ayarlar).' };
    if (isStackable(item)) return this.ninjaPrice(item, league);
    if (!custom && !['Unique', 'Gem', 'Rare'].includes(item.rarity ?? '')) {
      const r = buildTradeQuery(item, undefined);
      return { kind: 'unpriced', reason: typeof r === 'string' ? r : 'Fiyat kaynağı yok.' };
    }
    return this.tradePrice(item, league, custom);
  }

  async ninjaPrice(item: ParsedItem, league: string): Promise<ItemPriceResult> {
    const name = (item.name ?? item.base ?? '').trim().toLowerCase();
    if (!name) return { kind: 'unpriced', reason: 'Eşya adı okunamadı.' };
    for (const type of ninjaTypesFor(item.itemClass)) {
      const prices = normalizeExchangeOverview(await this.deps.ninja.exchangeOverview(league, type));
      const p = prices.find((x) => x.name.toLowerCase() === name);
      if (!p) continue;
      const divine = p.valueIn['divine'];
      if (divine === undefined || !Number.isFinite(divine) || divine <= 0)
        return { kind: 'unpriced', reason: 'Divine kuru bulunamadı.' };
      const out: NinjaItemPrice = { kind: 'ninja', name: p.name, overview: type, divine };
      if (p.valueIn.exalted !== undefined) out.exalted = p.valueIn.exalted;
      if (p.valueIn.chaos !== undefined) out.chaos = p.valueIn.chaos;
      if (item.stackSize && item.stackSize.current > 1) out.stackDivine = divine * item.stackSize.current;
      if (p.change7d !== undefined) out.change7d = p.change7d;
      if (p.volume !== undefined) out.volume = p.volume;
      return out;
    }
    return { kind: 'unpriced', reason: 'poe.ninja bu eşyayı listelemiyor.' };
  }

  private async getStatIndex(): Promise<Map<string, Trade2StatEntry[]>> {
    const groups = await this.deps.stats();
    if (!this.statIndex || this.statGroupsRef !== groups) {
      this.statIndex = buildStatIndex(groups);
      this.statGroupsRef = groups;
    }
    return this.statIndex;
  }

  async tradePrice(item: ParsedItem, league: string, custom?: CustomTrade): Promise<ItemPriceResult> {
    const now = this.deps.now ?? Date.now;
    if (now() < this.tradeBlockedUntil) {
      return { kind: 'unpriced', reason: 'Trade sitesi az önce isteği reddetti; birkaç dakika sorgu yapılmıyor.' };
    }
    try {
      return await this.tradePriceInner(item, league, custom);
    } catch (err) {
      if (err instanceof HttpError && (err.status === 401 || err.status === 403)) this.tradeBlockedUntil = now() + TRADE_BLOCK_MS;
      throw err;
    }
  }

  private async tradePriceInner(item: ParsedItem, league: string, custom?: CustomTrade): Promise<ItemPriceResult> {
    const index = custom || item.rarity === 'Rare' ? await this.getStatIndex() : undefined;
    const plan = custom ? customPlan(item, index!, custom) : buildTradeQuery(item, index);
    if (typeof plan === 'string') return { kind: 'unpriced', reason: plan };

    let search = await this.deps.trade.search(league, plan.query);
    let relaxedMin: number | undefined;
    if (!custom && search.total === 0) {
      const relaxed = relaxQuery(plan);
      if (relaxed) {
        search = await this.deps.trade.search(league, relaxed.query);
        relaxedMin = relaxed.min;
      }
    }
    const listings = search.result.length > 0 ? await this.deps.trade.fetch(search.id, search.result) : [];
    let rates: Record<string, number> = { divine: 1 };
    try {
      rates = ratesFromPrices(await this.deps.ninja.currencyPrices(league));
    } catch {
      /* prices stay in their own currency */
    }
    const priced = priceListings(listings, rates);
    const similar = item.rarity === 'Unique' || item.rarity === 'Rare'
      ? listings.filter(l => comparableRolls(item, l)) : [];
    const divs = priced.filter(p => !p.duplicateSeller).map((p) => p.divine).filter((x): x is number => x !== undefined).sort((a, b) => a - b);
    const out: TradeItemPrice = {
      kind: 'trade',
      searchId: search.id,
      url: Trade2SearchClient.searchUrl(league, search.id),
      total: search.total,
      listings: priced,
      statCount: plan.statFilterCount,
      league,
      similarDivines: priceListings(similar, rates)
        .flatMap(p => p.duplicateSeller || p.divine === undefined ? [] : [p.divine])
        .sort((a, b) => a - b),
      searched: relaxedMin
        ? [...plan.searched, `Tam eşleşen ilan yok → ${plan.statFilterCount} modun en az ${relaxedMin} tanesini tutan ilanlar`]
        : plan.searched,
      unmatched: plan.unmatched,
    };
    if (relaxedMin) out.relaxed = { min: relaxedMin, of: plan.statFilterCount };
    if (rates['exalted'] !== undefined) out.exaltedPerDivine = rates['exalted'];
    if (divs.length > 0) {
      out.minDivine = divs[0]!;
      const med = median(divs);
      if (med !== undefined) out.medianDivine = med;
    }
    return out;
  }
}

/** Conservative subset for listing guidance. Compare every explicit number;
 * repeated lines consume separate matches. Never infer a missing roll. */
export function comparableRolls(item: ParsedItem, listing: Trade2Listing): boolean {
  const other = listing.item;
  if (!other || item.unidentified || item.mirrored || other['mirrored'] || other['identified'] === false ||
      Boolean(other['corrupted']) !== item.corrupted || item.secondaryMods.length) return false;
  const mods = other['explicitMods'];
  if (!Array.isArray(mods) || !mods.length || mods.length !== item.explicitMods.length) return false;
  const remaining = mods.map(tradeText).filter(Boolean);
  const tolerance = item.rarity === 'Unique' ? 0.1 : 0.2;
  return item.explicitMods.every(m => {
    const index = remaining.findIndex(line => {
      if (normalizeStatText(line) !== normalizeStatText(m.text)) return false;
      const rolls = (line.match(/[+-]?\d+(?:\.\d+)?/g) ?? []).map(Number);
      return rolls.length === m.values.length && rolls.every((v, i) =>
        Math.abs(v - m.values[i]!) <= tolerance * Math.abs(m.values[i]!));
    });
    if (index < 0) return false;
    remaining.splice(index, 1);
    return true;
  });
}

/** One lowest converted offer per known account. Never expose account names. */
export function priceListings(listings: Trade2Listing[], rates: Record<string, number>): TradeListingPrice[] {
  const lowest = new Map<string, TradeListingPrice>();
  const result: TradeListingPrice[] = [];
  for (const l of listings) {
    const price = toListingPrice(l, rates);
    if (!price) continue;
    result.push(price);
    const name = l.listing.account?.name?.trim().toLowerCase();
    if (!name || price.divine === undefined) continue;
    const previous = lowest.get(name);
    if (previous && previous.divine! <= price.divine) price.duplicateSeller = true;
    else {
      if (previous) previous.duplicateSeller = true;
      lowest.set(name, price);
    }
  }
  return result;
}

function toListingPrice(l: Trade2Listing, rates: Record<string, number>): TradeListingPrice | null {
  const p = l.listing?.price;
  if (!p || !Number.isFinite(p.amount) || p.amount <= 0 || !p.currency) return null;
  const out: TradeListingPrice = { amount: p.amount, currency: p.currency };
  const d = toDivine(p.amount, p.currency, rates);
  if (d !== undefined) out.divine = d;
  if (l.listing.indexed) out.indexed = l.listing.indexed;
  return out;
}

/** Format a divine amount for display: `1.25 div` or `~37 ex` below one divine. */
export function formatDivine(divine: number, exaltedPerDivine?: number): string {
  if (divine >= 1 || !exaltedPerDivine) return `${divine >= 10 ? divine.toFixed(0) : divine.toFixed(2)} div`;
  const ex = divine * exaltedPerDivine;
  return `${ex >= 10 ? ex.toFixed(0) : ex.toFixed(1)} ex`;
}
