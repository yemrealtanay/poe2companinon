import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { lastLevel } from '../src/core/clientlog/history';
import { parseClientLogLine, reduceGameState, initialGameState } from '../src/core/clientlog';
import { campaign } from '../src/shared/campaign';

const prefix = '2026/12/22 11:15:02 1556203 3ef23181 [INFO Client 12280] ';
it('recovers only the named character across a read boundary', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'companion-'));
  try {
    const path = join(dir, 'Client.txt');
    const up = (name: string, level: number) => prefix + ': '+name+' (Witchhunter) is now level '+level+'\r\n';
    await writeFile(path, up('Mine',88)+up('Mine',89)+up('Other',92)+'x\n'.repeat(131011));
    expect((await lastLevel(path,'mine'))?.level).toBe(89);
    expect(await lastLevel(path,'Unknown')).toBeUndefined();
  } finally {
    await rm(dir,{recursive:true});
  }
});

it('shows the entered area and clears it when the next map loads', () => {
  const entered = parseClientLogLine(prefix+': You have entered Freythorn.')!;
  const state = reduceGameState(initialGameState(), entered);
  expect(campaign(state.zoneName)).toBeTruthy();
  const next = parseClientLogLine(prefix+'Generating level 80 area "IncursionTemple" with seed 12')!;
  expect(reduceGameState(state,next).zoneName).toBeUndefined();
});
