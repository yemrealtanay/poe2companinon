/**
 * Player profile: one per character, kept only on the user's computer
 * (userData/profiles/<character>.json).
 *
 * It holds what the logs and the build file cannot tell: what the player is
 * aiming for, their budget and playstyle, what they wear right now (saved by
 * the user from the character panel with Ctrl+C), and the advice the companion
 * gave and what became of it. The Claude Desktop extension reads it at the
 * start of each chat and writes goals and advice back through the bridge.
 */

export const FOCUS_VALUES = ['leveling', 'mapping', 'bossing', 'economy', 'mixed'] as const;
export type Focus = (typeof FOCUS_VALUES)[number];

export const ADVICE_STATUSES = ['open', 'done', 'rejected'] as const;
export type AdviceStatus = (typeof ADVICE_STATUSES)[number];

export type Author = 'user' | 'claude';

export interface EquippedItem {
  /** Build Planner inventory id, e.g. `Ring1`. */
  slot: string;
  /** Clipboard text exactly as the game copied it. */
  text: string;
  savedAt: string;
}

export interface AdviceEntry {
  id: number;
  at: string;
  text: string;
  status: AdviceStatus;
  source: Author;
  /** Slot the advice is about, when it is about one. */
  slot?: string;
  /** Character level when the advice was given. */
  level?: number;
  /** Why it was done or rejected, in the player's or companion's words. */
  outcome?: string;
  closedAt?: string;
}

export interface PlayerProfile {
  version: 1;
  character: string;
  characterClass?: string;
  imported?: {level?:number;skills:string[];heroClass:string;league:string};
  /** Free-text goals, e.g. "Arbiter of Ash'i kes", "T15 map'lerde rahat koş". */
  goals: string[];
  focus?: Focus;
  /** e.g. "5 divine", "çok az". */
  budget?: string;
  /** e.g. "hızlı clear, ölmekten nefret ediyorum". */
  playstyle?: string;
  /** Anything else the player wants the companion to remember. */
  notes?: string;
  equipment: Record<string, EquippedItem>;
  advice: AdviceEntry[];
  nextAdviceId: number;
  updatedAt: string;
  updatedBy?: Author;
}

export interface ProfilePatch {
  goals?: string[];
  focus?: Focus | null;
  budget?: string | null;
  playstyle?: string | null;
  notes?: string | null;
}

export const LIMITS = {
  goals: 10,
  goalLength: 200,
  textLength: 500,
  notesLength: 2000,
  advice: 60,
  adviceLength: 600,
  itemText: 8000,
} as const;

const clip = (s: string, n: number): string => s.trim().slice(0, n);

export function emptyProfile(character: string, now = new Date()): PlayerProfile {
  return { version: 1, character, goals: [], equipment: {}, advice: [], nextAdviceId: 1, updatedAt: now.toISOString() };
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const str = (x: unknown): string | undefined => (typeof x === 'string' && x.trim() ? x : undefined);

/** Rebuild a profile read from disk, dropping anything malformed. */
export function normalizeProfile(raw: unknown, character: string): PlayerProfile {
  const p = emptyProfile(character);
  if (!isObj(raw)) return p;
  if(isObj(raw.imported) && Array.isArray(raw.imported.skills)){
    const m=raw.imported;
    p.imported={heroClass:str(m.heroClass)??'',league:str(m.league)??'',skills:(m.skills as unknown[]).filter((s):s is string=>typeof s==='string').slice(0,40)};
    if(typeof m.level==='number' && Number.isInteger(m.level) && m.level>=1 && m.level<=100)p.imported.level=m.level;
  }
  if (str(raw['characterClass'])) p.characterClass = str(raw['characterClass'])!;
  if (Array.isArray(raw['goals'])) p.goals = raw['goals'].filter((g): g is string => !!str(g)).map((g) => clip(g, LIMITS.goalLength)).slice(0, LIMITS.goals);
  if (FOCUS_VALUES.includes(raw['focus'] as Focus)) p.focus = raw['focus'] as Focus;
  for (const k of ['budget', 'playstyle'] as const) if (str(raw[k])) p[k] = clip(raw[k] as string, LIMITS.textLength);
  if (str(raw['notes'])) p.notes = clip(raw['notes'] as string, LIMITS.notesLength);
  if (isObj(raw['equipment'])) {
    for (const [slot, e] of Object.entries(raw['equipment'])) {
      if (!isObj(e) || !str(e['text'])) continue;
      p.equipment[slot] = { slot, text: (e['text'] as string).slice(0, LIMITS.itemText), savedAt: str(e['savedAt']) ?? p.updatedAt };
    }
  }
  let maxId = 0;
  if (Array.isArray(raw['advice'])) {
    for (const a of raw['advice']) {
      if (!isObj(a) || typeof a['id'] !== 'number' || !str(a['text'])) continue;
      const entry: AdviceEntry = {
        id: a['id'],
        at: str(a['at']) ?? p.updatedAt,
        text: clip(a['text'] as string, LIMITS.adviceLength),
        status: ADVICE_STATUSES.includes(a['status'] as AdviceStatus) ? (a['status'] as AdviceStatus) : 'open',
        source: a['source'] === 'user' ? 'user' : 'claude',
      };
      if (str(a['slot'])) entry.slot = a['slot'] as string;
      if (typeof a['level'] === 'number') entry.level = a['level'];
      if (str(a['outcome'])) entry.outcome = clip(a['outcome'] as string, LIMITS.textLength);
      if (str(a['closedAt'])) entry.closedAt = a['closedAt'] as string;
      p.advice.push(entry);
      maxId = Math.max(maxId, entry.id);
    }
  }
  p.nextAdviceId = Math.max(typeof raw['nextAdviceId'] === 'number' ? raw['nextAdviceId'] : 1, maxId + 1);
  if (str(raw['updatedAt'])) p.updatedAt = raw['updatedAt'] as string;
  if (raw['updatedBy'] === 'user' || raw['updatedBy'] === 'claude') p.updatedBy = raw['updatedBy'];
  return p;
}

function touch(p: PlayerProfile, by: Author, now: Date): void {
  p.updatedAt = now.toISOString();
  p.updatedBy = by;
}

/** Apply goal/budget/playstyle changes. `null` clears a field; missing fields stay. */
export function applyProfilePatch(p: PlayerProfile, patch: ProfilePatch, by: Author, now = new Date()): PlayerProfile {
  const next = structuredClone(p);
  if (patch.goals) {
    next.goals = [...new Set(patch.goals.map((g) => clip(g, LIMITS.goalLength)).filter(Boolean))].slice(0, LIMITS.goals);
  }
  if (patch.focus === null) delete next.focus;
  else if (patch.focus && FOCUS_VALUES.includes(patch.focus)) next.focus = patch.focus;
  for (const k of ['budget', 'playstyle'] as const) {
    const v = patch[k];
    if (v === null || (typeof v === 'string' && !v.trim())) delete next[k];
    else if (typeof v === 'string') next[k] = clip(v, LIMITS.textLength);
  }
  if (patch.notes === null || (typeof patch.notes === 'string' && !patch.notes.trim())) delete next.notes;
  else if (typeof patch.notes === 'string') next.notes = clip(patch.notes, LIMITS.notesLength);
  touch(next, by, now);
  return next;
}

export function equip(p: PlayerProfile, slot: string, text: string, now = new Date()): PlayerProfile {
  const next = structuredClone(p);
  next.equipment[slot] = { slot, text: text.slice(0, LIMITS.itemText), savedAt: now.toISOString() };
  touch(next, 'user', now);
  return next;
}

export function unequip(p: PlayerProfile, slot: string, now = new Date()): PlayerProfile {
  const next = structuredClone(p);
  delete next.equipment[slot];
  touch(next, 'user', now);
  return next;
}

/**
 * Slot a newly saved item should go to: the slot that already holds this
 * exact item, else the first empty candidate, else the first candidate.
 */
export function defaultSlot(p: PlayerProfile, candidates: string[], text: string): string | undefined {
  const same = candidates.find((s) => p.equipment[s]?.text.trim() === text.trim());
  return same ?? candidates.find((s) => !p.equipment[s]) ?? candidates[0];
}

export function addAdvice(
  p: PlayerProfile,
  a: { text: string; slot?: string; level?: number },
  by: Author,
  now = new Date(),
): { profile: PlayerProfile; entry: AdviceEntry } {
  const next = structuredClone(p);
  const entry: AdviceEntry = { id: next.nextAdviceId++, at: now.toISOString(), text: clip(a.text, LIMITS.adviceLength), status: 'open', source: by };
  if (a.slot) entry.slot = a.slot;
  if (a.level !== undefined) entry.level = a.level;
  next.advice.push(entry);
  // Keep every open item; drop the oldest closed ones first.
  while (next.advice.length > LIMITS.advice) {
    const i = next.advice.findIndex((x) => x.status !== 'open');
    next.advice.splice(i >= 0 ? i : 0, 1);
  }
  touch(next, by, now);
  return { profile: next, entry };
}

export function setAdviceStatus(
  p: PlayerProfile,
  id: number,
  status: AdviceStatus,
  by: Author,
  outcome?: string,
  now = new Date(),
): PlayerProfile | undefined {
  const next = structuredClone(p);
  const a = next.advice.find((x) => x.id === id);
  if (!a) return undefined;
  a.status = status;
  if (status === 'open') delete a.closedAt;
  else a.closedAt = now.toISOString();
  if (outcome?.trim()) a.outcome = clip(outcome, LIMITS.textLength);
  touch(next, by, now);
  return next;
}

export function removeAdvice(p: PlayerProfile, id: number, now = new Date()): PlayerProfile {
  const next = structuredClone(p);
  next.advice = next.advice.filter((x) => x.id !== id);
  touch(next, 'user', now);
  return next;
}

export const FOCUS_TR: Record<Focus, string> = {
  leveling: 'level atlama / kampanya',
  mapping: 'map / endgame clear',
  bossing: 'boss / pinnacle',
  economy: 'ekonomi / currency kasma',
  mixed: 'karışık',
};

/** True when the player has not told the companion anything yet. */
export function isProfileEmpty(p: PlayerProfile): boolean {
  return p.goals.length === 0 && !p.focus && !p.budget && !p.playstyle && !p.notes;
}
