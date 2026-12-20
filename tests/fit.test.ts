import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadBuildFile } from '../src/core/buildplanner';
import { evaluateFit, firstValue, modKey, parseItemText, slotsForItemClass, slotTarget } from '../src/core/item';

// Items are SYNTHETIC (fixtures/clipboard-items); builds are real Build Planner files.
const item = (name: string) => parseItemText(readFileSync(join(__dirname, '..', 'fixtures', 'clipboard-items', name), 'utf8'))!;
const build = (name: string) => loadBuildFile(join(__dirname, '..', 'fixtures', 'build-planner', name));

describe('build fit (rule-based)', () => {
  it('maps item classes to Build Planner slots', () => {
    expect(slotsForItemClass('Crossbows')).toContain('Weapon1');
    expect(slotsForItemClass('Rings')).toEqual(['Ring1', 'Ring2']);
    expect(slotsForItemClass('Life Flasks')).toContain('Flask1');
    expect(slotsForItemClass('Stackable Currency')).toEqual([]);
  });

  it('normalises mod lines and ranges for matching', () => {
    expect(modKey('Leeches 8.12% of Physical Damage as Life')).toBe(modKey('Leeches 7% of Physical Damage as Life'));
    expect(modKey('(60-100)% increased Energy Shield')).toBe(modKey('80% increased Energy Shield'));
    expect(modKey('+5 to Level of all Projectile Skills')).toBe('# to level of all projectile skills');
    expect(firstValue('(60-100)% increased Energy Shield')).toBe(80);
    expect(firstValue('Adds 21 to 36 Physical Damage')).toBe(21);
  });

  it('splits a slot target into base and mods', async () => {
    const b = await build('9sky_pob-mxqei3tg_01.build');
    const t = slotTarget(b.inventorySlots.find((s) => s.inventoryId === 'Weapon1')!);
    expect(t.base).toBe('Bombard Crossbow');
    expect(t.mods[0]).toBe('5% increased maximum Life');
    expect(t.mods).toHaveLength(8);
    const helm = slotTarget(b.inventorySlots.find((s) => s.inventoryId === 'Helm1')!);
    expect(helm).toMatchObject({ uniqueName: 'Corona of the Red Sun', base: 'Warrior Greathelm' });
  });

  it('finds a rare weapon close to the weapon target', async () => {
    const fit = evaluateFit(item('synthetic-rare-crossbow.txt'), await build('9sky_pob-mxqei3tg_01.build'), 85);
    expect(fit.verdict).toBe('strong');
    expect(fit.best).toMatchObject({ inventoryId: 'Weapon1', sameBase: true });
    expect(fit.best!.matches.map((m) => m.target)).toContain('+4 to Level of all Projectile Skills');
    expect(fit.best!.matches.find((m) => m.target.startsWith('+4'))!.delta).toBe(1);
    expect(fit.summary).toMatch(/Silah/);
  });

  it('recognises the planned unique', async () => {
    const fit = evaluateFit(item('synthetic-unique-belt.txt'), await build('9sky_pob-mxtghzum_06.build'), 85);
    expect(fit.verdict).toBe('same-unique');
    expect(fit.best?.inventoryId).toBe('Belt1');
  });

  it('reports no build and no slot', async () => {
    expect(evaluateFit(item('synthetic-rare-crossbow.txt'), null).verdict).toBe('no-build');
    const fit = evaluateFit(item('synthetic-currency-exalted.txt'), await build('9sky_pob-mxtghzum_06.build'));
    expect(fit.verdict).toBe('no-slot');
  });
});
