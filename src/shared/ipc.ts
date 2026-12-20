/**
 * Types shared by main, preload and renderer. Keep this file free of Node and
 * Electron imports: the renderer bundles it.
 */

export const IPC = {
  getSnapshot: 'app:get-snapshot',
  snapshot: 'app:snapshot',
  updateSettings: 'settings:update',
  setApiKey: 'settings:set-api-key',
  clearApiKey: 'settings:clear-api-key',
  detectPaths: 'settings:detect-paths',
  setClickThrough: 'overlay:set-click-through',
  hideOverlay: 'overlay:hide',
  refreshMarket: 'market:refresh',
  openExternal: 'app:open-external',
  selectItem: 'item:select',
  priceItem: 'item:price',
  reviewItem: 'item:review',
  installClaudeExtension: 'mcp:install-extension',
  showItem: 'item:show',
} as const;

export interface ActivityItem {
  type: string;
  timestamp: string;
  text: string;
}

export type SourceStatus = 'reading' | 'not-found' | 'not-configured' | 'idle' | 'error';

export interface ReadsInfo {
  clientLog: {
    path: string;
    autoDetected: boolean;
    status: SourceStatus;
    message?: string;
    bytesOffset: number;
    linesSeen: number;
    eventsSeen: number;
    lastLineAt?: string;
  };
  buildPlanner: {
    dir: string;
    autoDetected: boolean;
    status: SourceStatus;
    fileCount: number;
    activeBuildFile?: string;
  };
  /** The clipboard is read only when the user presses the item hotkey, once per press. */
  clipboard: {
    status: 'on-hotkey' | 'off';
    hotkey: string;
    note: string;
    reads: number;
    lastReadAt?: string;
    lastResult?: 'item' | 'not-item' | 'empty';
  };
  /** Local bridge for the Claude Desktop extension. */
  bridge: {
    status: 'off' | 'listening' | 'error';
    address?: string;
    requests: number;
    lastRequestAt?: string;
    message?: string;
  };
  network: {
    hosts: string[];
    userAgent: string;
    recent: { url: string; status: string; at: string }[];
  };
}

export interface GameStateView {
  character?: string;
  characterClass?: string;
  level?: number;
  areaId?: string;
  areaLevel?: number;
  zoneName?: string;
  afk: boolean;
  deaths: number;
  activeBuildPath?: string;
}

export interface BuildView {
  name: string;
  ascendancy?: string;
  fileName: string;
  /** Skills that apply at the current level (or all, when level is unknown). */
  skills: { name: string; supports: string[] }[];
  passiveCount: number;
}

export interface MarketView {
  league: string;
  updatedAt?: string;
  error?: string;
  leagues: string[];
  currencies: { id: string; name: string; value: number; primary: string; exalted?: number }[];
}

export type AiModelId = 'claude-opus-5-5' | 'claude-sonnet-5-5' | 'claude-haiku-5-5';
export type AiEffortId = 'low' | 'medium' | 'high';

export interface PublicSettingsView {
  clientLogPath: string;
  buildPlannerDir: string;
  league: string;
  overlay: { hotkey: string; itemHotkey: string; clickThrough: boolean; opacity: number };
  networkContact: string;
  autoPrice: boolean;
  ai: { model: AiModelId; effort: AiEffortId };
  aiUsage: { month: string; usd: number; calls: number; inputTokens: number; outputTokens: number };
  mcpBridge: boolean;
  hasApiKey: boolean;
  secretStorageAvailable: boolean;
}

export type FitVerdictView = 'no-build' | 'no-slot' | 'same-unique' | 'strong' | 'partial' | 'weak';

export interface ItemFitView {
  verdict: FitVerdictView;
  summary: string;
  slot?: string;
  slotLabel?: string;
  target?: string;
  sameBase?: boolean;
  matches: { target: string; item: string; delta?: number }[];
  missing: string[];
}

export type ItemPriceView =
  | {
      kind: 'ninja';
      name: string;
      overview: string;
      divine: number;
      exalted?: number;
      chaos?: number;
      stackDivine?: number;
      change7d?: number;
      volume?: number;
    }
  | {
      kind: 'trade';
      url: string;
      total: number;
      listings: { amount: number; currency: string; divine?: number; indexed?: string }[];
      minDivine?: number;
      medianDivine?: number;
      exaltedPerDivine?: number;
      relaxed?: { min: number; of: number };
      searched: string[];
      unmatched: string[];
    }
  | { kind: 'unpriced'; reason: string };

export interface ItemReviewView {
  verdict: 'keep' | 'sell' | 'craft' | 'use' | 'vendor';
  headline: string;
  reasons: string[];
  buildFit: string;
  priceNote: string;
  craftHint?: string;
  model: string;
  costUsd: number;
}

export interface TaskState<T> {
  status: 'idle' | 'loading' | 'done' | 'error';
  result?: T;
  error?: string;
  at?: string;
}

export interface ItemView {
  id: number;
  capturedAt: string;
  name: string;
  base?: string;
  itemClass?: string;
  rarity?: string;
  itemLevel?: number;
  quality?: number;
  corrupted: boolean;
  unidentified: boolean;
  advanced: boolean;
  mods: { text: string; source: string; flags: string[] }[];
  fit: ItemFitView;
  price: TaskState<ItemPriceView>;
  review: TaskState<ItemReviewView>;
}

export interface ItemHistoryEntry {
  id: number;
  name: string;
  rarity?: string;
  capturedAt: string;
}

export interface AppSnapshot {
  version: string;
  hotkeyRegistered: boolean;
  itemHotkeyRegistered: boolean;
  settings: PublicSettingsView;
  state: GameStateView;
  activity: ActivityItem[];
  build?: BuildView;
  buildError?: string;
  reads: ReadsInfo;
  market: MarketView;
  aiAvailable: boolean;
  /** The selected (by default the latest) captured item. */
  item?: ItemView;
  itemHistory: ItemHistoryEntry[];
  /** Last capture problem, e.g. clipboard was not item text. */
  captureMessage?: string;
  claudeExtension: { available: boolean; path?: string };
}

export interface SettingsPatchView {
  clientLogPath?: string;
  buildPlannerDir?: string;
  league?: string;
  networkContact?: string;
  autoPrice?: boolean;
  mcpBridge?: boolean;
  ai?: Partial<PublicSettingsView['ai']>;
  overlay?: Partial<PublicSettingsView['overlay']>;
}

export interface DetectedPaths {
  clientLog: { found?: string; candidates: string[] };
  buildPlanner: { found?: string; candidates: string[] };
}

/** API exposed by the preload script as `window.companion`. */
export interface CompanionApi {
  getSnapshot(): Promise<AppSnapshot>;
  onSnapshot(cb: (s: AppSnapshot) => void): () => void;
  updateSettings(patch: SettingsPatchView): Promise<AppSnapshot>;
  setApiKey(key: string): Promise<{ ok: boolean; error?: string }>;
  clearApiKey(): Promise<void>;
  detectPaths(): Promise<DetectedPaths>;
  setClickThrough(on: boolean): Promise<void>;
  hideOverlay(): Promise<void>;
  refreshMarket(): Promise<void>;
  openExternal(url: string): Promise<void>;
  selectItem(id: number): Promise<void>;
  priceItem(id: number): Promise<void>;
  reviewItem(id: number): Promise<void>;
  installClaudeExtension(): Promise<{ ok: boolean; message: string }>;
  /** Fired when the item hotkey captured something: the overlay switches to the item tab. */
  onShowItem(cb: () => void): () => void;
}
