import { buildAtLevel } from './loader';
import type { Build } from './types';

/**
 * What the Build Planner plan changes between two levels, for the level-up
 * reminder. Pure rule-based comparison; no AI.
 */
export interface LevelUpChanges {
  fromLevel: number;
  toLevel: number;
  /** Skills that become active, with the supports planned for them. */
  newSkills: { name: string; supports: string[] }[];
  /** Skills whose planned level range ends. */
  endedSkills: string[];
  /** Supports added to a skill that was already active. */
  newSupports: { skill: string; support: string }[];
  endedSupports: { skill: string; support: string }[];
  /** Number of passive points the plan adds / drops. */
  passivesAdded: number;
  passivesRemoved: number;
  /** Equipment slots whose planned item changes. */
  slots: { slot: string; target: string }[];
  /** True when nothing in the plan changes. */
  empty: boolean;
}

function multiset(ids: string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const id of ids) m.set(id, (m.get(id) ?? 0) + 1);
  return m;
}

/** Number of items in `a` that `b` does not have (multiset difference). */
function surplus(a: Map<string, number>, b: Map<string, number>): number {
  let n = 0;
  for (const [id, c] of a) n += Math.max(0, c - (b.get(id) ?? 0));
  return n;
}

function slotSignature(b: Build): Map<string, string> {
  const out = new Map<string, string[]>();
  for (const s of b.inventorySlots) {
    const lines = (s.plainText ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
    const target = s.uniqueName ?? lines[0] ?? '';
    const list = out.get(s.inventoryId) ?? [];
    list.push(target);
    out.set(s.inventoryId, list);
  }
  return new Map([...out].map(([k, v]) => [k, v.slice().sort().join(' + ')]));
}

export function levelUpChanges(build: Build, fromLevel: number, toLevel: number): LevelUpChanges {
  const a = buildAtLevel(build, fromLevel);
  const b = buildAtLevel(build, toLevel);
  const out: LevelUpChanges = {
    fromLevel,
    toLevel,
    newSkills: [],
    endedSkills: [],
    newSupports: [],
    endedSupports: [],
    passivesAdded: 0,
    passivesRemoved: 0,
    slots: [],
    empty: true,
  };

  const skillsA = new Map(a.skills.map((s) => [s.id, s]));
  const skillsB = new Map(b.skills.map((s) => [s.id, s]));
  for (const [id, s] of skillsB) {
    const before = skillsA.get(id);
    if (!before) {
      out.newSkills.push({ name: s.name, supports: s.supports.map((x) => x.name) });
      continue;
    }
    const had = new Set(before.supports.map((x) => x.id));
    const has = new Set(s.supports.map((x) => x.id));
    for (const x of s.supports) if (!had.has(x.id)) out.newSupports.push({ skill: s.name, support: x.name });
    for (const x of before.supports) if (!has.has(x.id)) out.endedSupports.push({ skill: s.name, support: x.name });
  }
  for (const [id, s] of skillsA) if (!skillsB.has(id)) out.endedSkills.push(s.name);

  const pa = multiset(a.passives.map((p) => p.id));
  const pb = multiset(b.passives.map((p) => p.id));
  out.passivesAdded = surplus(pb, pa);
  out.passivesRemoved = surplus(pa, pb);

  const sa = slotSignature(a);
  const sb = slotSignature(b);
  for (const [slot, sig] of sb) {
    if (sa.get(slot) !== sig && sig) out.slots.push({ slot, target: sig });
  }

  out.empty =
    out.newSkills.length + out.endedSkills.length + out.newSupports.length + out.endedSupports.length + out.passivesAdded + out.passivesRemoved + out.slots.length === 0;
  return out;
}
