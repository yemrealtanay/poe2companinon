export const resists = ['fire','cold','lightning','chaos'] as const;
export type Resist = typeof resists[number];
export const layers = ['life','es','evasion','armour'] as const;
export type Layer = typeof layers[number];
export const keys = [...resists, ...layers, 'crit','stun','speed','str','dex','int','spirit'] as const;
export type Stat = typeof keys[number];
export type Stats = Record<Stat, number>;
export const zero = (): Stats => Object.fromEntries(keys.map(k => [k,0])) as Stats;
export interface Gear {
  name: string;
  unique: boolean;
  stats: Stats;
  review: string[];
  lines: string[];
  itemClass: string;
  required: string;
  level?: number;
}
export interface Candidate extends Gear {
  id: number;
  slots: string[];
  price?: number;
  captured: string;
  lostTargets?: Record<string,string[]>;
}
export interface DefenceData {
  worn: Record<string,Gear>;
  candidates: Candidate[];
  fingerprint: string;
}
export interface Sheet {
  current: Partial<Record<Resist,number>>;
  cap: Record<Resist,number>;
  priority: Layer;
  locked?: string[];
  budget?: number;
  level?: number;
}
export interface Swap {
  item: Candidate;
  slot: string;
  cost?: number;
  estimate: boolean;
}
export function money(text: string, rate?: number): number | undefined {
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(div(?:ine)?s?|ex(?:alted)?s?)?\s*$/i.exec(text);
  if (!m) return;
  let n = Number(m[1]!.replace(',','.'));
  if (m[2]?.toLowerCase().startsWith('ex')) {
    if (!rate || !(rate > 0) || !Number.isFinite(rate)) return;
    n /= rate;
  }
  return Number.isFinite(n) && n >= 0 && n <= 1e8 ? n : undefined;
}
/** Resistance-only benchmark. Excludes chaos, armour, penetration and avoidance. */
export function elementalHit(pool: number, resist: number, cap: number, hit: number) {
  if (![pool,resist,cap,hit].every(Number.isFinite) || pool<=0 || hit<=0 || cap>90 || cap<1) return;
  const fraction = (100 - Math.min(resist,cap)) / 100;
  return { taken: hit*fraction, left: pool-hit*fraction, threshold: pool/fraction };
}
export function sumStats(items: Gear[]) {
  const total = zero();
  for (const item of items) for (const k of keys) total[k] += item.stats[k];
  return total;
}
export const gap = (sheet: Sheet, k: Resist, delta = 0) => {
  const now = sheet.current[k];
  return now === undefined ? undefined : Math.max(0, sheet.cap[k] - now - delta);
};
export function evaluate(swaps: Swap[], worn: DefenceData['worn'], sheet: Sheet) {
  const delta = zero();
  const risks = new Set<string>();
  let cost: number | undefined = 0;
  for (const swap of swaps) {
    const old = worn[swap.slot]!;
    const item = swap.item;
    if (swap.cost === undefined || cost === undefined) cost = undefined;
    else cost += swap.cost;
    for (const k of keys) delta[k] += item.stats[k] - old.stats[k];
    if (item.lostTargets?.[swap.slot]?.length) risks.add('Build hedefi kayboluyor');
    if (old.itemClass !== item.itemClass) risks.add('Eşya sınıfı farklı');
    if (old.unique || item.unique) risks.add('Unique etkisini kontrol et');
    if (old.review.length || item.review.length) risks.add('Hesap dışı savunma modu var');
    if (item.level && sheet.level !== undefined && item.level > sheet.level) risks.add('Seviye yetersiz');
  }
  let closed = 0;
  let worse = 0;
  for (const k of resists) {
    const before = gap(sheet,k);
    if (before === undefined) {
      if (delta[k] < 0) risks.add('Bilinmeyen direnç düşüyor');
      continue;
    }
    const gain = before - gap(sheet,k,delta[k])!;
    closed += Math.max(0,gain);
    worse += Math.max(0,-gain);
  }
  if (worse) risks.add('Direnç açığı büyüyor');
  if (delta[sheet.priority] < 0) risks.add('Öncelikli savunma düşüyor');
  if (['str','dex','int','spirit'].some(k => delta[k as Stat] < 0)) risks.add('Nitelik veya Spirit kaybı');
  if (delta.speed < 0) risks.add('Hareket hızı düşüyor');
  if (delta.crit < 0 || delta.stun < 0) risks.add('Kritik veya stun koruması azalıyor');
  if (delta.life < 0 || delta.es < 0) risks.add('Can veya ES kaybı');
  const over = cost !== undefined && sheet.budget !== undefined && cost > sheet.budget + 1e-9;
  const useful = closed > 0 || delta[sheet.priority] > 0;
  const eligible = useful && !risks.size && cost !== undefined && sheet.budget !== undefined && !over;
  return { swaps, delta, cost, closed, worse, risks: [...risks], over, eligible };
}
export type Plan = ReturnType<typeof evaluate>;
export function rankPlans(data: DefenceData, sheet: Sheet, prices: Record<number,string>, rate?: number) {
  const swaps: Swap[] = [];
  for (const item of data.candidates) {
    const manual = prices[item.id]?.trim();
    const cost = manual ? money(manual,rate) : item.price;
    for (const slot of item.slots) {
      if (!data.worn[slot] || sheet.locked?.includes(slot)) continue;
      const swap: Swap = { item, slot, estimate: !manual };
      if (cost !== undefined) swap.cost = cost;
      swaps.push(swap);
    }
  }
  const plans = swaps.map(s => evaluate([s],data.worn,sheet));
  const pairs: Plan[] = [];
  for (let i = 0; i < swaps.length; i++) for (const b of swaps.slice(i+1)) {
    const a = swaps[i]!;
    if (a.item.id === b.item.id || a.slot === b.slot || a.cost === undefined || b.cost === undefined) continue;
    const pair = evaluate([a,b],data.worn,sheet);
    if (pair.eligible) pairs.push(pair);
    if (pair.over || sheet.budget===undefined) continue;
    // A third swap can repair a deficit created by either of the first two.
    for (const c of swaps.slice(swaps.indexOf(b)+1)) {
      if (c.cost===undefined || c.item.id===a.item.id || c.item.id===b.item.id || c.slot===a.slot || c.slot===b.slot ||
          pair.cost!+c.cost>sheet.budget+1e-9) continue;
      const triple=evaluate([a,b,c],data.worn,sheet);
      if(triple.eligible) pairs.push(triple);
    }
  }
  const sort = (a: Plan,b: Plan) => Number(b.eligible)-Number(a.eligible) ||
    (a.risks.length - b.risks.length) || (b.closed-b.worse)-(a.closed-a.worse) ||
    b.delta[sheet.priority]-a.delta[sheet.priority] || (a.cost ?? Infinity)-(b.cost ?? Infinity) ||
    a.swaps.length-b.swaps.length;
  plans.sort(sort);
  const eligible = [...plans.filter(p => p.eligible), ...pairs].sort(sort);
  const best = eligible[0];
  // Compare like units only: close resistance gaps first, otherwise use the selected layer.
  const gain = (p:Plan) => best?.closed ? p.closed : p.delta[sheet.priority];
  const value = eligible.filter(p => gain(p)>0).sort((a,b) =>
    (a.cost! / gain(a)) - (b.cost! / gain(b)) || sort(a,b))[0];
  const stretch = plans.filter(p => p.over && !p.risks.length && (p.closed>0 || p.delta[sheet.priority]>0))
    .sort((a,b)=>a.cost!-b.cost!)[0];
  return { plans, best, value, stretch };
}
