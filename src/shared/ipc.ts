/**
 * Types shared by main, preload and renderer. Keep this file free of Node and
 * Electron imports: the renderer bundles it.
 */

export const IPC = {
  rewardScan:'rewards:scan',
  rewardPrices:'rewards:prices',
  templeOcr:'temple:ocr',
  templeFrame:'temple:frame',
  rewardFile:'rewards:file',
  rewardList:'rewards:list',
  getSnapshot: 'app:get-snapshot',
  snapshot: 'app:snapshot',
  updateSettings: 'settings:update',
  setApiKey: 'settings:set-api-key',
  clearApiKey: 'settings:clear-api-key',
  detectPaths: 'settings:detect-paths',
  setClickThrough: 'overlay:set-click-through',
  setMouseIgnore: 'overlay:mouse-ignore',
  hideOverlay: 'overlay:hide',
  refreshMarket: 'market:refresh',
  checkUpgrades: 'market:check-upgrades',
  openExternal: 'app:open-external',
  selectItem: 'item:select',
  priceItem: 'item:price',
  reviewItem: 'item:review',
  installClaudeExtension: 'mcp:install-extension',
  showItem: 'item:show',
  equipItem: 'equipment:equip',
  unequip: 'equipment:unequip',
  updateProfile: 'profile:update',
  addAdvice: 'profile:advice-add',
  setAdviceStatus: 'profile:advice-status',
  removeAdvice: 'profile:advice-remove',
  resetProfile: 'profile:reset',
  exportGear: 'player:export',
  importFile: 'player:import',
  setCharacter: 'profile:set-character',
  moveEquipped: 'equipment:move',
  setCollapsed: 'overlay:set-collapsed',
  checkUpdate: 'update:check',
  downloadUpdate: 'update:download',
  installUpdate: 'update:install',
  resetOverlayPosition: 'overlay:reset-position',
  dismissLevelUp: 'levelup:dismiss',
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
  /** Player profile file: goals, worn items, advice. Written by the user and by Claude Desktop through the bridge. */
  profile: {
    dir: string;
    file?: string;
    character?: string;
    lastWriteAt?: string;
    lastWriteBy?: 'user' | 'claude';
  };
  network: {
    hosts: string[];
    userAgent: string;
    recent: { url: string; status: string; at: string }[];
  };
}

export interface GameStateView {
  lastDeath?: {at:string;zone:string;character:string};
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
  currencies: { id: string; name: string; value: number; primary: string; divine?: number; exalted?: number }[];
}

export type AiModelId = 'gpt-5-mini' | 'claude-opus-5-5' | 'claude-sonnet-5-5' | 'claude-haiku-5-5';
export type AiEffortId = 'low' | 'medium' | 'high';

export interface PublicSettingsView {
  clientLogPath: string;
  buildPlannerDir: string;
  league: string;
  overlay: {
    hotkey: string;
    rewardKey: string;
    rewardEnabled: boolean;
    itemHotkey: string;
    equipHotkey: string;
    clickThroughHotkey: string;
    clickThrough: boolean;
    opacity: number;
    collapsed: boolean;
    width: number;
    height: number;
    zoom: number;
    x?: number;
    y?: number;
  };
  networkContact: string;
  autoLeague?: boolean;
  language?: 'tr' | 'en';
  autoPrice: boolean;
  levelReminders: boolean;
  ai: { model: AiModelId; effort: AiEffortId };
  aiUsage: { month: string; usd: number; calls: number; inputTokens: number; outputTokens: number };
  mcpBridge: boolean;
  updateCheck: boolean;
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
      listings: { amount: number; currency: string; divine?: number; duplicateSeller?: boolean; indexed?: string }[];
      minDivine?: number;
      medianDivine?: number;
      league?: string;
      statCount?: number;
      similarDivines?: number[];
      exaltedPerDivine?: number;
      chaosPerDivine?: number;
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

export interface StatDiffView {
  text: string;
  item?: number;
  equipped?: number;
  delta?: number;
}

export interface ItemComparisonView {
  slot: string;
  slotLabel: string;
  equippedName: string;
  verdict: 'same' | 'upgrade' | 'downgrade' | 'sidegrade';
  better: StatDiffView[];
  worse: StatDiffView[];
  onlyItem: string[];
  onlyEquipped: string[];
  target?: { name: string; item: number; equipped: number; total: number };
  summary: string;
}

export type FocusId = 'leveling' | 'mapping' | 'bossing' | 'economy' | 'mixed';
export type AdviceStatusId = 'open' | 'done' | 'rejected';

export interface AdviceView {
  id: number;
  at: string;
  text: string;
  status: AdviceStatusId;
  source: 'user' | 'claude';
  slot?: string;
  level?: number;
  outcome?: string;
}

export interface ProfileView {
  imported?:{level?:number;skills:string[];heroClass:string;league:string};
  character: string;
  /** `log`: from Client.txt now; `last`: remembered from an earlier session. */
  characterSource: 'log' | 'last';
  goals: string[];
  focus?: FocusId;
  budget?: string;
  playstyle?: string;
  notes?: string;
  advice: AdviceView[];
  updatedAt: string;
  updatedBy?: 'user' | 'claude';
}

export interface ProfilePatchView {
  goals?: string[];
  focus?: FocusId | null;
  budget?: string | null;
  playstyle?: string | null;
  notes?: string | null;
}

export interface EquipmentSlotView {
  slot: string;
  label: string;
  /** Other slots the worn item could move to. */
  moveTo: { slot: string; label: string }[];
  equipped?: { name: string; base?: string; rarity?: string; savedAt: string };
  target?: { name?: string; base?: string };
  match?: { matched: number; total: number; sameUnique: boolean; sameBase: boolean };
  missing: string[];
}

export interface TaskState<T> {
  status: 'idle' | 'loading' | 'done' | 'error';
  result?: T;
  error?: string;
  at?: string;
}

export interface ItemView {
  craftBlocked?:boolean;
  pool?: { unresolved:number; blocked:string[]; groups:{group:string;side:string;level:number;tiers:number;text:string}[] };
  tradeRows?: import('./tradeEditor').EditorRow[];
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
  /** Compared with what is worn in each slot the item can go in. */
  vsEquipped: ItemComparisonView[];
  /** Slots the item can be saved to as worn; `occupied` names what is there now. */
  equipSlots: { slot: string; label: string; occupied?: string; current?: boolean }[];
  price: TaskState<ItemPriceView>;
  review: TaskState<ItemReviewView>;
  /** Rule-based next crafting steps for this item (no AI). */
  craft: CraftPlan;
}

/** Craft coach (rule-based; see src/core/craft). */
export type CraftStage = 'unsupported' | 'unidentified' | 'corrupted' | 'unique' | 'normal' | 'magic' | 'rare';

export type StepRisk = 'safe' | 'random' | 'irreversible';

export interface CraftStep {
  /** What to do, e.g. "Exalted Orb kullan". */
  action: string;
  why: string;
  risk: StepRisk;
}

export interface CraftRoll {
  text: string;
  /** 0..100, how high in its range the value rolled. */
  percent: number;
}

export interface CraftPlan {
  stage: CraftStage;
  headline: string;
  /** Prefix/suffix counts need an advanced copy (Ctrl+Alt+C); `known` is false without it. */
  affixes: { known: boolean; prefixes: number; suffixes: number; total: number; max: number; openPrefix?: number; openSuffix?: number };
  /** Build-target mods the item has / lacks / has that the target does not ask for. Absent without a build target for this item. */
  wanted?: { have: string[]; missing: string[]; offTarget: string[] };
  /** Fractured mods stay when mods are removed. */
  locked: string[];
  /** Mods that rolled below half of their range (advanced copy only). */
  weakRolls: CraftRoll[];
  steps: CraftStep[];
  notes: string[];
}

export interface ItemHistoryEntry {
  id: number;
  name: string;
  rarity?: string;
  capturedAt: string;
}

/**
 * New-version state. `installer` and `portable` update from the app with one
 * click (`selfUpdate`); `dev`: running from source, no updates.
 */
export interface UpdateView {
  mode: 'installer' | 'portable' | 'dev';
  status: 'idle' | 'checking' | 'none' | 'available' | 'downloading' | 'ready' | 'error' | 'off';
  current: string;
  latest?: string;
  notes?: string;
  /** Release page on github.com. */
  url?: string;
  /** Direct download for this build type when the release has it. */
  downloadUrl?: string;
  /** "Güncelle" can download and restart into the new version. */
  selfUpdate?: boolean;
  percent?: number;
  error?: string;
  checkedAt?: string;
}

/** Reminder card after a level-up: what the build plan changes and which advice is still open. No AI involved. */
export interface LevelUpView {
  from: number;
  to: number;
  newSkills: { name: string; supports: string[] }[];
  endedSkills: string[];
  newSupports: { skill: string; support: string }[];
  endedSupports: { skill: string; support: string }[];
  passivesAdded: number;
  passivesRemoved: number;
  /** Slots whose planned item changes, with what is worn now (when saved). */
  slots: { slot: string; label: string; target: string; worn?: string; match?: string }[];
  /** Open advice texts (at most three). */
  advice: string[];
  /** The plan has nothing new at these levels; the card only repeats open advice. */
  adviceOnly: boolean;
}

export interface AppSnapshot {
  version: string;
  hotkeyRegistered: boolean;
  rewardRegistered:boolean;
  itemHotkeyRegistered: boolean;
  equipHotkeyRegistered: boolean;
  clickThroughHotkeyRegistered: boolean;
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
  /** Undefined until a character is known (from the log or an earlier session). */
  profile?: ProfileView;
  equipment: EquipmentSlotView[];
  defence?: import('./defence').DefenceData;
  /** Last equipment-hotkey problem or confirmation. */
  equipMessage?: string;
  update: UpdateView;
  /** Set after a level-up until the player dismisses it. */
  levelUp?: LevelUpView;
}

export interface SettingsPatchView {
  clientLogPath?: string;
  buildPlannerDir?: string;
  league?: string;
  networkContact?: string;
  autoLeague?: boolean;
  language?: 'tr' | 'en';
  autoPrice?: boolean;
  levelReminders?: boolean;
  mcpBridge?: boolean;
  updateCheck?: boolean;
  ai?: Partial<PublicSettingsView['ai']>;
  overlay?: Partial<Omit<PublicSettingsView['overlay'], 'x' | 'y'>>;
}

export interface DetectedPaths {
  clientLog: { found?: string; candidates: string[] };
  buildPlanner: { found?: string; candidates: string[] };
}

/** API exposed by the preload script as `window.companion`. */
export interface CompanionApi {
  onRewards(cb:(scan:import('./rewards').RewardScan)=>void):()=>void;
  templeOcr(png:string):Promise<string>;
  templeFrame():Promise<string>;
  rewardFile():Promise<void>;
  rewardList():Promise<import('./rewards').Reward[]>;
  rewardPrices(categories:string[]):Promise<import('./rewards').Quotes>;
  getSnapshot(): Promise<AppSnapshot>;
  onSnapshot(cb: (s: AppSnapshot) => void): () => void;
  updateSettings(patch: SettingsPatchView): Promise<AppSnapshot>;
  setApiKey(key: string): Promise<{ ok: boolean; error?: string }>;
  clearApiKey(): Promise<void>;
  detectPaths(): Promise<DetectedPaths>;
  setClickThrough(on: boolean): Promise<void>;
  /** While click-through is on: let the title bar take clicks while the pointer is over it. */
  setMouseIgnore(ignore: boolean): Promise<void>;
  hideOverlay(): Promise<void>;
  /** Mini mode on/off: only the title bar and a one-line summary. */
  setCollapsed(on: boolean): Promise<void>;
  dismissLevelUp(): Promise<void>;
  /** Forget the dragged position and go back to the top right corner. */
  resetOverlayPosition(): Promise<void>;
  checkUpdate(): Promise<void>;
  /** "Güncelle": download the new version, then restart into it. */
  downloadUpdate(): Promise<void>;
  /** Quit, put the downloaded version in place and start it. */
  installUpdate(): Promise<void>;
  refreshMarket(): Promise<void>;
  checkUpgrades(league:string, specs:import('./upgrades').SearchSpec[]):Promise<import('./upgrades').CheckResponse>;
  openExternal(url: string): Promise<void>;
  selectItem(id: number): Promise<void>;
  priceItem(id: number, custom?: import('./tradeEditor').CustomTrade): Promise<void>;
  reviewItem(id: number, context?:string): Promise<void>;
  installClaudeExtension(): Promise<{ ok: boolean; message: string; path?: string }>;
  /** Fired when the item or equipment hotkey captured something: the overlay switches to that tab. */
  onShowItem(cb: (tab: 'item' | 'equipment') => void): () => void;
  /** Save a captured item as worn in `slot`. */
  equipItem(itemId: number, slot: string): Promise<{ ok: boolean; message: string }>;
  unequip(slot: string): Promise<void>;
  updateProfile(patch: ProfilePatchView): Promise<void>;
  addAdvice(text: string): Promise<void>;
  setAdviceStatus(id: number, status: AdviceStatusId): Promise<void>;
  removeAdvice(id: number): Promise<void>;
  /** Delete the current character's profile file. */
  resetProfile(): Promise<void>;
  /** Name the character by hand when the log has not named it yet. */
  exportGear():Promise<'ok'|'cancel'|'error'>;
  importFile(text:string, apply:boolean):Promise<{ok:boolean;summary:string}>;
  setCharacter(name: string): Promise<void>;
  /** Move a worn item to another slot of its kind (swaps when taken). */
  moveEquipped(from: string, to: string): Promise<void>;
}
