import { compareToSlot, modKey, slotLabel, type SlotTarget } from './fit';
import type { ItemMod, ParsedItem } from './types';

/**
 * Rough, rule-based "is the new item better than what I wear?" check, no AI.
 *
 * Mod lines are matched by their text with numbers removed (`modKey`) and
 * summed per key; base defences and weapon damage come from the item's
 * properties. When the build has a target for the slot, how many of the
 * target's mod lines each item has decides first. It cannot weigh one stat
 * against another (life vs. resistance): that is left to the companion.
 */

export interface StatDiff {
  /** Readable line, from the new item when it has it, else the equipped one. */
  text: string;
  item?: number;
  equipped?: number;
  /** item − equipped, in the stat's own unit. */
  delta?: number;
}

export type CompareVerdict = 'same' | 'upgrade' | 'downgrade' | 'sidegrade';

export interface ItemComparison {
  slot: string;
  slotLabel: string;
  equippedName: string;
  verdict: CompareVerdict;
  /** Shared stats where the new item rolls higher / lower. */
  better: StatDiff[];
  worse: StatDiff[];
  /** Mod lines only one of the two has. */
  onlyItem: string[];
  onlyEquipped: string[];
  /** Target mod lines each item has, when the build has a target for the slot. */
  target?: { name: string; item: number; equipped: number; total: number };
  /** Turkish one-line summary. */
  summary: string;
}

/** Properties compared as numbers; `lower` = smaller is better. */
const PROPERTIES: Record<string, { lower?: boolean }> = {
  armour: {},
  'evasion rating': {},
  'energy shield': {},
  spirit: {},
  'block chance': {},
  'physical damage': {},
  'elemental damage': {},
  'fire damage': {},
  'cold damage': {},
  'lightning damage': {},
  'chaos damage': {},
  'critical hit chance': {},
  'attacks per second': {},
  'reload time': { lower: true },
};

/** Sum of the numbers in a property value; `a-b` counts as its middle. */
export function propertyValue(value: string | undefined): number | undefined {
  if (!value) return undefined;
  let total = 0;
  let found = false;
  for (const m of value.matchAll(/(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?/g)) {
    const a = Number(m[1]);
    total += m[2] !== undefined ? (a + Number(m[2])) / 2 : a;
    found = true;
  }
  return found ? Math.round(total * 100) / 100 : undefined;
}

interface Stat {
  text: string;
  value?: number;
  lower?: boolean;
}

/** Comparable stats of an item: properties plus every mod line, summed by key. */
export function itemStats(item: ParsedItem): Map<string, Stat> {
  const out = new Map<string, Stat>();
  for (const p of item.properties) {
    const key = p.name.trim().toLowerCase();
    const rule = PROPERTIES[key];
    const v = propertyValue(p.value);
    if (!rule || v === undefined) continue;
    out.set(`prop:${key}`, { text: `${p.name}: ${p.value}`, value: v, ...(rule.lower && { lower: true }) });
  }
  const mods: ItemMod[] = [...item.implicitMods, ...item.explicitMods, ...item.runeMods, ...item.enchantMods, ...item.secondaryMods];
  for (const m of mods) {
    const key = `mod:${modKey(m.text)}`;
    const v = modValue(m);
    const prev = out.get(key);
    if (prev) {
      if (v !== undefined) prev.value = (prev.value ?? 0) + v;
      continue;
    }
    const stat: Stat = { text: m.text };
    if (v !== undefined) stat.value = v;
    out.set(key, stat);
  }
  return out;
}

/** "Adds 5 to 10" counts as its middle; otherwise the first number. */
function modValue(m: ItemMod): number | undefined {
  if (m.values.length === 0) return undefined;
  if (/^adds\s/i.test(m.text) && m.values.length >= 2) return (m.values[0]! + m.values[1]!) / 2;
  return m.values[0];
}

const round = (n: number): number => Math.round(n * 100) / 100;

function displayName(item: ParsedItem): string {
  return item.name ?? item.base ?? '?';
}

/**
 * Compare a new item with the one worn in `slot`. `target` is the build's
 * target for that slot, when there is one.
 */
export function compareWithEquipped(item: ParsedItem, equipped: ParsedItem, slot: string, target?: SlotTarget): ItemComparison {
  const label = slotLabel(slot);
  const equippedName = displayName(equipped);
  const base: Omit<ItemComparison, 'verdict' | 'summary'> = {
    slot,
    slotLabel: label,
    equippedName,
    better: [],
    worse: [],
    onlyItem: [],
    onlyEquipped: [],
  };
  if (item.raw.trim() === equipped.raw.trim()) {
    return { ...base, verdict: 'same', summary: `${label} slotunda zaten bu eşya giyili.` };
  }

  const a = itemStats(item);
  const b = itemStats(equipped);
  for (const [key, sa] of a) {
    const sb = b.get(key);
    if (!sb) {
      if (key.startsWith('mod:')) base.onlyItem.push(sa.text);
      continue;
    }
    if (sa.value === undefined || sb.value === undefined || sa.value === sb.value) continue;
    const delta = round(sa.value - sb.value);
    const diff: StatDiff = { text: sa.text, item: round(sa.value), equipped: round(sb.value), delta };
    const higherIsBetter = !sa.lower;
    if (delta > 0 === higherIsBetter) base.better.push(diff);
    else base.worse.push(diff);
  }
  for (const [key, sb] of b) if (!a.has(key) && key.startsWith('mod:')) base.onlyEquipped.push(sb.text);

  if (target && target.mods.length > 0) {
    base.target = {
      name: target.uniqueName ?? target.base ?? 'hedef',
      item: compareToSlot(item, target).matches.length,
      equipped: compareToSlot(equipped, target).matches.length,
      total: target.mods.length,
    };
  }

  const verdict = decide(base);
  return { ...base, verdict, summary: summarize(base, verdict) };
}

function decide(c: Omit<ItemComparison, 'verdict' | 'summary'>): CompareVerdict {
  if (c.target && c.target.item !== c.target.equipped) return c.target.item > c.target.equipped ? 'upgrade' : 'downgrade';
  const plus = c.better.length + c.onlyItem.length;
  const minus = c.worse.length + c.onlyEquipped.length;
  if (plus > 0 && minus === 0) return 'upgrade';
  if (minus > 0 && plus === 0) return 'downgrade';
  return 'sidegrade';
}

function summarize(c: Omit<ItemComparison, 'verdict' | 'summary'>, verdict: CompareVerdict): string {
  const who = `Giyili ${c.slotLabel} (${c.equippedName})`;
  const target = c.target ? ` Hedef modlar: bu eşya ${c.target.item}/${c.target.total}, giyili ${c.target.equipped}/${c.target.total}.` : '';
  const counts = `${c.better.length} stat daha yüksek, ${c.worse.length} daha düşük; yalnız bu eşyada ${c.onlyItem.length}, yalnız giyilide ${c.onlyEquipped.length} mod.`;
  const head =
    verdict === 'upgrade'
      ? `${who} yerine daha iyi görünüyor.`
      : verdict === 'downgrade'
        ? `${who} daha iyi görünüyor.`
        : `${who} ile artı ve eksileri var.`;
  return `${head}${target} ${counts}`;
}
