import { win32 } from 'node:path';
import { documentsCandidates } from '../core/paths/detect';
import { selectedLeague } from '../shared/leagues';
import { execFile } from 'node:child_process';
import { promises as fsp } from 'node:fs';
import { app } from 'electron';
import {
  detectBuildPlannerDir,
  detectClientLogPath,
  parseRegQueryOutput,
  type DetectResult,
  type PathProbe,
} from '../core/paths/detect';

/** Read one registry value with `reg query` (Windows only). */
function readRegistry(key: string, value: string): Promise<string | undefined> {
  if (process.platform !== 'win32') return Promise.resolve(undefined);
  return new Promise((resolve) => {
    execFile('reg', ['query', key, '/v', value], { windowsHide: true, timeout: 3000 }, (err, stdout) => {
      if (err) return resolve(undefined);
      resolve(parseRegQueryOutput(stdout, value));
    });
  });
}

export function createProbe(): PathProbe {
  let documentsDir: string | undefined;
  try {
    // Uses the Windows known-folder API, so OneDrive redirection is resolved.
    documentsDir = app.getPath('documents');
  } catch {
    documentsDir = undefined;
  }
  const probe: PathProbe = {
    env: process.env,
    exists: async (p) => {
      try {
        await fsp.access(p);
        return true;
      } catch {
        return false;
      }
    },
    readFile: (p) => fsp.readFile(p, 'utf8'),
    readRegistry,
  };
  if (documentsDir) probe.documentsDir = documentsDir;
  return probe;
}

export async function detectAll(): Promise<{ clientLog: DetectResult; buildPlanner: DetectResult }> {
  const probe = createProbe();
  const [clientLog, buildPlanner] = await Promise.all([detectClientLogPath(probe), detectBuildPlannerDir(probe)]);
  return { clientLog, buildPlanner };
}

let leaguePaths: string[] | undefined;
export async function gameLeague():Promise<string|undefined> {
  const probe=createProbe();
  leaguePaths ??= (await documentsCandidates(probe)).map(d=>win32.join(d,'My Games','Path of Exile 2','poe2_production_Config.ini'));
  for (const file of leaguePaths) {
    try {
      const league=selectedLeague(await probe.readFile(file));
      if(league) return league;
    } catch { /* game may be installed under another Documents path */ }
  }
  return undefined;
}
