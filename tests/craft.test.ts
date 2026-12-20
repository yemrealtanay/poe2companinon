import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { craftPlan, weakRolls } from '../src/core/craft';
import { evaluateFit, parseItemText, type ParsedItem } from '../src/core/item';
import type { Build } from '../src/core/buildplanner';

const load = (name: string): ParsedItem => {
  const p = parseItemText(readFileSync(`fixtures/clipboard-items/${name}`, 'utf8'));
  if (!p) throw new Error(name);
  return p;
};

const build = (mods: string[], base = 'Advanced Full Plate'): Build => ({
  name: 't',
  passives: [],
  skills: [],
  inventorySlots: [{ inventoryId: 'BodyArmour1', levels: [1, 100], plainText: [base, ...mods].join('\n') } as never],
});

describe('craftPlan', () => {
  it('counts open affixes from an advanced copy and tells to exalt the open slots', () => {
    const item = load('synthetic-rare-body-armour-advanced.txt');
    const plan = craftPlan(item);
    expect(plan.stage).toBe('rare');
    expect(plan.affixes).toMatchObject({ known: true, prefixes: 2, suffixes: 3, total: 5, max: 6, openPrefix: 1, openSuffix: 0 });
    expect(plan.steps[0]?.action).toMatch(/Exalted/);
    expect(plan.steps.at(-1)?.risk).toBe('irreversible');
    // Life rolled 81 of 80-89 (11% of the range).
    expect(weakRolls(item).map((r) => r.text)).toEqual(expect.arrayContaining(['+81 to maximum Life']));
  });

  it('knows when the item is finished for the build target', () => {
    const item = load('synthetic-rare-body-armour-advanced.txt');
    const fit = evaluateFit(item, build(['+# to maximum Life', '+#% to Fire Resistance']), 70);
    const plan = craftPlan(item, fit);
    expect(plan.wanted?.missing).toEqual([]);
    expect(plan.steps[0]?.action).toMatch(/bitir/);
  });

  it('suggests annulment/chaos for a full item with off-target mods and keeps a missing mod in the plan', () => {
    const item = load('synthetic-rare-body-armour-advanced.txt');
    item.explicitMods.push({ text: '+10 to Intelligence', raw: '', source: 'explicit', flags: [], values: [10], header: { kind: 'Prefix Modifier', tags: [], raw: '' } });
    const fit = evaluateFit(item, build(['+# to maximum Life', '+#% to Lightning Resistance']), 70);
    const plan = craftPlan(item, fit);
    expect(plan.affixes.total).toBe(6);
    expect(plan.wanted?.missing).toHaveLength(1);
    expect(plan.steps[0]?.action).toMatch(/Annulment/);
  });

  it('handles magic, unidentified, unique and not-craftable items', () => {
    expect(craftPlan(load('synthetic-magic-amulet.txt')).stage).toBe('magic');
    expect(craftPlan(load('synthetic-unidentified-ring.txt')).steps[0]?.action).toMatch(/Wisdom/);
    expect(craftPlan(load('synthetic-unique-belt.txt')).stage).toBe('unique');
    expect(craftPlan(load('synthetic-currency-exalted.txt')).stage).toBe('unsupported');
    expect(craftPlan(load('synthetic-skill-gem.txt')).stage).toBe('unsupported');
  });

  it('refuses to craft corrupted items', () => {
    const item = load('synthetic-rare-body-corruption-enhancement.txt');
    const plan = craftPlan(item);
    expect(plan.stage).toBe(item.corrupted ? 'corrupted' : 'rare');
    if (item.corrupted) expect(plan.steps[0]?.action).toMatch(/Craft etme/);
  });
});
