import { describe, expect, it } from 'vitest';
import { loadBuildFile, levelUpChanges, type Build } from '../src/core/buildplanner';
import { PriceQueue, type PriceJob } from '../src/core/market';

describe('levelUpChanges', () => {
  it('reports skills, supports and gear that start at the new level, and says nothing when the plan is flat', async () => {
    const b = await loadBuildFile('fixtures/build-planner/9sky_pob-mxtghzum_06.build');
    // The fixture swaps its skill set and gear targets at known levels.
    const early = levelUpChanges(b, 12, 13);
    expect(early.empty).toBe(false);
    expect(early.newSkills.length + early.newSupports.length + early.endedSkills.length + early.endedSupports.length).toBeGreaterThan(0);
    const gear = levelUpChanges(b, 75, 76);
    expect(gear.slots.length).toBeGreaterThan(5);
    expect(gear.slots.find((s) => s.slot === 'Belt1')?.target).toBe('Darkness Enthroned');
    expect(levelUpChanges(b, 80, 81).empty).toBe(true);
    expect(levelUpChanges(b, 5, 6).empty).toBe(true);
  });

  it('counts passives that come and go and supports added to a skill that stays', () => {
    const build: Build = {
      name: 't',
      passives: [
        { id: 'a', levels: [1, 100], weaponSet: 0 },
        { id: 'b', levels: [10, 100], weaponSet: 0 },
        { id: 'c', levels: [1, 9], weaponSet: 0 },
      ],
      skills: [{ id: 's1', name: 'Frost Bomb', levels: [1, 100], supports: [{ id: 'x', name: 'Ice Bite', levels: [1, 100] }, { id: 'y', name: 'Fork', levels: [10, 100] }] }],
      inventorySlots: [],
    };
    const c = levelUpChanges(build, 9, 10);
    expect(c).toMatchObject({ passivesAdded: 1, passivesRemoved: 1, newSkills: [], endedSkills: [] });
    expect(c.newSupports).toEqual([{ skill: 'Frost Bomb', support: 'Fork' }]);
    expect(levelUpChanges(build, 10, 11).empty).toBe(true);
  });
});

describe('PriceQueue', () => {
  const job = (id: number, auto: boolean, log: string[], gate?: Promise<void>): PriceJob => ({
    id,
    auto,
    run: async () => {
      log.push(`run ${id}`);
      await gate;
    },
    cancel: () => log.push(`cancel ${id}`),
  });

  it('runs one at a time, newest waiting job first, and drops older automatic ones', async () => {
    const log: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const q = new PriceQueue();
    q.add(job(1, true, log, gate)); // starts at once and holds the queue
    q.add(job(2, true, log));
    q.add(job(3, false, log)); // a click: never dropped
    q.add(job(4, true, log));
    expect(q.dropAuto(4)).toBe(1); // job 2
    expect(log).toEqual(['run 1', 'cancel 2']);
    release();
    await new Promise((r) => setTimeout(r, 10));
    expect(log).toEqual(['run 1', 'cancel 2', 'run 4', 'run 3']);
    expect(q.size).toBe(0);
  });

  it('keeps going after a job throws', async () => {
    const q = new PriceQueue();
    const log: string[] = [];
    q.add({ id: 1, auto: false, run: async () => { throw new Error('x'); }, cancel: () => undefined });
    q.add(job(2, false, log));
    await new Promise((r) => setTimeout(r, 10));
    expect(log).toEqual(['run 2']);
  });
});
