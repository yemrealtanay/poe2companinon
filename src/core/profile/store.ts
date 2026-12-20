import { promises as fsp } from 'node:fs';
import { join } from 'node:path';
import { emptyProfile, normalizeProfile, type PlayerProfile } from './profile';

/**
 * Profiles on disk: `<dir>/<character>.json`, plus `<dir>/index.json` that
 * remembers the last character seen (the log names the character only on
 * level-up and death, so the app may start without knowing it).
 */
interface PendingWrite {
  data: unknown;
  waiters: { resolve: () => void; reject: (err: unknown) => void }[];
}

export class ProfileStore {
  private writes: Promise<void> = Promise.resolve();
  /** Writes waiting their turn, per file: a newer save replaces the data of one that has not started. */
  private pending = new Map<string, PendingWrite>();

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

  /** Writes are queued so two quick saves never interleave; saves of one file that pile up share one write. */
  save(profile: PlayerProfile): Promise<void> {
    return this.queueWrite(this.pathFor(profile.character), profile);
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
    return this.queueWrite(join(this.dir, 'index.json'), { lastCharacter: character });
  }

  private queueWrite(file: string, data: unknown): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const waiting = this.pending.get(file);
      if (waiting) {
        waiting.data = data;
        waiting.waiters.push({ resolve, reject });
        return;
      }
      const entry: PendingWrite = { data, waiters: [{ resolve, reject }] };
      this.pending.set(file, entry);
      this.writes = this.writes.then(async () => {
        this.pending.delete(file);
        try {
          await this.write(file, entry.data);
          for (const w of entry.waiters) w.resolve();
        } catch (err) {
          for (const w of entry.waiters) w.reject(err);
        }
      });
    });
  }

  private async write(file: string, data: unknown): Promise<void> {
    await fsp.mkdir(this.dir, { recursive: true });
    const tmp = `${file}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
    await fsp.rename(tmp, file);
  }
}
