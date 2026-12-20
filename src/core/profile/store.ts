import { promises as fsp } from 'node:fs';
import { join } from 'node:path';
import { emptyProfile, normalizeProfile, type PlayerProfile } from './profile';

/**
 * Profiles on disk: `<dir>/<character>.json`, plus `<dir>/index.json` that
 * remembers the last character seen (the log names the character only on
 * level-up and death, so the app may start without knowing it).
 */
export class ProfileStore {
  private writes: Promise<void> = Promise.resolve();

  constructor(readonly dir: string) {}

  /** File name for a character; names are letters and underscores in game, anything else is replaced. */
  static fileName(character: string): string {
    const safe = character.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64) || '_';
    return `${safe}.json`;
  }

  pathFor(character: string): string {
    return join(this.dir, ProfileStore.fileName(character));
  }

  async load(character: string): Promise<PlayerProfile> {
    try {
      const raw = JSON.parse(await fsp.readFile(this.pathFor(character), 'utf8')) as unknown;
      return normalizeProfile(raw, character);
    } catch {
      return emptyProfile(character);
    }
  }

  /** Writes are queued so two quick saves never interleave. */
  save(profile: PlayerProfile): Promise<void> {
    const run = this.writes.then(() => this.write(this.pathFor(profile.character), profile));
    this.writes = run.catch(() => undefined);
    return run;
  }

  async remove(character: string): Promise<void> {
    await this.writes;
    await fsp.rm(this.pathFor(character), { force: true });
  }

  async lastCharacter(): Promise<string | undefined> {
    try {
      const raw = JSON.parse(await fsp.readFile(join(this.dir, 'index.json'), 'utf8')) as { lastCharacter?: unknown };
      return typeof raw.lastCharacter === 'string' && raw.lastCharacter ? raw.lastCharacter : undefined;
    } catch {
      return undefined;
    }
  }

  setLastCharacter(character: string): Promise<void> {
    const run = this.writes.then(() => this.write(join(this.dir, 'index.json'), { lastCharacter: character }));
    this.writes = run.catch(() => undefined);
    return run;
  }

  private async write(file: string, data: unknown): Promise<void> {
    await fsp.mkdir(this.dir, { recursive: true });
    const tmp = `${file}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
    await fsp.rename(tmp, file);
  }
}
