import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseItemText, parseModHeader } from '../src/core/item';

// NOTE: these fixtures are SYNTHETIC (hand-written). See fixtures/clipboard-items/README.md.
const dir = join(__dirname, '..', 'fixtures', 'clipboard-items');
const load = (name: string) => {
  const item = parseItemText(readFileSync(join(dir, name), 'utf8'));
  if (!item) throw new Error(`not parsed: ${name}`);
  return item;
};

describe('clipboard item parser (provisional, synthetic samples)', () => {
  it('parses every sample file', () => {
    const files = readdirSync(dir).filter((f) => f.endsWith('.txt'));
    expect(files.length).toBeGreaterThanOrEqual(8);
    for (const f of files) expect(parseItemText(readFileSync(join(dir, f), 'utf8')), f).not.toBeNull();
  });

  it('parses a rare weapon', () => {
    const it = load('synthetic-rare-crossbow.txt');
    expect(it).toMatchObject({
      provisional: true,
      advanced: false,
      itemClass: 'Crossbows',
      rarity: 'Rare',
      name: 'Havoc Core',
      base: 'Bombard Crossbow',
      itemLevel: 81,
      quality: 20,
      requirements: { level: 79, str: 152, dex: 52 },
      sockets: { raw: 'S S', count: 2 },
      corrupted: true,
      unidentified: false,
    });
    expect(it.properties).toContainEqual({ name: 'Physical Damage', value: '85-298', augmented: true });
    expect(it.properties).toContainEqual({ name: 'Attacks per Second', value: '1.65', augmented: false });
    expect(it.implicitMods.map((m) => m.text)).toEqual(['Grenade Skills Fire an additional Projectile']);
    expect(it.runeMods[0]).toMatchObject({ text: '30% increased Physical Damage', source: 'rune', values: [30] });
    expect(it.explicitMods).toHaveLength(6);
    expect(it.explicitMods[2]).toMatchObject({ text: 'Adds 21 to 36 Physical Damage', values: [21, 36], source: 'explicit' });
    expect(it.explicitMods[5]).toMatchObject({ text: '12% increased Attack Speed', flags: ['fractured'] });
  });

  it('parses an advanced (Ctrl+Alt+C) copy with mod headers and ranges', () => {
    const it = load('synthetic-rare-body-armour-advanced.txt');
    expect(it.advanced).toBe(true);
    expect(it.requirements).toEqual({ level: 65, str: 121 });
    expect(it.sockets?.count).toBe(3);
    expect(it.runeMods).toHaveLength(2);
    expect(it.explicitMods).toHaveLength(5);
    expect(it.explicitMods[1]).toMatchObject({
      text: '+81 to maximum Life',
      values: [81],
      ranges: [[80, 89]],
      header: { kind: 'Prefix', name: 'Hale', tier: 4, tags: ['Life'] },
    });
    expect(it.explicitMods[0]!.text).toBe('92% increased Armour');
    expect(it.note).toBe('~price 2 divine');
  });

  it('parses a unique with flavour text', () => {
    const it = load('synthetic-unique-belt.txt');
    expect(it).toMatchObject({ rarity: 'Unique', name: 'Darkness Enthroned', base: 'Fine Belt', itemLevel: 78 });
    expect(it.requirements.level).toBe(50);
    expect(it.implicitMods).toHaveLength(1);
    expect(it.explicitMods).toHaveLength(3);
    expect(it.explicitMods[0]!.values).toEqual([0.27]);
    expect(it.flavourText).toContain('Shrouded in shadow');
    expect(it.sockets?.count).toBe(1);
  });

  it('parses an unidentified rare', () => {
    const it = load('synthetic-unidentified-ring.txt');
    expect(it).toMatchObject({ unidentified: true, name: 'Sapphire Ring', base: 'Sapphire Ring', explicitMods: [] });
    expect(it.implicitMods[0]?.text).toBe('+25% to Cold Resistance');
  });

  it('keeps a magic item name without guessing the base', () => {
    const it = load('synthetic-magic-amulet.txt');
    expect(it.name).toBe('Vigorous Amber Amulet of the Wind');
    expect(it.base).toBeUndefined();
    expect(it.explicitMods.map((m) => m.text)).toEqual(['+52 to maximum Life', '+18 to Dexterity']);
  });

  it('parses currency stack size and keeps descriptions', () => {
    const it = load('synthetic-currency-exalted.txt');
    expect(it).toMatchObject({ rarity: 'Currency', base: 'Exalted Orb', stackSize: { current: 7, max: 5000 } });
    expect(it.explicitMods).toEqual([]);
    expect(it.otherSections.length).toBe(2);
  });

  it('parses a skill gem', () => {
    const it = load('synthetic-skill-gem.txt');
    expect(it).toMatchObject({ rarity: 'Gem', name: 'Explosive Shot', quality: 12 });
    expect(it.properties[0]).toEqual({ name: 'Crossbow, Projectile, AoE, Fire, Ammunition', augmented: false });
    expect(it.properties).toContainEqual({ name: 'Level', value: '15', augmented: false });
    expect(it.requirements).toEqual({ level: 66, str: 98, dex: 48 });
  });

  it('parses a waystone', () => {
    const it = load('synthetic-waystone.txt');
    expect(it).toMatchObject({ itemClass: 'Waystones', base: 'Waystone (Tier 15)', corrupted: true, itemLevel: 79 });
    expect(it.properties).toContainEqual({ name: 'Waystone Tier', value: '15', augmented: false });
    expect(it.explicitMods).toHaveLength(4);
  });

  it('handles CRLF and PoE1-style requirement blocks', () => {
    const text = [
      'Item Class: Rings',
      'Rarity: Rare',
      'Storm Loop',
      'Ruby Ring',
      '--------',
      'Requirements:',
      'Level: 52',
      'Int: 30 (unmet)',
      '--------',
      'Item Level: 70',
      '--------',
      '+30% to Fire Resistance',
    ].join('\r\n');
    const it = parseItemText(text)!;
    expect(it.requirements).toEqual({ level: 52, int: 30 });
    expect(it.explicitMods[0]?.text).toBe('+30% to Fire Resistance');
  });

  it('rejects non-item clipboard text', () => {
    expect(parseItemText('hello world')).toBeNull();
    expect(parseItemText('')).toBeNull();
  });

  it('parses advanced mod headers', () => {
    expect(parseModHeader('{ Suffix Modifier "of the Volcano" (Tier: 2) — Elemental, Fire, Resistance }')).toMatchObject({
      kind: 'Suffix',
      name: 'of the Volcano',
      tier: 2,
      tags: ['Elemental', 'Fire', 'Resistance'],
    });
    expect(parseModHeader('{ Implicit Modifier }')).toMatchObject({ kind: 'Implicit', tags: [] });
    expect(parseModHeader('not a header')).toBeUndefined();
  });
});

describe('mod line notes', () => {
  it('strips the "— Unscalable Value" note so the line matches build targets', () => {
    const it = parseItemText(
      [
        'Item Class: Gloves',
        'Rarity: Unique',
        "Leopold's Applause",
        'Embroidered Gloves',
        '--------',
        'Item Level: 80',
        '--------',
        '86% increased Energy Shield',
        '-50% to Elemental Resistances — Unscalable Value',
        '10% increased Rarity of Items found (fractured)',
      ].join('\n'),
    )!;
    expect(it.explicitMods[1]).toMatchObject({
      text: '-50% to Elemental Resistances',
      flags: ['unscalable value'],
      values: [-50],
    });
    expect(it.explicitMods[2]).toMatchObject({ text: '10% increased Rarity of Items found', flags: ['fractured'] });
  });
});

describe('several unannotated mod sections', () => {
  it('keeps the whole prefix/suffix block when a corruption line comes first', () => {
    const it = load('synthetic-rare-body-corruption-enhancement.txt');
    expect(it.explicitMods.map((m) => m.text)).toEqual([
      '+233 to Evasion Rating',
      '92% increased Evasion Rating',
      '+53 to Spirit',
      '+27% to Fire Resistance',
      '+14% to Cold Resistance',
      '+18 to Dexterity',
    ]);
    expect(it.secondaryMods).toEqual([expect.objectContaining({ text: '20% increased Evasion Rating', source: 'secondary' })]);
    expect(it.corrupted).toBe(true);
    expect(it.otherSections).toEqual([]);
  });

  it('uses Prefix/Suffix headers of an advanced copy to find the main block', () => {
    const it = parseItemText(
      [
        'Item Class: Rings',
        'Rarity: Rare',
        'Doom Loop',
        'Ruby Ring',
        '--------',
        'Item Level: 80',
        '--------',
        '+20% to Fire Resistance (implicit)',
        '--------',
        '15% increased Rarity of Items found',
        'Adds 1 to 3 Physical Damage to Attacks',
        '--------',
        '{ Prefix Modifier "Hale" (Tier: 4) — Life }',
        '+81(80-89) to maximum Life',
        '{ Suffix Modifier "of the Kiln" (Tier: 3) — Elemental, Fire, Resistance }',
        '+30(26-30)% to Fire Resistance',
      ].join('\n'),
    )!;
    expect(it.explicitMods.map((m) => m.text)).toEqual(['+81 to maximum Life', '+30% to Fire Resistance']);
    expect(it.secondaryMods.map((m) => m.text)).toEqual(['15% increased Rarity of Items found', 'Adds 1 to 3 Physical Damage to Attacks']);
    expect(it.implicitMods).toHaveLength(1);
  });

  it('separates unique lore text from mods even when lengths tie', () => {
    const it = parseItemText(
      [
        'Item Class: Rings',
        'Rarity: Unique',
        'Test Band',
        'Gold Ring',
        '--------',
        'Item Level: 70',
        '--------',
        '+30 to Strength',
        'Cannot be Frozen',
        '--------',
        'Old as the hills',
        'and twice as cold',
      ].join('\n'),
    )!;
    expect(it.explicitMods.map((m) => m.text)).toEqual(['+30 to Strength', 'Cannot be Frozen']);
    expect(it.flavourText).toBe('Old as the hills\nand twice as cold');
  });
});
