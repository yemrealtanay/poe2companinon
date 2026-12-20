import { promises as fsp } from 'node:fs';
import { dirname } from 'node:path';

/** Persisted app settings (userData/settings.json). Never committed; never sent anywhere. */
export interface Settings {
  version: 1;
  /** Full path to Client.txt. Empty = auto-detect. */
  clientLogPath: string;
  /** Build Planner folder. Empty = auto-detect. */
  buildPlannerDir: string;
  /** League name used for prices, e.g. `Standard`. */
  league: string;
  overlay: {
    /** Global hotkey (Electron accelerator) that shows/hides the overlay. */
    hotkey: string;
    clickThrough: boolean;
    opacity: number;
  };
  /** Optional contact added to the User-Agent of market requests (GGG asks for one). Empty by default. */
  networkContact: string;
  /** Claude API key encrypted with Electron safeStorage (base64). Never stored in plain text. */
  apiKeyEncrypted?: string;
}

/** What the renderer may see: no secret material at all. */
export type PublicSettings = Omit<Settings, 'apiKeyEncrypted'> & { hasApiKey: boolean; secretStorageAvailable: boolean };

export type SettingsPatch = Partial<Omit<Settings, 'version' | 'apiKeyEncrypted' | 'overlay'>> & {
  overlay?: Partial<Settings['overlay']>;
};

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  clientLogPath: '',
  buildPlannerDir: '',
  league: 'Standard',
  overlay: { hotkey: 'CommandOrControl+Shift+Space', clickThrough: false, opacity: 0.92 },
  networkContact: '',
};

/** Encryption backend: Electron safeStorage in the app, a fake in tests. */
export interface SecretCodec {
  isAvailable(): boolean;
  encrypt(plain: string): Buffer;
  decrypt(data: Buffer): string;
}

export class SecretStorageUnavailableError extends Error {
  constructor() {
    super('OS secret storage (safeStorage) is not available; the API key cannot be stored safely.');
    this.name = 'SecretStorageUnavailableError';
  }
}

function merge(base: Settings, raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Settings>;
  const s: Settings = {
    ...base,
    overlay: { ...base.overlay },
  };
  if (typeof r.clientLogPath === 'string') s.clientLogPath = r.clientLogPath;
  if (typeof r.buildPlannerDir === 'string') s.buildPlannerDir = r.buildPlannerDir;
  if (typeof r.league === 'string' && r.league) s.league = r.league;
  if (typeof r.networkContact === 'string') s.networkContact = r.networkContact;
  if (typeof r.apiKeyEncrypted === 'string' && r.apiKeyEncrypted) s.apiKeyEncrypted = r.apiKeyEncrypted;
  const o = r.overlay as Partial<Settings['overlay']> | undefined;
  if (o && typeof o === 'object') {
    if (typeof o.hotkey === 'string' && o.hotkey) s.overlay.hotkey = o.hotkey;
    if (typeof o.clickThrough === 'boolean') s.overlay.clickThrough = o.clickThrough;
    if (typeof o.opacity === 'number' && o.opacity >= 0.2 && o.opacity <= 1) s.overlay.opacity = o.opacity;
  }
  return s;
}

export class SettingsStore {
  private current: Settings = merge(DEFAULT_SETTINGS, {});

  constructor(
    readonly filePath: string,
    private readonly codec: SecretCodec,
  ) {}

  async load(): Promise<Settings> {
    try {
      const text = await fsp.readFile(this.filePath, 'utf8');
      this.current = merge(DEFAULT_SETTINGS, JSON.parse(text));
    } catch {
      this.current = merge(DEFAULT_SETTINGS, {});
    }
    return this.get();
  }

  get(): Settings {
    return structuredClone(this.current);
  }

  getPublic(): PublicSettings {
    const { apiKeyEncrypted, ...rest } = this.get();
    return { ...rest, hasApiKey: Boolean(apiKeyEncrypted), secretStorageAvailable: this.codec.isAvailable() };
  }

  async update(patch: SettingsPatch): Promise<Settings> {
    const next = merge(this.current, {
      ...this.current,
      ...patch,
      apiKeyEncrypted: this.current.apiKeyEncrypted,
      overlay: { ...this.current.overlay, ...(patch.overlay ?? {}) },
    });
    this.current = next;
    await this.save();
    return this.get();
  }

  async setApiKey(key: string): Promise<void> {
    const trimmed = key.trim();
    if (!trimmed) return this.clearApiKey();
    if (!this.codec.isAvailable()) throw new SecretStorageUnavailableError();
    this.current.apiKeyEncrypted = this.codec.encrypt(trimmed).toString('base64');
    await this.save();
  }

  async clearApiKey(): Promise<void> {
    delete this.current.apiKeyEncrypted;
    await this.save();
  }

  /** Decrypted key for the main process only (Faz 1 AI calls). */
  getApiKey(): string | undefined {
    const enc = this.current.apiKeyEncrypted;
    if (!enc || !this.codec.isAvailable()) return undefined;
    try {
      return this.codec.decrypt(Buffer.from(enc, 'base64'));
    } catch {
      return undefined;
    }
  }

  private async save(): Promise<void> {
    await fsp.mkdir(dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(this.current, null, 2), 'utf8');
    await fsp.rename(tmp, this.filePath);
  }
}
