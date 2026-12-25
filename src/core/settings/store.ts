import { FALLBACK_LEAGUE } from '../../shared/leagues';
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
  autoLeague: boolean;
  overlay: {
    /** Global hotkey (Electron accelerator) that shows/hides the overlay. */
    hotkey: string;
    /** Global hotkey that reads the clipboard once (after the user's own Ctrl+C in game) and opens the item panel. */
    rewardKey:string;
    rewardEnabled:boolean;
    itemHotkey: string;
    /** Global hotkey that reads the clipboard once and saves the item as worn (character panel, after the user's Ctrl+C). */
    equipHotkey: string;
    /** Global hotkey that turns click-through on and off (the ⇄ button cannot be clicked while it is on). */
    clickThroughHotkey: string;
    clickThrough: boolean;
    opacity: number;
    /** Mini mode: only the title bar and a one-line summary of the last item. */
    collapsed: boolean;
    /** Window size in CSS pixels before zoom. */
    width: number;
    height: number;
    /** Text and layout scale (Electron zoom factor). */
    zoom: number;
    /** Last position the user dragged the overlay to; unset = top right. */
    x?: number;
    y?: number;
  };
  /** Look up the price right after an item is captured (one poe.ninja or trade2 lookup per press). */
  language: 'tr' | 'en';
  autoPrice: boolean;
  /** Show a reminder card when the character levels up (from the Client.txt and the Build Planner plan already read). */
  levelReminders: boolean;
  /** Optional in-overlay companion review (Claude API, user's own key). Called only on explicit request. */
  ai: {
    model: AiModel;
    effort: AiEffort;
  };
  /** Running total of this month's API spend, estimated from token usage. */
  aiUsage: AiUsage;
  /** Local bridge for the Claude Desktop extension (127.0.0.1 only, token protected). */
  mcpBridge: boolean;
  /** Look for a new version on GitHub at start and every few hours (no personal data sent). */
  updateCheck: boolean;
  /** Optional contact added to the User-Agent of market requests (GGG asks for one). Empty by default. */
  networkContact: string;
  /** Claude API key encrypted with Electron safeStorage (base64). Never stored in plain text. */
  apiKeyEncrypted?: string;
  openaiKeyEncrypted?: string;
}

export const AI_MODELS = ['gpt-5-mini', 'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'] as const;
export type AiModel = (typeof AI_MODELS)[number];
export const AI_EFFORTS = ['low', 'medium', 'high'] as const;
export type AiEffort = (typeof AI_EFFORTS)[number];

export interface AiUsage {
  /** `YYYY-MM` the totals belong to; totals reset when the month changes. */
  month: string;
  usd: number;
  calls: number;
  inputTokens: number;
  outputTokens: number;
}

/** What the renderer may see: no secret material at all. */
export type PublicSettings = Omit<Settings, 'apiKeyEncrypted' | 'openaiKeyEncrypted'> & { hasApiKey: boolean; secretStorageAvailable: boolean };

export type SettingsPatch = Partial<Omit<Settings, 'version' | 'openaiKeyEncrypted' | 'apiKeyEncrypted' | 'overlay' | 'ai' | 'aiUsage'>> & {
  /** `x`/`y` null forgets the dragged position. */
  overlay?: Partial<Omit<Settings['overlay'], 'x' | 'y'>> & { x?: number | null; y?: number | null };
  ai?: Partial<Settings['ai']>;
};

export const OVERLAY_LIMITS = { width: [300, 900], height: [300, 1600], zoom: [0.7, 1.4] } as const;

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  clientLogPath: '',
  buildPlannerDir: '',
  league: FALLBACK_LEAGUE,
  autoLeague:true,
  overlay: { hotkey: 'CommandOrControl+Shift+Space', rewardKey:'F9',rewardEnabled:false,itemHotkey: 'F8', equipHotkey: 'Alt+Shift+D', clickThroughHotkey: 'CommandOrControl+Shift+X', clickThrough: false, opacity: 0.92, collapsed: false, width: 420, height: 720, zoom: 1 },
  networkContact: '',
  language: 'tr',
  autoPrice: true,
  levelReminders: true,
  ai: { model: 'claude-opus-5-5', effort: 'medium' },
  aiUsage: { month: '', usd: 0, calls: 0, inputTokens: 0, outputTokens: 0 },
  mcpBridge: true,
  updateCheck: true,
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
    ai: { ...base.ai },
    aiUsage: { ...base.aiUsage },
  };
  if (typeof r.clientLogPath === 'string') s.clientLogPath = r.clientLogPath;
  if (typeof r.buildPlannerDir === 'string') s.buildPlannerDir = r.buildPlannerDir;
  if (typeof r.autoLeague==='boolean') s.autoLeague=r.autoLeague;
  if (typeof r.league === 'string' && r.league) s.league = r.league;
  if (typeof r.networkContact === 'string') s.networkContact = r.networkContact;
  if (typeof r.openaiKeyEncrypted === 'string' && r.openaiKeyEncrypted) s.openaiKeyEncrypted = r.openaiKeyEncrypted;
  if (typeof r.apiKeyEncrypted === 'string' && r.apiKeyEncrypted) s.apiKeyEncrypted = r.apiKeyEncrypted;
  if (r.language==='en' || r.language==='tr') s.language=r.language;
  if (typeof r.autoPrice === 'boolean') s.autoPrice = r.autoPrice;
  if (typeof r.levelReminders === 'boolean') s.levelReminders = r.levelReminders;
  if (typeof r.mcpBridge === 'boolean') s.mcpBridge = r.mcpBridge;
  if (typeof r.updateCheck === 'boolean') s.updateCheck = r.updateCheck;
  const ai = r.ai as Partial<Settings['ai']> | undefined;
  if (ai && typeof ai === 'object') {
    if ((AI_MODELS as readonly string[]).includes(ai.model as string)) s.ai.model = ai.model as AiModel;
    if ((AI_EFFORTS as readonly string[]).includes(ai.effort as string)) s.ai.effort = ai.effort as AiEffort;
  }
  const u = r.aiUsage as Partial<AiUsage> | undefined;
  if (u && typeof u === 'object' && typeof u.month === 'string') {
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
    s.aiUsage = {
      month: u.month,
      usd: num(u.usd),
      calls: num(u.calls),
      inputTokens: num(u.inputTokens),
      outputTokens: num(u.outputTokens),
    };
  }
  const o = r.overlay as (Partial<Omit<Settings['overlay'], 'x' | 'y'>> & { x?: unknown; y?: unknown }) | undefined;
  if (o && typeof o === 'object') {
    if (typeof o.hotkey === 'string' && o.hotkey) s.overlay.hotkey = o.hotkey;
    if(typeof o.rewardEnabled==='boolean') s.overlay.rewardEnabled=o.rewardEnabled;
    if(typeof o.rewardKey==='string'&&o.rewardKey.trim())s.overlay.rewardKey=o.rewardKey.trim();
    if (typeof o.itemHotkey === 'string' && o.itemHotkey) s.overlay.itemHotkey = o.itemHotkey;
    if (typeof o.equipHotkey === 'string' && o.equipHotkey) s.overlay.equipHotkey = o.equipHotkey;
    if (typeof o.clickThroughHotkey === 'string' && o.clickThroughHotkey) s.overlay.clickThroughHotkey = o.clickThroughHotkey;
    if (typeof o.clickThrough === 'boolean') s.overlay.clickThrough = o.clickThrough;
    if (typeof o.opacity === 'number' && o.opacity >= 0.2 && o.opacity <= 1) s.overlay.opacity = o.opacity;
    if (typeof o.collapsed === 'boolean') s.overlay.collapsed = o.collapsed;
    const inRange = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
    if (inRange(o.width, OVERLAY_LIMITS.width[0], OVERLAY_LIMITS.width[1])) s.overlay.width = Math.round(o.width);
    if (inRange(o.height, OVERLAY_LIMITS.height[0], OVERLAY_LIMITS.height[1])) s.overlay.height = Math.round(o.height);
    if (inRange(o.zoom, OVERLAY_LIMITS.zoom[0], OVERLAY_LIMITS.zoom[1])) s.overlay.zoom = o.zoom;
    if (inRange(o.x, -100000, 100000) && inRange(o.y, -100000, 100000)) {
      s.overlay.x = Math.round(o.x);
      s.overlay.y = Math.round(o.y);
    } else if (o.x === null || o.y === null) {
      delete s.overlay.x;
      delete s.overlay.y;
    }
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
      const raw = JSON.parse(text);
      this.current = merge(DEFAULT_SETTINGS, raw);
      if (raw?.autoLeague === undefined && typeof raw?.league==='string' && raw.league.trim()) {
        this.current.autoLeague = raw.league === 'Standard';
        if (this.current.autoLeague) this.current.league = FALLBACK_LEAGUE;
      }
      if (raw?.overlay?.itemHotkey === 'Alt+D' && !raw.itemKeyMigrated) {
        this.current.overlay.itemHotkey = 'F8';
      }
    } catch {
      this.current = merge(DEFAULT_SETTINGS, {});
    }
    return this.get();
  }

  get(): Settings {
    return structuredClone(this.current);
  }

  getPublic(): PublicSettings {
    const { apiKeyEncrypted, openaiKeyEncrypted, ...rest } = this.get();
    return { ...rest, hasApiKey: Boolean(rest.ai.model === 'gpt-5-mini' ? openaiKeyEncrypted : apiKeyEncrypted), secretStorageAvailable: this.codec.isAvailable() };
  }

  async update(patch: SettingsPatch): Promise<Settings> {
    const next = merge(this.current, {
      ...this.current,
      ...patch,
      openaiKeyEncrypted: this.current.openaiKeyEncrypted,
      apiKeyEncrypted: this.current.apiKeyEncrypted,
      aiUsage: this.current.aiUsage,
      overlay: { ...this.current.overlay, ...(patch.overlay ?? {}) },
      ai: { ...this.current.ai, ...(patch.ai ?? {}) },
    });
    this.current = next;
    await this.save();
    return this.get();
  }

  /** Add one API call's cost to this month's totals (resets when the month changes). */
  async addAiUsage(add: { usd: number; inputTokens: number; outputTokens: number }, now = new Date()): Promise<AiUsage> {
    const month = now.toISOString().slice(0, 7);
    const u = this.current.aiUsage.month === month ? this.current.aiUsage : { month, usd: 0, calls: 0, inputTokens: 0, outputTokens: 0 };
    this.current.aiUsage = {
      month,
      usd: u.usd + add.usd,
      calls: u.calls + 1,
      inputTokens: u.inputTokens + add.inputTokens,
      outputTokens: u.outputTokens + add.outputTokens,
    };
    await this.save();
    return { ...this.current.aiUsage };
  }

  private keyField() {
    return this.current.ai.model === 'gpt-5-mini' ? 'openaiKeyEncrypted' : 'apiKeyEncrypted';
  }

  async setApiKey(key: string): Promise<void> {
    const trimmed = key.trim();
    if (!trimmed) return this.clearApiKey();
    if (!this.codec.isAvailable()) throw new SecretStorageUnavailableError();
    if ((this.keyField() === 'openaiKeyEncrypted' && trimmed.startsWith('sk-ant-')) ||
        (this.keyField() === 'apiKeyEncrypted' && /^sk-(proj-|svcacct-)/.test(trimmed)))
      throw new Error('Anahtar seçili sağlayıcıyla eşleşmiyor. Önce modeli kaydet.');
    this.current[this.keyField()] = this.codec.encrypt(trimmed).toString('base64');
    await this.save();
  }

  async clearApiKey(): Promise<void> {
    delete this.current[this.keyField()];
    await this.save();
  }

  /** Decrypted key for the main process only (Faz 1 AI calls). */
  getApiKey(): string | undefined {
    const enc = this.current[this.keyField()];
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
    await fsp.writeFile(tmp, JSON.stringify({ ...this.current, itemKeyMigrated: true }, null, 2), 'utf8');
    await fsp.rename(tmp, this.filePath);
  }
}
