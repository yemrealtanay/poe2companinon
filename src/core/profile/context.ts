import { buildAtLevel } from '../buildplanner/loader';
import type { Build } from '../buildplanner/types';
import { compareWithEquipped, type ItemComparison } from '../item/compare';
import { compareToSlot, slotLabel, slotTarget, slotsForItemClass, type SlotTarget } from '../item/fit';
import { parseItemText } from '../item/parser';
import type { ParsedItem } from '../item/types';
import { FOCUS_TR, isProfileEmpty, type AdviceEntry, type PlayerProfile } from './profile';

/**
 * Plain-JSON views of the player profile for the Claude Desktop extension and
 * the in-overlay review.
 */

const parseCache = new Map<string, ParsedItem | null>();

/** `parseItemText` with a small memo: worn items are re-read on every snapshot. */
export function parseCached(text: string): ParsedItem | null {
  const hit = parseCache.get(text);
  if (hit !== undefined) return hit;
  const parsed = parseItemText(text);
  if (parseCache.size >= 64) parseCache.delete(parseCache.keys().next().value as string);
  parseCache.set(text, parsed);
  return parsed;
}

/** Display order of equipment slots (Build Planner inventory ids). */
export const EQUIPMENT_SLOTS = [
  'Weapon1', 'Offhand1', 'Weapon2', 'Offhand2', 'Helm1', 'BodyArmour1', 'Gloves1', 'Boots1',
  'Amulet1', 'Ring1', 'Ring2', 'Belt1', 'Flask1', 'Flask2', 'Charm1', 'Charm2', 'Charm3',
];

export interface ProfileContext {
  character: string;
  /** True when the player has not set goals, focus, budget or playstyle yet. */
  empty: boolean;
  goals: string[];
  focus?: string;
  budget?: string;
  playstyle?: string;
  notes?: string;
  openAdvice: AdviceEntry[];
  /** Last closed advice (done or rejected), newest first. */
  recentAdvice: AdviceEntry[];
  equippedSlots: string[];
  updatedAt: string;
  updatedBy?: string;
  hint?: string;
}

export function profileContext(p: PlayerProfile): ProfileContext {
  const closed = p.advice.filter((a) => a.status !== 'open');
  const c: ProfileContext = {
    character: p.character,
    empty: isProfileEmpty(p),
    goals: p.goals,
    openAdvice: p.advice.filter((a) => a.status === 'open'),
    recentAdvice: closed.slice(-10).reverse(),
    equippedSlots: EQUIPMENT_SLOTS.filter((s) => p.equipment[s]).map(slotLabel),
    updatedAt: p.updatedAt,
  };
  if (p.focus) c.focus = `${p.focus} (${FOCUS_TR[p.focus]})`;
  if (p.budget) c.budget = p.budget;
  if (p.playstyle) c.playstyle = p.playstyle;
  if (p.notes) c.notes = p.notes;
  if (p.updatedBy) c.updatedBy = p.updatedBy;
  if (c.empty) {
    c.hint =
      'Oyuncu henüz hedefini söylemedi. Öneri vermeden önce kısaca sor: neyi hedefliyor (level atlama, map clear, boss, ekonomi), bütçesi ne kadar, nasıl oynamayı seviyor. Cevabı profil_guncelle ile kaydet.';
  }
  if (c.equippedSlots.length === 0) {
    const tip = 'Giyili ekipman kayıtlı değil: oyuncu karakter panelinde her eşyada Ctrl+C ve ardından ekipman kısayoluna basarak kaydedebilir.';
    c.hint = c.hint ? `${c.hint} ${tip}` : tip;
  }
  return c;
}

export interface EquipmentSlotContext {
  slot: string;
  label: string;
  equipped?: { name?: string; base?: string; rarity?: string; savedAt: string; text: string };
  target?: { unique?: string; base?: string; mods: string[] };
  /** Target mod lines the equipped item has. */
  targetMatch?: { matched: number; total: number; missing: string[]; sameBase: boolean; sameUnique: boolean };
}

function targetsAt(build: Build | undefined, level: number | undefined): Map<string, SlotTarget> {
  const out = new Map<string, SlotTarget>();
  if (!build) return out;
  const b = level ? buildAtLevel(build, level) : build;
  for (const s of b.inventorySlots) if (!out.has(s.inventoryId)) out.set(s.inventoryId, slotTarget(s));
  return out;
}

/** Equipped item vs. build target, slot by slot. */
export function equipmentContext(p: PlayerProfile, build?: Build, level?: number): EquipmentSlotContext[] {
  const targets = targetsAt(build, level);
  const slots = EQUIPMENT_SLOTS.filter((s) => p.equipment[s] || targets.has(s));
  for (const s of Object.keys(p.equipment)) if (!slots.includes(s)) slots.push(s);
  return slots.map((slot) => {
    const c: EquipmentSlotContext = { slot, label: slotLabel(slot) };
    const t = targets.get(slot);
    if (t) {
      c.target = { mods: t.mods };
      if (t.uniqueName) c.target.unique = t.uniqueName;
      if (t.base) c.target.base = t.base;
    }
    const e = p.equipment[slot];
    if (e) {
      const parsed = parseCached(e.text);
      c.equipped = { savedAt: e.savedAt, text: e.text };
      if (parsed?.name) c.equipped.name = parsed.name;
      if (parsed?.base) c.equipped.base = parsed.base;
      if (parsed?.rarity) c.equipped.rarity = parsed.rarity;
      if (parsed && t) {
        const f = compareToSlot(parsed, t);
        c.targetMatch = { matched: f.matches.length, total: t.mods.length, missing: f.missing, sameBase: f.sameBase, sameUnique: f.sameUnique };
      }
    }
    return c;
  });
}

/** Compare a new item with what is worn in each slot it can go in. */
export function compareWithProfile(item: ParsedItem, p: PlayerProfile | undefined, build?: Build, level?: number): ItemComparison[] {
  if (!p) return [];
  const targets = targetsAt(build, level);
  const out: ItemComparison[] = [];
  for (const slot of slotsForItemClass(item.itemClass)) {
    const e = p.equipment[slot];
    if (!e) continue;
    const worn = parseCached(e.text);
    if (!worn) continue;
    // A weapon in an off-hand slot (or a shield in a weapon slot) is only compared with its own kind.
    if (worn.itemClass && item.itemClass && worn.itemClass !== item.itemClass && slotsForItemClass(worn.itemClass).join() !== slotsForItemClass(item.itemClass).join()) continue;
    out.push(compareWithEquipped(item, worn, slot, targets.get(slot)));
  }
  return out;
}
