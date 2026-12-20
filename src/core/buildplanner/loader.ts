import { promises as fsp } from 'node:fs';
import { basename, join } from 'node:path';
import type {
  Build,
  BuildInventorySlot,
  BuildPassive,
  BuildSkill,
  BuildSupport,
  LevelRange,
  RawBuild,
  RawBuildInventorySlot,
  RawBuildPassive,
  RawBuildSkill,
  RawBuildSupport,
  RawLevelInterval,
} from './types';

export class BuildParseError extends Error {
  constructor(message: string, readonly source?: string) {
    super(source ? `${message} (${source})` : message);
    this.name = 'BuildParseError';
  }
}

const FULL_RANGE: LevelRange = [1, 100];
const SMALL_WORDS = new Set(['Of', 'The', 'And', 'To', 'In', 'On', 'For', 'With']);

export function normalizeLevelInterval(v: RawLevelInterval | undefined): LevelRange {
  if (v === undefined || v === null) return [...FULL_RANGE];
  if (typeof v === 'number') return [v, v];
  if (Array.isArray(v)) {
    const nums = (v as unknown[]).filter((x): x is number => typeof x === 'number');
    if (nums.length >= 2) return nums[0]! <= nums[1]! ? [nums[0]!, nums[1]!] : [nums[1]!, nums[0]!];
    if (nums.length === 1) return [nums[0]!, nums[0]!];
  }
  return [...FULL_RANGE];
}

/** Remove the game's colour markup: `<silver>{Bombard Crossbow}` → `Bombard Crossbow`. */
export function stripMarkup(text: string): string {
  let prev: string;
  let s = text;
  do {
    prev = s;
    s = s.replace(/<[a-zA-Z]+>\{([^{}]*)\}/g, '$1');
  } while (s !== prev);
  return s;
}

/**
 * Readable name from a gem path:
 * `Metadata/Items/Gems/SupportGemIceBite` → `Ice Bite`,
 * `Metadata/Items/Gem/SkillGemPermafrostBolts` → `Permafrost Bolts`.
 */
export function gemNameFromId(id: string): string {
  const last = id.split('/').pop() ?? id;
  const stripped = last.replace(/^(SkillGem|SupportGem|Gem)/, '') || last;
  return stripped
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([a-zA-Z])(\d)/g, '$1 $2')
    .trim()
    .split(' ')
    .map((w, i) => (i > 0 && SMALL_WORDS.has(w) ? w.toLowerCase() : w))
    .join(' ');
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

function normalizePassive(p: RawBuildPassive): BuildPassive | null {
  if (typeof p === 'string') return { id: p, levels: [...FULL_RANGE], weaponSet: 0 };
  if (!p || typeof p !== 'object' || typeof p.id !== 'string') return null;
  const out: BuildPassive = {
    id: p.id,
    levels: normalizeLevelInterval(p.level_interval),
    weaponSet: typeof p.weapon_set === 'number' ? p.weapon_set : 0,
  };
  const t = str(p.additional_text);
  if (t) out.additionalText = t;
  return out;
}

function normalizeSupport(s: RawBuildSupport, parentLevels: LevelRange): BuildSupport | null {
  if (typeof s === 'string') return { id: s, name: gemNameFromId(s), levels: [...parentLevels] };
  if (!s || typeof s !== 'object' || typeof s.id !== 'string') return null;
  const out: BuildSupport = {
    id: s.id,
    name: gemNameFromId(s.id),
    levels: s.level_interval === undefined ? [...parentLevels] : normalizeLevelInterval(s.level_interval),
  };
  const t = str(s.additional_text);
  if (t) out.additionalText = t;
  return out;
}

function normalizeSkill(s: RawBuildSkill): BuildSkill | null {
  if (typeof s === 'string') return { id: s, name: gemNameFromId(s), levels: [...FULL_RANGE], supports: [] };
  if (!s || typeof s !== 'object' || typeof s.id !== 'string') return null;
  const levels = normalizeLevelInterval(s.level_interval);
  const supports = Array.isArray(s.support_skills)
    ? s.support_skills.map((x) => normalizeSupport(x, levels)).filter((x): x is BuildSupport => x !== null)
    : [];
  const out: BuildSkill = { id: s.id, name: gemNameFromId(s.id), levels, supports };
  const t = str(s.additional_text);
  if (t) out.additionalText = t;
  return out;
}

function normalizeSlot(s: RawBuildInventorySlot): BuildInventorySlot | null {
  if (!s || typeof s !== 'object' || typeof s.inventory_id !== 'string') return null;
  const out: BuildInventorySlot = {
    inventoryId: s.inventory_id,
    slotX: typeof s.slot_x === 'number' ? s.slot_x : 0,
    slotY: typeof s.slot_y === 'number' ? s.slot_y : 0,
    levels: normalizeLevelInterval(s.level_interval),
  };
  const u = str(s.unique_name);
  if (u) out.uniqueName = u;
  const t = str(s.additional_text);
  if (t) {
    out.additionalText = t;
    out.plainText = stripMarkup(t);
  }
  return out;
}

/** Validate and normalise an already-parsed JSON value. */
export function normalizeBuild(raw: unknown, source?: string): Build {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new BuildParseError('Build file is not a JSON object', source);
  }
  const r = raw as RawBuild;
  if (typeof r.name !== 'string') throw new BuildParseError('Build file has no "name"', source);
  const build: Build = {
    name: r.name,
    passives: Array.isArray(r.passives)
      ? r.passives.map(normalizePassive).filter((x): x is BuildPassive => x !== null)
      : [],
    skills: Array.isArray(r.skills) ? r.skills.map(normalizeSkill).filter((x): x is BuildSkill => x !== null) : [],
    inventorySlots: Array.isArray(r.inventory_slots)
      ? r.inventory_slots.map(normalizeSlot).filter((x): x is BuildInventorySlot => x !== null)
      : [],
  };
  for (const key of ['author', 'link', 'description', 'ascendancy'] as const) {
    const v = str(r[key]);
    if (v) build[key] = v;
  }
  return build;
}

/** Parse `.build` file text. Tolerates a UTF-8 BOM. */
export function parseBuild(text: string, source?: string): Build {
  const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  let json: unknown;
  try {
    json = JSON.parse(clean);
  } catch (err) {
    throw new BuildParseError(`Invalid JSON: ${(err as Error).message}`, source);
  }
  return normalizeBuild(json, source);
}

export async function loadBuildFile(path: string): Promise<Build> {
  const text = await fsp.readFile(path, 'utf8');
  return parseBuild(text, path);
}

export interface BuildFileInfo {
  path: string;
  fileName: string;
  modifiedAt: Date;
}

/** List `*.build` files in a Build Planner folder, newest first. Missing folder → empty list. */
export async function listBuildFiles(dir: string): Promise<BuildFileInfo[]> {
  let names: string[];
  try {
    names = await fsp.readdir(dir);
  } catch {
    return [];
  }
  const out: BuildFileInfo[] = [];
  for (const name of names) {
    if (!name.toLowerCase().endsWith('.build')) continue;
    const path = join(dir, name);
    try {
      const st = await fsp.stat(path);
      if (st.isFile()) out.push({ path, fileName: basename(path), modifiedAt: st.mtime });
    } catch {
      // ignore files that vanish while listing
    }
  }
  return out.sort((a, b) => b.modifiedAt.getTime() - a.modifiedAt.getTime());
}

/** Skills/passives/slots that apply at a given character level. */
export function buildAtLevel(build: Build, level: number): Build {
  const inRange = (r: LevelRange) => level >= r[0] && level <= r[1];
  return {
    ...build,
    passives: build.passives.filter((p) => inRange(p.levels)),
    skills: build.skills
      .filter((s) => inRange(s.levels))
      .map((s) => ({ ...s, supports: s.supports.filter((x) => inRange(x.levels)) })),
    inventorySlots: build.inventorySlots.filter((s) => inRange(s.levels)),
  };
}
