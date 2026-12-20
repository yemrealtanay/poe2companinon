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
  /** Faz 0 never reads the clipboard or the screen. */
  clipboard: { status: 'off'; note: string };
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

export interface PublicSettingsView {
  clientLogPath: string;
  buildPlannerDir: string;
  league: string;
  overlay: { hotkey: string; clickThrough: boolean; opacity: number };
  networkContact: string;
  hasApiKey: boolean;
  secretStorageAvailable: boolean;
}

export interface AppSnapshot {
  version: string;
  hotkeyRegistered: boolean;
  settings: PublicSettingsView;
  state: GameStateView;
  activity: ActivityItem[];
  build?: BuildView;
  buildError?: string;
  reads: ReadsInfo;
  market: MarketView;
  aiAvailable: boolean;
}

export interface SettingsPatchView {
  clientLogPath?: string;
  buildPlannerDir?: string;
  league?: string;
  networkContact?: string;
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
}
