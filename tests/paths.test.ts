import { describe, expect, it } from 'vitest';
import {
  detectBuildPlannerDir,
  detectClientLogPath,
  expandEnv,
  parseLibraryFoldersVdf,
  parseRegQueryOutput,
  type PathProbe,
} from '../src/core/paths/detect';

const VDF = `"libraryfolders"
{
\t"0"
\t{
\t\t"path"\t\t"C:\\\\Program Files (x86)\\\\Steam"
\t\t"label"\t\t""
\t\t"apps"
\t\t{
\t\t\t"228980"\t\t"0"
\t\t}
\t}
\t"1"
\t{
\t\t"path"\t\t"D:\\\\SteamLibrary"
\t\t"apps"
\t\t{
\t\t\t"2694490"\t\t"55000000000"
\t\t}
\t}
}
`;

function probe(files: Record<string, string>, extra: Partial<PathProbe> = {}): PathProbe {
  const lower = new Map(Object.entries(files).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    env: { 'ProgramFiles(x86)': 'C:\\Program Files (x86)', ProgramFiles: 'C:\\Program Files', USERPROFILE: 'C:\\Users\\USER' },
    exists: async (p) => lower.has(p.toLowerCase()),
    readFile: async (p) => {
      const v = lower.get(p.toLowerCase());
      if (v === undefined) throw new Error('ENOENT');
      return v;
    },
    ...extra,
  };
}

describe('Steam libraryfolders.vdf', () => {
  it('lists libraries with PoE2 first and unescapes backslashes', () => {
    expect(parseLibraryFoldersVdf(VDF)).toEqual(['D:\\SteamLibrary', 'C:\\Program Files (x86)\\Steam']);
  });
});

describe('Client.txt detection', () => {
  it('finds Client.txt in a secondary Steam library', async () => {
    const r = await detectClientLogPath(
      probe({
        'C:\\Program Files (x86)\\Steam\\steamapps\\libraryfolders.vdf': VDF,
        'D:\\SteamLibrary\\steamapps\\common\\Path of Exile 2\\logs\\Client.txt': '',
      }),
    );
    expect(r.found).toBe('D:\\SteamLibrary\\steamapps\\common\\Path of Exile 2\\logs\\Client.txt');
  });

  it('uses the Steam path from the registry', async () => {
    const r = await detectClientLogPath(
      probe(
        { 'E:\\Steam\\steamapps\\common\\Path of Exile 2\\logs\\Client.txt': '' },
        { readRegistry: async (k, v) => (k.startsWith('HKCU') && v === 'SteamPath' ? 'e:/steam' : undefined) },
      ),
    );
    expect(r.found?.toLowerCase()).toBe('e:\\steam\\steamapps\\common\\path of exile 2\\logs\\client.txt');
  });

  it('falls back to the standalone install', async () => {
    const r = await detectClientLogPath(probe({ 'C:\\Program Files (x86)\\Grinding Gear Games\\Path of Exile 2\\logs\\Client.txt': '' }));
    expect(r.found).toContain('Grinding Gear Games');
  });

  it('returns all checked candidates when nothing is found', async () => {
    const r = await detectClientLogPath(probe({}));
    expect(r.found).toBeUndefined();
    expect(r.candidates.length).toBeGreaterThanOrEqual(3);
  });
});

describe('Build Planner folder detection', () => {
  it('prefers the Documents folder Windows reports (OneDrive redirection)', async () => {
    const r = await detectBuildPlannerDir(
      probe(
        { 'C:\\Users\\USER\\OneDrive\\Belgeler\\My Games\\Path of Exile 2\\BuildPlanner': '' },
        { documentsDir: 'C:\\Users\\USER\\OneDrive\\Belgeler' },
      ),
    );
    expect(r.found).toBe('C:\\Users\\USER\\OneDrive\\Belgeler\\My Games\\Path of Exile 2\\BuildPlanner');
  });

  it('expands the registry Personal folder and tries OneDrive', async () => {
    const p = probe(
      { 'C:\\Users\\USER\\OneDrive\\Documents\\My Games\\Path of Exile 2\\BuildPlanner': '' },
      { readRegistry: async () => '%USERPROFILE%\\OneDrive\\Documents' },
    );
    expect((await detectBuildPlannerDir(p)).found).toBe('C:\\Users\\USER\\OneDrive\\Documents\\My Games\\Path of Exile 2\\BuildPlanner');
  });

  it('suggests the default location when the folder does not exist yet', async () => {
    const r = await detectBuildPlannerDir(probe({}));
    expect(r.found).toBeUndefined();
    expect(r.candidates[0]).toBe('C:\\Users\\USER\\Documents\\My Games\\Path of Exile 2\\BuildPlanner');
  });
});

describe('helpers', () => {
  it('parses reg query output', () => {
    const out = '\r\nHKEY_CURRENT_USER\\Software\\Valve\\Steam\r\n    SteamPath    REG_SZ    c:/program files (x86)/steam\r\n\r\n';
    expect(parseRegQueryOutput(out, 'SteamPath')).toBe('c:/program files (x86)/steam');
    expect(parseRegQueryOutput(out, 'Missing')).toBeUndefined();
  });
  it('expands environment variables', () => {
    expect(expandEnv('%userprofile%\\Docs %NOPE%', { USERPROFILE: 'C:\\U' })).toBe('C:\\U\\Docs %NOPE%');
  });
});
