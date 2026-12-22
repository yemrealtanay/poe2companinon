import type { Build, BuildInventorySlot } from '../buildplanner/types';
import type { ItemMod, ParsedItem } from './types';

/**
 * Rule-based "does this item fit my build?" check, no AI.
 *
 * The Build Planner file describes each slot's target item as free text
 * (`<silver>{Base}\n\n<grey>{mod lines}`). We compare the copied item with the
 * targets of the slots it could go in: same unique, same base, and how many of
 * the target's mod lines the item also has (numbers ignored for matching, then
 * compared to say whether the item rolls higher or lower).
 */

export interface SlotTarget {
  inventoryId: string;
  levels: [number, number];
  uniqueName?: string;
  base?: string;
  /** Target mod lines, markup removed, `Bonded:` prefixes stripped. */
  mods: string[];
}

export interface ModMatch {
  target: string;
  item: string;
  /** Item value minus target value, using the first number of each line (ranges use their middle). */
  delta?: number;
}

export interface SlotFit {
  inventoryId: string;
  uniqueName?: string;
  base?: string;
  sameUnique: boolean;
  sameBase: boolean;
  matches: ModMatch[];
  missing: string[];
  /** 0..1 — share of the target's mod lines the item also has. */
  score: number;
}

export type FitVerdict = 'no-build' | 'no-slot' | 'same-unique' | 'strong' | 'partial' | 'weak';

export interface ItemFit {
  verdict: FitVerdict;
  /** Inventory ids the item class can go in. */
  candidateSlots: string[];
  best?: SlotFit;
  /** Turkish one-line summary for the overlay. */
  summary: string;
}

const WEAPON_SLOTS = ['Weapon1', 'Weapon2', 'Offhand1', 'Offhand2'];
const OFFHAND_SLOTS = ['Offhand1', 'Offhand2', 'Weapon2'];

const WEAPON_CLASSES = [
  'bows', 'crossbows', 'wands', 'staves', 'sceptres', 'spears', 'flails', 'claws', 'daggers', 'quarterstaves',
  'one hand maces', 'two hand maces', 'one hand swords', 'two hand swords', 'one hand axes', 'two hand axes',
  'talismans', 'warstaves', 'traps',
];
const OFFHAND_CLASSES = ['shields', 'bucklers', 'foci', 'quivers'];

/** Build Planner inventory ids an item class may occupy. */
export function slotsForItemClass(itemClass: string | undefined): string[] {
  const c = (itemClass ?? '').trim().toLowerCase();
  if (!c) return [];
  if (WEAPON_CLASSES.includes(c)) return WEAPON_SLOTS;
  if (OFFHAND_CLASSES.includes(c)) return OFFHAND_SLOTS;
  if (c === 'body armours') return ['BodyArmour1'];
  if (c === 'helmets') return ['Helm1'];
  if (c === 'gloves') return ['Gloves1'];
  if (c === 'boots') return ['Boots1'];
  if (c === 'amulets') return ['Amulet1'];
  if (c === 'rings') return ['Ring1', 'Ring2'];
  if (c === 'belts') return ['Belt1'];
  if (c === 'charms') return ['Charm1', 'Charm2', 'Charm3'];
  if (c.endsWith('flasks')) return ['Flask1', 'Flask2'];
  return [];
}

/** Split a slot's plain text into unique name, base and mod lines. */
export function slotTarget(slot: BuildInventorySlot): SlotTarget {
  const lines = (slot.plainText ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const t: SlotTarget = { inventoryId: slot.inventoryId, levels: slot.levels, mods: [] };
  if (slot.uniqueName) {
    t.uniqueName = slot.uniqueName;
    if (lines[0] === slot.uniqueName) lines.shift();
  }
  const base = lines.shift();
  if (base) t.base = base;
  t.mods = lines.map((l) => l.replace(/^bonded:\s*/i, ''));
  return t;
}

/** Mod text with numbers and `(a-b)` ranges replaced by `#`, for matching. */
export function modKey(text: string): string {
  return text
    .replace(/\(\s*[+-]?\d+(?:\.\d+)?\s*[-–]\s*[+-]?\d+(?:\.\d+)?\s*\)/g, '#')
    .replace(/[+-]?\d+(?:\.\d+)?/g, '#')
    .replace(/[+-]#/g, '#')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** First number of a line; a `(a-b)` range counts as its middle. */
export function firstValue(text: string): number | undefined {
  const range = /\(\s*([+-]?\d+(?:\.\d+)?)\s*[-–]\s*([+-]?\d+(?:\.\d+)?)\s*\)/.exec(text);
  const plain = /[+-]?\d+(?:\.\d+)?/.exec(text);
  if (range && (!plain || range.index <= plain.index)) return (Number(range[1]) + Number(range[2])) / 2;
  return plain ? Number(plain[0]) : undefined;
}

function itemModLines(item: ParsedItem): ItemMod[] {
  // Main block first, so a target line matches the real prefix/suffix rather than a secondary line.
  return [...item.explicitMods, ...item.implicitMods, ...item.runeMods, ...item.enchantMods, ...item.secondaryMods];
}

function same(a: string | undefined, b: string | undefined): boolean {
  return !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
}

export function compareToSlot(item: ParsedItem, target: SlotTarget): SlotFit {
  const byKey = new Map<string, ItemMod[]>();
  for (const m of itemModLines(item)) {
    const k = modKey(m.text);
    const group = byKey.get(k) ?? [];
    group.push(m);
    byKey.set(k, group);
  }
  const matches: ModMatch[] = [];
  const missing: string[] = [];
  for (const line of target.mods) {
    const m = byKey.get(modKey(line))?.shift();
    if (!m) {
      missing.push(line);
      continue;
    }
    const match: ModMatch = { target: line, item: m.text };
    const tv = firstValue(line);
    const iv = firstValue(m.text);
    if (tv !== undefined && iv !== undefined) match.delta = Math.round((iv - tv) * 100) / 100;
    matches.push(match);
  }
  const sameUnique = same(item.rarity === 'Unique' ? item.name : undefined, target.uniqueName);
  const sameBase = same(item.base ?? (item.rarity === 'Magic' ? undefined : item.name), target.base);
  const score = target.mods.length > 0 ? matches.length / target.mods.length : 0;
  const fit: SlotFit = { inventoryId: target.inventoryId, sameUnique, sameBase, matches, missing, score };
  if (target.uniqueName) fit.uniqueName = target.uniqueName;
  if (target.base) fit.base = target.base;
  return fit;
}

function rank(f: SlotFit): number {
  return (f.sameUnique ? 10 : 0) + (f.sameBase ? 1 : 0) + f.score * 5;
}

const SLOT_TR: Record<string, string> = {
  Weapon1: 'Silah', Weapon2: 'Silah (2. set)', Offhand1: 'Yan el', Offhand2: 'Yan el (2. set)',
  BodyArmour1: 'Zırh', Helm1: 'Kask', Gloves1: 'Eldiven', Boots1: 'Bot', Amulet1: 'Kolye',
  Ring1: 'Yüzük 1', Ring2: 'Yüzük 2', Belt1: 'Kemer', Charm1: 'Charm', Charm2: 'Charm', Charm3: 'Charm',
  Flask1: 'Flask', Flask2: 'Flask',
};
export const slotLabel = (id: string): string => SLOT_TR[id] ?? id;

/**
 * Compare an item with the build's targets. `characterLevel` narrows the
 * targets to the slots planned for that level (all slots if none match).
 */
export function evaluateFit(item: ParsedItem, build: Build | null | undefined, characterLevel?: number): ItemFit {
  const candidateSlots = slotsForItemClass(item.itemClass);
  if (!build) return { verdict: 'no-build', candidateSlots, summary: 'Hedef build yüklü değil; uyum kontrolü yapılamadı.' };
  if (candidateSlots.length === 0) {
    return { verdict: 'no-slot', candidateSlots, summary: 'Bu eşya türü build planındaki bir slota karşılık gelmiyor.' };
  }
  let slots = build.inventorySlots.filter((s) => candidateSlots.includes(s.inventoryId));
  if (characterLevel !== undefined) {
    const atLevel = slots.filter((s) => characterLevel >= s.levels[0] && characterLevel <= s.levels[1]);
    if (atLevel.length > 0) slots = atLevel;
  }
  if (slots.length === 0) {
    return { verdict: 'no-slot', candidateSlots, summary: 'Build planında bu slot için hedef eşya yok.' };
  }
  const fits = slots.map((s) => compareToSlot(item, slotTarget(s)));
  // Break ties between otherwise equivalent targets (e.g. two rings).
  const distance = (fit: SlotFit) => fit.matches.reduce((sum, m) => {
    const value = firstValue(m.target);
    return sum + (m.delta === undefined || value === undefined ? 1 : Math.min(1, Math.abs(m.delta) / Math.max(1, Math.abs(value))));
  }, 0) / Math.max(1, fit.matches.length);
  fits.sort((a, b) => rank(b) - rank(a) || distance(a) - distance(b));
  const best = fits[0]!;
  const where = slotLabel(best.inventoryId);
  const target = best.uniqueName ?? best.base ?? 'hedef eşya';
  const n = best.matches.length;
  const total = n + best.missing.length;

  let verdict: FitVerdict;
  let summary: string;
  if (best.sameUnique) {
    verdict = 'same-unique';
    summary = `${where} için planlanan unique bu: ${target}.`;
  } else if (best.score >= 0.5 || (best.sameBase && best.score >= 0.34)) {
    verdict = 'strong';
    summary = `${where} hedefine (${target}) yakın: ${n}/${total} mod tutuyor${best.sameBase ? ', taban aynı' : ''}.`;
  } else if (n > 0 || best.sameBase) {
    verdict = 'partial';
    summary = `${where} hedefiyle (${target}) kısmen örtüşüyor: ${n}/${total} mod${best.sameBase ? ', taban aynı' : ''}.`;
  } else {
    verdict = 'weak';
    summary = `${where} hedefiyle (${target}) ortak mod yok.`;
  }
  const numeric = best.matches.filter(m => m.delta !== undefined);
  if (numeric.length) {
    const below = numeric.filter(m => m.delta! < 0).length;
    const above = numeric.filter(m => m.delta! > 0).length;
    summary += ` İlk sayısal değerler: ${below} düşük, ${numeric.length - below - above} eşit, ${above} yüksek.`;
  }
  return { verdict, candidateSlots, best, summary };
}
