import { mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BuildParseError,
  buildAtLevel,
  gemNameFromId,
  listBuildFiles,
  loadBuildFile,
  normalizeLevelInterval,
  parseBuild,
  stripMarkup,
} from '../src/core/buildplanner';

const dir = join(__dirname, '..', 'fixtures', 'build-planner');
const f01 = join(dir, '9sky_pob-mxqei3tg_01.build');
const f06 = join(dir, '9sky_pob-mxtghzum_06.build');

describe('Build Planner loader', () => {
  it('loads the levelling build (01)', async () => {
    const b = await loadBuildFile(f01);
    expect(b.name).toBe('Witchhunter · PoB 01 - 1');
    expect(b.ascendancy).toBe('Mercenary2');
    expect(b.author).toBeTruthy();
    expect(b.link).toBeUndefined(); // empty string in the file
    expect(b.passives).toHaveLength(96);
    expect(b.passives[0]).toEqual({ id: 'grenades6', levels: [1, 100], weaponSet: 0 });
    expect(b.skills).toHaveLength(13);
    expect(b.skills[0]).toMatchObject({ name: 'Bastion of Light', levels: [1, 100], supports: [] });
    const explosive = b.skills.find((s) => s.id.endsWith('SkillGemExplosiveShot'));
    expect(explosive?.supports).toHaveLength(3);
    expect(b.inventorySlots).toHaveLength(15);
    expect(b.inventorySlots.filter((s) => s.uniqueName).map((s) => s.uniqueName)).toContain("Obern's Bastion");
  });

  it('loads the mapping build (06) with level ranges', async () => {
    const b = await loadBuildFile(f06);
    expect(b.description).toContain('seviye 76–100');
    expect(b.passives).toHaveLength(121);
    expect(b.skills).toHaveLength(31);
    const permafrost = b.skills[0]!;
    expect(permafrost).toMatchObject({ name: 'Permafrost Bolts', levels: [1, 12] });
    expect(permafrost.supports.map((s) => s.name)).toEqual(['Ice Bite', 'Primal Armament']);
    const belt = b.inventorySlots.find((s) => s.inventoryId === 'Belt1')!;
    expect(belt.uniqueName).toBe('Darkness Enthroned');
    expect(belt.plainText).toMatch(/^Darkness Enthroned\nFine Belt\n\nHas \(1-3\) Charm Slot/);
    expect(belt.plainText).not.toMatch(/[<>{}]/);
  });

  it('filters a build to one character level', async () => {
    const b = await loadBuildFile(f06);
    const at10 = buildAtLevel(b, 10);
    const at80 = buildAtLevel(b, 80);
    expect(at10.skills.some((s) => s.name === 'Permafrost Bolts')).toBe(true);
    expect(at80.skills.some((s) => s.name === 'Permafrost Bolts')).toBe(false);
    expect(at80.skills.every((s) => s.levels[0] <= 80 && s.levels[1] >= 80)).toBe(true);
  });

  it('tolerates a UTF-8 BOM', () => {
    const text = readFileSync(f01, 'utf8');
    expect(parseBuild('\uFEFF' + text).name).toBe(parseBuild(text).name);
  });

  it('accepts both string and object forms of passives and skills', () => {
    const b = parseBuild(
      JSON.stringify({
        name: 'Mixed',
        passives: ['strength89', { id: 'dexterity1', level_interval: 30, weapon_set: 2, additional_text: 'swap' }],
        skills: [
          'Metadata/Items/Gems/SkillGemHeraldOfAsh',
          {
            id: 'Metadata/Items/Gems/SkillGemExplosiveShot',
            level_interval: [40, 10],
            support_skills: ['Metadata/Items/Gems/SupportGemPierce', { id: 'Metadata/Items/Gems/SupportGemFork', level_interval: [20, 30] }],
          },
        ],
      }),
    );
    expect(b.passives).toEqual([
      { id: 'strength89', levels: [1, 100], weaponSet: 0 },
      { id: 'dexterity1', levels: [30, 30], weaponSet: 2, additionalText: 'swap' },
    ]);
    expect(b.skills[0]).toEqual({ id: 'Metadata/Items/Gems/SkillGemHeraldOfAsh', name: 'Herald of Ash', levels: [1, 100], supports: [] });
    expect(b.skills[1]!.levels).toEqual([10, 40]);
    expect(b.skills[1]!.supports).toEqual([
      { id: 'Metadata/Items/Gems/SupportGemPierce', name: 'Pierce', levels: [10, 40] },
      { id: 'Metadata/Items/Gems/SupportGemFork', name: 'Fork', levels: [20, 30] },
    ]);
    expect(b.inventorySlots).toEqual([]);
  });

  it('rejects invalid files with a clear error', () => {
    expect(() => parseBuild('not json', 'x.build')).toThrow(BuildParseError);
    expect(() => parseBuild('[]')).toThrow(/not a JSON object/);
    expect(() => parseBuild('{}')).toThrow(/no "name"/);
  });

  it('lists build files newest first', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'bp-'));
    try {
      writeFileSync(join(tmp, 'a.build'), '{"name":"a"}');
      writeFileSync(join(tmp, 'b.build'), '{"name":"b"}');
      writeFileSync(join(tmp, 'notes.txt'), 'x');
      utimesSync(join(tmp, 'a.build'), new Date(2026, 0, 1), new Date(2026, 0, 1));
      const files = await listBuildFiles(tmp);
      expect(files.map((f) => f.fileName)).toEqual(['b.build', 'a.build']);
      expect(await listBuildFiles(join(tmp, 'missing'))).toEqual([]);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('helpers', () => {
  it('normalizes level intervals', () => {
    expect(normalizeLevelInterval(undefined)).toEqual([1, 100]);
    expect(normalizeLevelInterval(5)).toEqual([5, 5]);
    expect(normalizeLevelInterval([60, 20])).toEqual([20, 60]);
  });
  it('derives gem names', () => {
    expect(gemNameFromId('Metadata/Items/Gem/SkillGemPermafrostBolts')).toBe('Permafrost Bolts');
    expect(gemNameFromId('Metadata/Items/Gems/SupportGemIceBite')).toBe('Ice Bite');
  });
  it('strips nested markup', () => {
    expect(stripMarkup('<gold>{A}\n<grey>{b <red>{c}}')).toBe('A\nb c');
  });
});
