import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { reviewInput } from '../src/core/ai/context';
import { initialGameState } from '../src/core/clientlog';
import { loadBuildFile } from '../src/core/buildplanner';
import { compareWithEquipped, evaluateFit, parseItemText, propertyValue } from '../src/core/item';
import {
  addAdvice,
  applyProfilePatch,
  compareWithProfile,
  defaultSlot,
  emptyProfile,
  equip,
  equipmentContext,
  LIMITS,
  normalizeProfile,
  profileContext,
  ProfileStore,
  setAdviceStatus,
} from '../src/core/profile';

// Items are SYNTHETIC (fixtures/clipboard-items); builds are real Build Planner files.
const text = (name: string) => readFileSync(join(__dirname, '..', 'fixtures', 'clipboard-items', name), 'utf8');
const item = (name: string) => parseItemText(text(name))!;
const build = (name: string) => loadBuildFile(join(__dirname, '..', 'fixtures', 'build-planner', name));
const NOW = new Date('2026-12-20T12:00:00Z');

const RING_A = `Item Class: Rings
Rarity: Rare
Storm Loop
Ruby Ring
--------
Item Level: 80
--------
+25% to Fire Resistance (implicit)
--------
+60 to maximum Life
+30% to Cold Resistance
+20% to Lightning Resistance
`;
const RING_B = RING_A.replace('Storm Loop', 'Doom Coil').replace('+60 to maximum Life', '+75 to maximum Life').replace('+20% to Lightning', '+35% to Lightning');

describe('player profile (pure)', () => {
  it('applies goal/budget patches, trims, dedupes and clears with null', () => {
    let p = emptyProfile('Aiculiccius', NOW);
    p = applyProfilePatch(p, { goals: ['Arbiter kes', ' Arbiter kes ', 'T15 map', ''], focus: 'bossing', budget: '5 divine' }, 'claude', NOW);
    expect(p).toMatchObject({ goals: ['Arbiter kes', 'T15 map'], focus: 'bossing', budget: '5 divine', updatedBy: 'claude' });
    p = applyProfilePatch(p, { budget: null, playstyle: 'hızlı clear' }, 'user', NOW);
    expect(p.budget).toBeUndefined();
    expect(p.goals).toHaveLength(2);
    expect(p.playstyle).toBe('hızlı clear');
    const many = applyProfilePatch(p, { goals: Array.from({ length: 20 }, (_, i) => `g${i}`) }, 'user', NOW);
    expect(many.goals).toHaveLength(LIMITS.goals);
  });

  it('puts a second ring in the free ring slot and keeps an already saved item where it is', () => {
    let p = emptyProfile('X', NOW);
    expect(defaultSlot(p, ['Ring1', 'Ring2'], RING_A)).toBe('Ring1');
    p = equip(p, 'Ring1', RING_A, NOW);
    expect(defaultSlot(p, ['Ring1', 'Ring2'], RING_B)).toBe('Ring2');
    expect(defaultSlot(p, ['Ring1', 'Ring2'], RING_A)).toBe('Ring1');
    p = equip(p, 'Ring2', RING_B, NOW);
    expect(defaultSlot(p, ['Ring1', 'Ring2'], 'something else')).toBe('Ring1');
  });

  it('tracks advice: add, close with an outcome, and drop the oldest closed first when full', () => {
    let p = emptyProfile('X', NOW);
    const r = addAdvice(p, { text: 'Yüzük 2’yi fire res’li biriyle değiştir', slot: 'Ring2', level: 85 }, 'claude', NOW);
    p = r.profile;
    expect(r.entry).toMatchObject({ id: 1, status: 'open', source: 'claude', slot: 'Ring2', level: 85 });
    p = setAdviceStatus(p, 1, 'rejected', 'user', 'bütçe yok', NOW)!;
    expect(p.advice[0]).toMatchObject({ status: 'rejected', outcome: 'bütçe yok', closedAt: NOW.toISOString() });
    expect(setAdviceStatus(p, 99, 'done', 'user')).toBeUndefined();
    for (let i = 0; i < LIMITS.advice; i++) p = addAdvice(p, { text: `öneri ${i}` }, 'claude', NOW).profile;
    expect(p.advice).toHaveLength(LIMITS.advice);
    expect(p.advice.find((a) => a.id === 1)).toBeUndefined();
    expect(p.advice.every((a) => a.status === 'open')).toBe(true);
    expect(p.nextAdviceId).toBe(LIMITS.advice + 2);
  });

  it('rebuilds a profile from disk and drops malformed parts', () => {
    const p = normalizeProfile(
      {
        goals: ['ok', 3, ''],
        focus: 'nope',
        budget: 'az',
        equipment: { Ring1: { text: RING_A, savedAt: 'x' }, Ring2: { text: 5 } },
        advice: [{ id: 7, text: 'a', status: 'weird' }, { text: 'no id' }],
        nextAdviceId: 2,
      },
      'X',
    );
    expect(p.goals).toEqual(['ok']);
    expect(p.focus).toBeUndefined();
    expect(Object.keys(p.equipment)).toEqual(['Ring1']);
    expect(p.advice).toEqual([expect.objectContaining({ id: 7, status: 'open', source: 'claude' })]);
    expect(p.nextAdviceId).toBe(8);
    expect(normalizeProfile('garbage', 'Y')).toMatchObject({ character: 'Y', goals: [], advice: [] });
  });

  it('tells the companion to ask for goals and to save gear when the profile is empty', () => {
    const c = profileContext(emptyProfile('X', NOW));
    expect(c.empty).toBe(true);
    expect(c.hint).toMatch(/profil_guncelle/);
    expect(c.hint).toMatch(/Ctrl\+C/);
  });
});

describe('profile store', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'profiles-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('saves one file per character and remembers the last character', async () => {
    const store = new ProfileStore(dir);
    expect(await store.lastCharacter()).toBeUndefined();
    const p = applyProfilePatch(emptyProfile('Aiculiccius', NOW), { goals: ['Arbiter kes'] }, 'claude', NOW);
    await Promise.all([store.save(p), store.setLastCharacter('Aiculiccius')]);
    expect((await store.load('Aiculiccius')).goals).toEqual(['Arbiter kes']);
    expect(await store.lastCharacter()).toBe('Aiculiccius');
    expect((await store.load('Someone')).goals).toEqual([]);
    expect(ProfileStore.fileName('../evil\\name')).toBe('___evil_name.json');
    await store.remove('Aiculiccius');
    expect((await store.load('Aiculiccius')).goals).toEqual([]);
  });
});

describe('compare with the worn item', () => {
  it('reads property values, averaging damage ranges', () => {
    expect(propertyValue('1201 (augmented)')).toBe(1201);
    expect(propertyValue('21-36')).toBe(28.5);
    expect(propertyValue('5-10, 20-30')).toBe(32.5);
    expect(propertyValue(undefined)).toBeUndefined();
  });

  it('finds an upgrade when the new ring rolls higher on the same stats', () => {
    const c = compareWithEquipped(parseItemText(RING_B)!, parseItemText(RING_A)!, 'Ring1');
    expect(c.verdict).toBe('upgrade');
    expect(c.better.map((d) => d.delta).sort()).toEqual([15, 15]);
    expect(c.worse).toEqual([]);
    expect(c.summary).toContain('Yüzük 1');
    expect(compareWithEquipped(parseItemText(RING_A)!, parseItemText(RING_A)!, 'Ring1').verdict).toBe('same');
    expect(compareWithEquipped(parseItemText(RING_A)!, parseItemText(RING_B)!, 'Ring1').verdict).toBe('downgrade');
  });

  it('sums rune and explicit resistances and reports what each armour has alone', () => {
    const coat = item('synthetic-rare-body-corruption-enhancement.txt');
    const plate = item('synthetic-rare-body-armour-advanced.txt');
    const c = compareWithEquipped(coat, plate, 'BodyArmour1');
    const fire = c.worse.find((d) => /Fire Resistance/.test(d.text));
    expect(fire).toMatchObject({ item: 27, equipped: 68, delta: -41 });
    expect(c.onlyItem).toContain('+53 to Spirit');
    expect(c.onlyEquipped).toContain('+81 to maximum Life');
    expect(c.verdict).toBe('sidegrade');
  });

  it('compares a new item with the worn one in each slot of its kind, using the build target', async () => {
    const b = await build('9sky_pob-mxqei3tg_01.build');
    let p = emptyProfile('X', NOW);
    p = equip(p, 'Ring1', RING_A, NOW);
    p = equip(p, 'BodyArmour1', text('synthetic-rare-body-armour-advanced.txt'), NOW);
    const rings = compareWithProfile(parseItemText(RING_B)!, p, b, 85);
    expect(rings.map((r) => r.slot)).toEqual(['Ring1']);
    expect(rings[0]!.target?.total).toBeGreaterThan(0);
    expect(compareWithProfile(item('synthetic-rare-crossbow.txt'), p, b, 85)).toEqual([]);

    const slots = equipmentContext(p, b, 85);
    const body = slots.find((s) => s.slot === 'BodyArmour1')!;
    expect(body.equipped).toMatchObject({ name: 'Hate Shell', base: 'Advanced Full Plate' });
    expect(body.target).toBeDefined();
    expect(body.targetMatch!.total).toBe(body.target!.mods.length);
    expect(slots.find((s) => s.slot === 'Weapon1')?.equipped).toBeUndefined();

    const coat = item('synthetic-rare-body-corruption-enhancement.txt');
    const input = reviewInput({
      league: 'Standard',
      state: { ...initialGameState(), level: 85 },
      build: b,
      item: coat,
      capturedAt: NOW,
      fit: evaluateFit(coat, b, 85),
      vsEquipped: compareWithProfile(coat, p, b, 85),
      player: profileContext(applyProfilePatch(p, { goals: ['Arbiter kes'] }, 'user', NOW)),
    });
    expect(input.vsEquipped?.[0]?.equippedName).toBe('Hate Shell');
    expect(input.player?.goals).toEqual(['Arbiter kes']);
    expect(input.player).not.toHaveProperty('recentAdvice');
  });
});

describe('ProfileStore write coalescing', () => {
  it('lets the last of several quick saves win and resolves every caller', async () => {
    const { mkdtemp, readFile, readdir } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const store = new ProfileStore(await mkdtemp(join(tmpdir(), 'poe2-prof-')));
    const base = emptyProfile('Exile', NOW);
    const saves = [1, 2, 3, 4, 5].map((n) => store.save({ ...base, goals: [`g${n}`] }));
    await Promise.all(saves);
    const onDisk = JSON.parse(await readFile(store.pathFor('Exile'), 'utf8')) as { goals: string[] };
    expect(onDisk.goals).toEqual(['g5']);
    expect((await readdir(store.dir)).filter((f) => f.endsWith('.tmp'))).toEqual([]);
    await store.save({ ...base, goals: ['later'] });
    expect((await store.load('Exile')).goals).toEqual(['later']);
  });
});
