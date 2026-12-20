import { win32 } from 'node:path';

/**
 * Locating Client.txt and the Build Planner folder on Windows.
 * All OS access is injected so the logic is testable on any platform.
 */

export const POE2_STEAM_APP_ID = '2694490';
const GAME_DIR = 'Path of Exile 2';

export interface PathProbe {
  env: Record<string, string | undefined>;
  exists(path: string): Promise<boolean>;
  readFile(path: string): Promise<string>;
  /** `reg query <key> /v <value>` result, or undefined. */
  readRegistry?(key: string, value: string): Promise<string | undefined>;
  /** Electron `app.getPath('documents')` (resolves OneDrive/known-folder redirection). */
  documentsDir?: string;
}

export interface DetectResult {
  /** First candidate that exists, if any. */
  found?: string;
  /** Every place that was checked, in order — shown to the user. */
  candidates: string[];
}

/** Library paths from Steam's `libraryfolders.vdf`, libraries that contain PoE2 first. */
export function parseLibraryFoldersVdf(text: string): string[] {
  const withGame: string[] = [];
  const others: string[] = [];
  // Split into library blocks: each has a "path" and optional "apps" block.
  const blockRe = /"path"\s+"((?:[^"\\]|\\.)*)"([\s\S]*?)(?="path"|$)/g;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(text))) {
    const path = m[1]!.replace(/\\\\/g, '\\');
    const rest = m[2] ?? '';
    const appsBlock = /"apps"\s*\{([^}]*)\}/.exec(rest)?.[1] ?? '';
    const hasGame = new RegExp(`"${POE2_STEAM_APP_ID}"`).test(appsBlock);
    (hasGame ? withGame : others).push(path);
  }
  return [...new Set([...withGame, ...others])];
}

/** Parse the value from `reg query` output: `    SteamPath    REG_SZ    c:/program files (x86)/steam`. */
export function parseRegQueryOutput(output: string, value: string): string | undefined {
  for (const line of output.split(/\r?\n/)) {
    const m = /^\s*(.+?)\s{2,}(REG_\w+)\s{2,}(.*)$/.exec(line);
    if (m && m[1]!.toLowerCase() === value.toLowerCase()) return m[3]!.trim();
  }
  return undefined;
}

/** Expand `%VAR%` with the given environment (case-insensitive names). */
export function expandEnv(s: string, env: Record<string, string | undefined>): string {
  const lower = new Map(Object.entries(env).map(([k, v]) => [k.toLowerCase(), v]));
  return s.replace(/%([^%]+)%/g, (all, name: string) => lower.get(name.toLowerCase()) ?? all);
}

function winPath(p: string): string {
  return win32.normalize(p.replace(/\//g, '\\'));
}

async function steamRoots(probe: PathProbe): Promise<string[]> {
  const roots: string[] = [];
  if (probe.readRegistry) {
    const hkcu = await probe.readRegistry('HKCU\\Software\\Valve\\Steam', 'SteamPath');
    if (hkcu) roots.push(winPath(hkcu));
    const hklm = await probe.readRegistry('HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam', 'InstallPath');
    if (hklm) roots.push(winPath(hklm));
  }
  const pf86 = probe.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)';
  const pf = probe.env['ProgramFiles'] ?? 'C:\\Program Files';
  roots.push(win32.join(pf86, 'Steam'), win32.join(pf, 'Steam'));
  return dedupe(roots);
}

/** Client.txt candidates: Steam libraries (from libraryfolders.vdf), then standalone installs. */
export async function detectClientLogPath(probe: PathProbe): Promise<DetectResult> {
  const candidates: string[] = [];
  for (const root of await steamRoots(probe)) {
    const vdf = win32.join(root, 'steamapps', 'libraryfolders.vdf');
    let libraries = [root];
    if (await probe.exists(vdf)) {
      try {
        libraries = [...parseLibraryFoldersVdf(await probe.readFile(vdf)), root];
      } catch {
        // unreadable vdf: fall back to the root library
      }
    }
    for (const lib of libraries) candidates.push(win32.join(winPath(lib), 'steamapps', 'common', GAME_DIR, 'logs', 'Client.txt'));
  }
  const pf86 = probe.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)';
  const pf = probe.env['ProgramFiles'] ?? 'C:\\Program Files';
  for (const base of [pf86, pf]) candidates.push(win32.join(base, 'Grinding Gear Games', GAME_DIR, 'logs', 'Client.txt'));

  const unique = dedupe(candidates);
  for (const c of unique) if (await probe.exists(c)) return { found: c, candidates: unique };
  return { candidates: unique };
}

/**
 * Real Documents folder candidates. Documents may be redirected to OneDrive
 * (and localised, e.g. `OneDrive\Belgeler`), so prefer what Windows reports.
 */
export async function documentsCandidates(probe: PathProbe): Promise<string[]> {
  const out: string[] = [];
  if (probe.documentsDir) out.push(probe.documentsDir);
  if (probe.readRegistry) {
    const personal = await probe.readRegistry(
      'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders',
      'Personal',
    );
    if (personal) out.push(expandEnv(personal, probe.env));
  }
  const oneDrive = probe.env['OneDrive'] ?? probe.env['OneDriveConsumer'];
  if (oneDrive) out.push(win32.join(oneDrive, 'Documents'), win32.join(oneDrive, 'Belgeler'));
  const profile = probe.env['USERPROFILE'];
  if (profile) out.push(win32.join(profile, 'Documents'));
  return dedupe(out.map(winPath));
}

export async function detectBuildPlannerDir(probe: PathProbe): Promise<DetectResult> {
  const candidates = (await documentsCandidates(probe)).map((d) => win32.join(d, 'My Games', GAME_DIR, 'BuildPlanner'));
  for (const c of candidates) if (await probe.exists(c)) return { found: c, candidates };
  return { candidates };
}

function dedupe(paths: string[]): string[] {
  const seen = new Set<string>();
  return paths.filter((p) => {
    const k = p.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
