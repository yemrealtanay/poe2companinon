import { editorRows, type CustomTrade } from '../shared/tradeEditor';
import { checkSlot } from '../core/market/finder';
import { validSpec, type CheckResponse } from '../shared/upgrades';
import { defenceGear, defensiveSlots } from '../core/item/defence';
import { priceEvidence } from '../shared/evidence';
import type { DefenceData, Candidate } from '../shared/defence';
import { EventEmitter } from 'node:events';
import { basename, dirname, join } from 'node:path';
import { NO_KEY_HINT, type ItemReview } from '../core/ai/advisor';
import { OpenAIReviewer, OPENAI_MODEL } from '../core/ai/openai';
import { ClaudeReviewer, ReviewError } from '../core/ai/claude';
import { buildContext, characterContext, reviewInput } from '../core/ai/context';
import { normalizeExchangeOverview as normalizeOmens } from '../core/market/poeninja';
import { readImport } from '../core/profile/import';
import { poolFor } from '../core/craft/pool';
import { craftPlan } from '../core/craft';
import { BridgeHttpError, BridgeServer, type BridgeHandlers } from '../core/bridge';
import { buildAtLevel, levelUpChanges, listBuildFiles, loadBuildFile, type Build } from '../core/buildplanner';
import {
  describeEvent,
  initialGameState,
  LogTailer,
  parseClientLogLine,
  reduceGameState,
  type ClientLogEvent,
  type GameState,
} from '../core/clientlog';
import { lastLevel } from '../core/clientlog/history';
import {
  compareToSlot,
  evaluateFit,
  looksLikeItemText,
  parseItemText,
  slotLabel,
  slotsForItemClass,
  type ItemComparison,
  type ItemFit,
  type ParsedItem,
} from '../core/item';
import {
  buildUserAgent,
  HttpClient,
  HttpError,
  ItemPriceService,
  PoeNinjaClient,
  PriceQueue,
  RateLimitedError,
  Trade2Client,
  Trade2SearchClient,
  type FetchLike,
  type ItemPriceResult,
} from '../core/market';
import {
  ADVICE_STATUSES,
  addAdvice,
  applyProfilePatch,
  compareWithProfile,
  defaultSlot,
  emptyProfile,
  equip,
  equipmentContext,
  FOCUS_VALUES,
  profileContext,
  ProfileStore,
  parseCached,
  removeAdvice,
  setAdviceStatus,
  unequip,
  type AdviceStatus,
  type Author,
  type PlayerProfile,
  type ProfilePatch,
} from '../core/profile';
import { SettingsStore, type SettingsPatch } from '../core/settings/store';
import type {
  ActivityItem,
  AppSnapshot,
  BuildView,
  DetectedPaths,
  EquipmentSlotView,
  ItemFitView,
  ItemHistoryEntry,
  ItemView,
  LevelUpView,
  MarketView,
  ProfileView,
  ReadsInfo,
  TaskState,
  UpdateView,
} from '../shared/ipc';
import { currentLeague, FALLBACK_LEAGUE } from '../shared/leagues';
import { detectAll, gameLeague } from './probe';

const MAX_ACTIVITY = 40;
const MAX_ITEMS = 20;
const MARKET_HOSTS = ['poe.ninja', 'www.pathofexile.com'];
const AI_HOST = 'api.anthropic.com';

interface CapturedItem {
  id: number;
  at: Date;
  parsed: ParsedItem;
  fit: ItemFit;
  price: TaskState<ItemPriceResult>;
  review: TaskState<ItemReview>;
  pricing?: Promise<void>;
  reviewing?: Promise<void>;
}

interface ControllerEvents {
  changed: [];
}

/**
 * Owns the app's state: settings, the Client.txt tailer, the active build
 * and market data. The Electron layer (index.ts) only wires windows and IPC.
 */
export class AppController extends EventEmitter<ControllerEvents> {
  private liveDeath:GameState['lastDeath'];
  private state: GameState = initialGameState();
  private activity: ActivityItem[] = [];
  private tailer: LogTailer | null = null;
  private build: Build | undefined;
  private buildFile: string | undefined;
  private buildError: string | undefined;
  private reads: ReadsInfo;
  private market: MarketView;
  private http: HttpClient;
  private priceService!: ItemPriceService;
  private items: CapturedItem[] = [];
  private priceQueue = new PriceQueue();
  /** Level-up card, session only: kept until dismissed; later level-ups extend it. */
  private levelUp: { from: number; to: number } | undefined;
  private lastAdviceReminderLevel = 0;
  private selectedItemId: number | undefined;
  private nextItemId = 1;
  private captureMessage: string | undefined;
  private bridge: BridgeServer;
  private profiles: ProfileStore;
  private profile: PlayerProfile | undefined;
  private profileSource: 'log' | 'last' = 'last';
  private wantedProfile: string | undefined;
  private equipMessage: string | undefined;
  hotkeyRegistered = false;
  rewardRegistered=false;
  itemHotkeyRegistered = false;
  equipHotkeyRegistered = false;
  clickThroughHotkeyRegistered = false;
  /** Set by the Electron layer's updater. */
  update: UpdateView;
  /** Path of the bundled .mcpb, set by the Electron layer when it exists. */
  extensionPath: string | undefined;

  constructor(
    readonly settings: SettingsStore,
    readonly version: string,
  ) {
    super();
    this.http = this.createHttp();
    this.market = { league: FALLBACK_LEAGUE, leagues: [], currencies: [] };
    this.update = { mode: 'dev', status: 'idle', current: version };
    this.reads = {
      clientLog: { path: '', autoDetected: false, status: 'not-configured', bytesOffset: 0, linesSeen: 0, eventsSeen: 0 },
      buildPlanner: { dir: '', autoDetected: false, status: 'not-configured', fileCount: 0 },
      clipboard: {
        status: 'on-hotkey',
        hotkey: '',
        note: 'Pano yalnızca sen eşya kısayoluna bastığında, basış başına bir kez okunur. Uygulama oyuna hiçbir tuş göndermez: Ctrl+C’yi sen yaparsın.',
        reads: 0,
      },
      bridge: { status: 'off', requests: 0 },
      profile: { dir: '' },
      network: { hosts: MARKET_HOSTS, userAgent: this.userAgent(), recent: [] },
    };
    this.profiles = new ProfileStore(join(dirname(settings.filePath), 'profiles'));
    this.reads.profile.dir = this.profiles.dir;
    this.bridge = new BridgeServer(this.bridgeHandlers(), {
      infoFile: join(dirname(settings.filePath), 'bridge.json'),
      version,
    });
    this.bridge.onRequest = () => {
      this.reads.bridge.requests = this.bridge.requests;
      this.reads.bridge.lastRequestAt = new Date().toLocaleTimeString();
      this.emitThrottled();
    };
  }

  userAgent(): string {
    return buildUserAgent(this.version, this.settings.get().networkContact);
  }

  private fetchLogged!: FetchLike;

  private createHttp(): HttpClient {
    const base = globalThis.fetch as unknown as FetchLike;
    const logged: FetchLike = async (url, init) => {
      const at = new Date().toLocaleTimeString();
      try {
        const res = await base(url, url.startsWith('https://www.pathofexile.com/api/trade2/')
          ? { ...init, signal:init?.signal ?? AbortSignal.timeout(20000) } : init);
        this.logRequest(url, String(res.status), at);
        return res;
      } catch (err) {
        this.logRequest(url, `hata: ${(err as Error).message}`, at);
        throw err;
      }
    };
    this.fetchLogged = logged;
    const http = new HttpClient({ userAgent: this.userAgent(), fetch: logged, minIntervalMs: 1500 });
    const trade = new Trade2Client(http);
    this.priceService = new ItemPriceService({
      ninja: new PoeNinjaClient(http),
      trade: new Trade2SearchClient(http),
      stats: () => trade.stats(),
    });
    return http;
  }

  private logRequest(url: string, status: string, at: string): void {
    this.reads.network.recent = [{ url, status, at }, ...this.reads.network.recent].slice(0, 10);
    this.emit('changed');
  }

  async start(): Promise<void> {
    await this.settings.load();
    this.market.league = this.settings.get().league;
    await this.syncLeague();
    void this.loadLeagues();
    this.reads.clipboard.hotkey = this.settings.get().overlay.itemHotkey;
    this.updateHosts();
    const last = await this.profiles.lastCharacter();
    if (last && !this.profile) await this.switchProfile(last, 'last');
    await this.applySources();
    await this.applyBridge();
  }

  stop(): void {
    this.tailer?.stop();
    this.tailer = null;
    void this.bridge.stop();
  }

  private updateHosts(): void {
    const hosts = [...MARKET_HOSTS];
    if (this.settings.getPublic().hasApiKey) hosts.push(`${this.settings.get().ai.model === OPENAI_MODEL ? 'api.openai.com' : AI_HOST} (yalnızca “Companion yorumu al” ile)`);
    if (this.settings.get().updateCheck) hosts.push('api.github.com (yeni sürüm kontrolü); github.com ve release-assets.githubusercontent.com (yalnızca “Güncelle”ye basınca indirme)');
    this.reads.network.hosts = hosts;
  }

  /** Start or stop the local bridge for the Claude Desktop extension. */
  async applyBridge(): Promise<void> {
    const want = this.settings.get().mcpBridge;
    const info = this.reads.bridge;
    try {
      if (want && !this.bridge.listening) {
        await this.bridge.start();
        info.status = 'listening';
        info.message = undefined;
      } else if (!want && this.bridge.listening) {
        await this.bridge.stop();
        info.status = 'off';
      } else if (!want) {
        info.status = 'off';
      }
    } catch (err) {
      info.status = 'error';
      info.message = (err as Error).message;
    }
    const address = this.bridge.address;
    if (address && info.status === 'listening') info.address = address;
    else delete info.address;
    this.emit('changed');
  }

  /** (Re)start the log tailer and reload the build folder from current settings. */
  async applySources(): Promise<void> {
    const s = this.settings.get();
    const needsDetect = !s.clientLogPath || !s.buildPlannerDir;
    const detected = needsDetect ? await detectAll() : undefined;

    const logPath = s.clientLogPath || detected?.clientLog.found || '';
    const logAuto = !s.clientLogPath && Boolean(detected?.clientLog.found);
    this.startTailer(logPath, logAuto);

    const bpDir = s.buildPlannerDir || detected?.buildPlanner.found || this.state.buildPlannerDir || '';
    const bpAuto = !s.buildPlannerDir && Boolean(bpDir);
    await this.refreshBuildFolder(bpDir, bpAuto);
    this.emit('changed');
  }

  private async restoreLevel(): Promise<void> {
    const tailer = this.tailer;
    const name = this.state.character ?? this.profile?.character;
    if (!tailer || !name || this.state.level !== undefined) return;
    const imported=this.profile?.character===name?this.profile.imported:undefined;
    const record = await lastLevel(this.reads.clientLog.path, name).catch(() => undefined);
    if ((!record && !imported?.level) || tailer !== this.tailer || this.state.level !== undefined ||
        name !== (this.state.character ?? this.profile?.character)) return;
    this.state = { ...this.state, character: name, level: Math.max(record?.level??0,imported?.level??0), characterClass: record?.characterClass ?? imported?.heroClass };
    this.emit('changed');
  }

  private startTailer(path: string, autoDetected: boolean): void {
    this.tailer?.stop();
    this.tailer = null;
    this.state = initialGameState();
    this.liveDeath=undefined;
    this.activity = [];
    const info = this.reads.clientLog;
    Object.assign(info, { path, autoDetected, bytesOffset: 0, linesSeen: 0, eventsSeen: 0, message: undefined, lastLineAt: undefined });
    if (!path) {
      info.status = 'not-found';
      info.message = 'Client.txt bulunamadı. Ayarlardan yolunu seç.';
      return;
    }
    const tailer = new LogTailer({ path, initialBytes: 512 * 1024 });
    this.tailer = tailer;
    info.status = 'reading';
    tailer.on('line', (line, { backfill }) => {
      info.linesSeen++;
      info.lastLineAt = new Date().toLocaleTimeString();
      const ev = parseClientLogLine(line);
      if (ev) this.onEvent(ev, backfill);
      if (!backfill) this.emitThrottled();
    });
    tailer.on('error', (err) => {
      info.status = 'error';
      info.message = err.message;
      this.emit('changed');
    });
    tailer.on('reset', () => {
      info.message = 'Dosya kısaldı/yenilendi; baştan okunuyor.';
    });
    void tailer.start().then(() => {
      if (this.tailer !== tailer) return;
      void this.restoreLevel();
      if (info.status !== 'error') info.status = 'reading';
      info.bytesOffset = tailer.offset;
      this.emit('changed');
    });
  }

  private onEvent(ev: ClientLogEvent, backfill: boolean): void {
    const prevBuild = this.state.activeBuildPath;
    const prevLevel = this.state.level;
    const previousName = this.state.character;
    this.state = reduceGameState(this.state, ev);
    if(!backfill && ev.type==='death' && this.state.character===ev.character)this.liveDeath=this.state.lastDeath;
    this.reads.clientLog.eventsSeen++;
    if (this.tailer) this.reads.clientLog.bytesOffset = this.tailer.offset;
    this.activity = [{ type: ev.type, timestamp: ev.timestamp, text: describeEvent(ev) }, ...this.activity].slice(0, MAX_ACTIVITY);

    const who = this.state.character;
    if (!backfill && who && !previousName) void this.restoreLevel();
    if (who && (who !== this.profile?.character || this.profileSource !== 'log') && who !== this.wantedProfile) {
      void this.switchProfile(who, 'log');
    }
    if (this.state.activeBuildPath && this.state.activeBuildPath !== prevBuild) {
      void this.loadActiveBuild(this.state.activeBuildPath);
    }
    if (!backfill && prevLevel !== undefined && this.state.level !== undefined && this.state.level > prevLevel) {
      this.noteLevelUp(prevLevel, this.state.level);
    }
  }

  /** Open the level-up card when the plan changes at the new level, or open advice is due a reminder (every 5 levels). */
  private noteLevelUp(from: number, to: number): void {
    if (!this.settings.get().levelReminders) return;
    if (this.levelUp) {
      this.levelUp.to = to;
      return;
    }
    const changes = this.build ? levelUpChanges(this.build, from, to) : undefined;
    const open = this.profile?.advice.some((a) => a.status === 'open') ?? false;
    const adviceDue = open && to - this.lastAdviceReminderLevel >= 5;
    if (!changes || changes.empty) {
      if (!adviceDue) return;
    }
    if (adviceDue) this.lastAdviceReminderLevel = to;
    this.levelUp = { from, to };
  }

  dismissLevelUp(): void {
    if (!this.levelUp) return;
    this.levelUp = undefined;
    this.emit('changed');
  }

  private levelUpView(): LevelUpView | undefined {
    const lu = this.levelUp;
    if (!lu) return undefined;
    const changes = this.build ? levelUpChanges(this.build, lu.from, lu.to) : undefined;
    const ctx = this.profile && this.build ? equipmentContext(this.profile, this.build, lu.to) : [];
    const slots = (changes?.slots ?? []).map((s) => {
      const c = ctx.find((x) => x.slot === s.slot);
      const row: LevelUpView['slots'][number] = { slot: s.slot, label: slotLabel(s.slot), target: s.target };
      if (c?.equipped) {
        row.worn = c.equipped.name ?? c.equipped.base ?? 'kayıtlı eşya';
        if (c.targetMatch && c.targetMatch.total > 0) row.match = `${c.targetMatch.matched}/${c.targetMatch.total} mod`;
      }
      return row;
    });
    return {
      from: lu.from,
      to: lu.to,
      newSkills: changes?.newSkills ?? [],
      endedSkills: changes?.endedSkills ?? [],
      newSupports: changes?.newSupports ?? [],
      endedSupports: changes?.endedSupports ?? [],
      passivesAdded: changes?.passivesAdded ?? 0,
      passivesRemoved: changes?.passivesRemoved ?? 0,
      slots,
      advice: (this.profile?.advice ?? []).filter((a) => a.status === 'open').slice(0, 3).map((a) => a.text),
      adviceOnly: !changes || changes.empty,
    };
  }

  private emitTimer: NodeJS.Timeout | null = null;
  private emitThrottled(): void {
    if (this.emitTimer) return;
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null;
      this.emit('changed');
    }, 250);
  }

  private async refreshBuildFolder(dir: string, autoDetected: boolean): Promise<void> {
    const info = this.reads.buildPlanner;
    info.dir = dir;
    info.autoDetected = autoDetected;
    if (!dir) {
      info.status = 'not-found';
      info.fileCount = 0;
      return;
    }
    const files = await listBuildFiles(dir);
    info.fileCount = files.length;
    info.status = files.length > 0 ? 'reading' : 'idle';
    // Prefer the build the game reported loading; otherwise the newest file.
    if (!this.build && !this.wantedBuild && files[0]) await this.loadActiveBuild(files[0].path);
  }

  private wantedBuild: string | undefined;

  /**
   * Load a build file. The log reports the path the game used; if that path is
   * not readable here (e.g. a different drive mapping), the same file name is
   * tried in the configured Build Planner folder. Only the latest request wins.
   */
  private async loadActiveBuild(path: string): Promise<void> {
    this.wantedBuild = path;
    const fileName = basename(path.replace(/\\/g, '/'));
    const dir = this.reads.buildPlanner.dir;
    const candidates = [path];
    if (dir) candidates.push(join(dir, fileName));
    let lastError: unknown;
    for (const candidate of candidates) {
      try {
        const build = await loadBuildFile(candidate);
        if (this.wantedBuild !== path) return;
        this.build = build;
        this.buildFile = fileName;
        this.buildError = undefined;
        this.reads.buildPlanner.activeBuildFile = fileName;
        this.emit('changed');
        return;
      } catch (err) {
        lastError = err;
      }
    }
    if (this.wantedBuild !== path) return;
    this.buildError = `${fileName}: ${(lastError as Error)?.message ?? 'okunamadı'}`;
    this.emit('changed');
  }

  private async loadLeagues():Promise<void> {
    try {
      const leagues = await new Trade2Client(this.http).leagues();
      this.market.leagues = leagues.map(l=>l.id).filter(Boolean);
      await this.syncLeague();
      this.emit('changed');
    } catch { /* keep manual selection and offline choices available */ }
  }

  private async syncLeague():Promise<void> {
    if (!this.settings.get().autoLeague) return;
    const game=await gameLeague();
    const now=this.settings.get();
    if (!now.autoLeague) return;
    const league=currentLeague(game,this.market.leagues);
    if (league!==now.league) await this.updateSettings({league});
  }

  async updateSettings(patch: SettingsPatch): Promise<void> {
    const before = this.settings.get();
    if (patch.autoLeague===true) patch={...patch,league:currentLeague(await gameLeague(),this.market.leagues)};
    const after = await this.settings.update(patch);
    if (after.networkContact !== before.networkContact) {
      this.http = this.createHttp();
      this.reads.network.userAgent = this.userAgent();
    }
    if (after.league !== before.league) {
      for (const entry of this.items) {
        entry.price = { status: 'idle' };
        entry.review = { status: 'idle' };
      }
      this.market = { league: after.league, leagues: this.market.leagues, currencies: [] };
    }
    if (after.clientLogPath !== before.clientLogPath || after.buildPlannerDir !== before.buildPlannerDir) {
      this.build = undefined;
      this.wantedBuild = undefined;
      await this.applySources();
    }
    if (after.mcpBridge !== before.mcpBridge) await this.applyBridge();
    if (after.ai.model !== before.ai.model || after.updateCheck !== before.updateCheck) this.updateHosts();
    this.reads.clipboard.hotkey = after.overlay.itemHotkey;
    this.emit('changed');
  }

  /** The updater reports a new state. */
  setUpdate(patch: Partial<UpdateView>): void {
    this.update = { ...this.update, ...patch };
    for (const k of Object.keys(patch) as (keyof UpdateView)[]) if (patch[k] === undefined) delete this.update[k];
    this.emit('changed');
  }

  /** fetch that shows up in the reads panel's request list. */
  get loggedFetch(): FetchLike {
    return this.fetchLogged;
  }

  /** Called after the API key was set or cleared. */
  apiKeyChanged(): void {
    this.updateHosts();
    this.emit('changed');
  }

  /* ---------------------------------------------------------------- */
  /* Player profile: goals, worn items, advice (one file per character). */

  /** Load the profile of `character`; the latest request wins. */
  private async switchProfile(character: string, source: 'log' | 'last'): Promise<void> {
    if(this.profile?.character!==character){
      for(const entry of this.items)entry.review={status:'idle'};
      this.liveDeath=this.liveDeath?.character===character?this.liveDeath:undefined;
    }
    this.wantedProfile = character;
    if (this.profile?.character === character) {
      this.profileSource = source === 'log' ? 'log' : this.profileSource;
    } else {
      const loaded = await this.profiles.load(character);
      if (this.wantedProfile !== character) return;
      this.profile = loaded;
      this.profileSource = source;
    }
    this.wantedProfile = undefined;
    this.reads.profile.character = character;
    this.reads.profile.file = this.profiles.pathFor(character);
    if (source === 'log') await this.profiles.setLastCharacter(character).catch(() => undefined);
    this.emit('changed');
  }

  /** The user names the character by hand (the log names it only on level-up and death). */
  exportGear(){
    const p=this.profile;
    if(!p)return;
    const active=this.state.character===p.character;
    return {character:p.character,characterClass:(active?this.state.characterClass:undefined)??p.characterClass,
      level:(active?this.state.level:undefined)??p.imported?.level,league:this.settings.get().league,
      skills:p.imported?.skills,equipment:p.equipment};
  }

  async importFile(text:string, apply:boolean){
    const data=readImport(text);
    if(data.kind==='plan'){
      const b=data.build;
      if(apply){
        this.wantedBuild=undefined;
        this.build=b;
        this.buildFile=b.name+'.build';
        this.buildError=undefined;
        this.reads.buildPlanner.activeBuildFile=this.buildFile;
        this.emit('changed');
      }
      return {ok:true,summary:[b.name,b.skills.length+' skills',b.passives.length+' passives',b.inventorySlots.length+' slots'].join(' · ')};
    }
    if(apply){
      await this.setCharacter(data.name);
      if(this.profile?.character!==data.name || this.state.character!==data.name)throw Error();
      if(data.meta.level)this.state.level=Math.max(data.meta.level,this.state.level??0);
      if(data.meta.heroClass)this.state.characterClass=data.meta.heroClass;
      await this.mutateProfile('user',p=>{
        let next={...p};
        for(const [slot,item] of Object.entries(data.equipment))next=equip(next,slot,item);
        next.imported=data.meta;
        return next;
      });
    }
    return {ok:true,summary:[data.name,data.meta.heroClass,data.meta.league,data.meta.level?'Lv '+data.meta.level:'',...Object.keys(data.equipment),data.skipped?data.skipped+(this.settings.get().language==='en'?' skipped':' atlandı'):''].filter(Boolean).join(' · ')};
  }

  async setCharacter(name: string): Promise<void> {
    const n = name.trim().slice(0, 64);
    if (!n) return;
    if (this.state.character !== n) {
      this.state.character = n;
      delete this.state.level;
      delete this.state.characterClass;
    }
    await this.switchProfile(n, 'last');
    void this.restoreLevel();
    await this.profiles.setLastCharacter(n).catch(() => undefined);
  }

  /** Change the profile and write it to disk. Throws when no character is known yet. */
  private async mutateProfile(by: Author, fn: (p: PlayerProfile) => PlayerProfile | undefined): Promise<PlayerProfile | undefined> {
    if (!this.profile) throw new Error(NO_CHARACTER);
    const next = fn(this.profile);
    if (!next) return undefined;
    if (this.state.characterClass && next.character === this.state.character) next.characterClass = this.state.characterClass;
    this.profile = next;
    await this.profiles.save(next);
    this.reads.profile.lastWriteAt = new Date().toLocaleTimeString();
    this.reads.profile.lastWriteBy = by;
    this.emit('changed');
    return next;
  }

  async updateProfile(patch: ProfilePatch, by: Author = 'user'): Promise<void> {
    await this.mutateProfile(by, (p) => applyProfilePatch(p, patch, by));
  }

  async addAdvice(text: string, by: Author = 'user', slot?: string): Promise<number | undefined> {
    if (!text.trim()) return undefined;
    let id: number | undefined;
    const args: { text: string; slot?: string; level?: number } = { text };
    if (slot) args.slot = slot;
    if (this.state.level !== undefined) args.level = this.state.level;
    await this.mutateProfile(by, (p) => {
      const r = addAdvice(p, args, by);
      id = r.entry.id;
      return r.profile;
    });
    return id;
  }

  async setAdviceStatus(id: number, status: AdviceStatus, by: Author = 'user', outcome?: string): Promise<boolean> {
    return (await this.mutateProfile(by, (p) => setAdviceStatus(p, id, status, by, outcome))) !== undefined;
  }

  async removeAdvice(id: number): Promise<void> {
    await this.mutateProfile('user', (p) => removeAdvice(p, id));
  }

  /** Delete the current character's profile file and start empty. */
  async resetProfile(): Promise<void> {
    if (!this.profile) return;
    this.liveDeath=undefined;
    await this.profiles.remove(this.profile.character);
    this.profile = emptyProfile(this.profile.character);
    this.reads.profile.lastWriteAt = new Date().toLocaleTimeString();
    this.reads.profile.lastWriteBy = 'user';
    this.emit('changed');
  }

  /** Save a captured item as worn in `slot` (one of the slots its class can go in). */
  async equipItem(itemId: number, slot: string): Promise<{ ok: boolean; message: string }> {
    const entry = this.findItem(itemId);
    if (!entry) return { ok: false, message: 'Eşya bulunamadı.' };
    return this.equipParsed(entry.parsed, slot);
  }

  private async equipParsed(item: ParsedItem, slot?: string): Promise<{ ok: boolean; message: string }> {
    if (!this.profile) return { ok: false, message: NO_CHARACTER };
    const slots = slotsForItemClass(item.itemClass);
    if (slots.length === 0) return { ok: false, message: 'Bu eşya türü bir ekipman slotuna karşılık gelmiyor.' };
    const target = slot ?? defaultSlot(this.profile, slots, item.raw);
    if (!target || !slots.includes(target)) return { ok: false, message: 'Bu eşya o slota giyilemez.' };
    await this.mutateProfile('user', (p) => equip(p, target, item.raw));
    const hint = slots.length > 1 ? ' Yanlış slotsa Ekipman sekmesinden taşıyabilirsin.' : '';
    return { ok: true, message: `${item.name ?? item.base ?? 'Eşya'} → ${slotLabel(target)} olarak kaydedildi.${hint}` };
  }

  async unequip(slot: string): Promise<void> {
    await this.mutateProfile('user', (p) => (p.equipment[slot] ? unequip(p, slot) : undefined));
  }

  /** Move a worn item to another slot it fits; swaps when the target is taken. */
  async moveEquipped(from: string, to: string): Promise<void> {
    const p = this.profile;
    const e = p?.equipment[from];
    if (!p || !e || from === to) return;
    const parsed = parseCached(e.text);
    if (!parsed || !slotsForItemClass(parsed.itemClass).includes(to)) return;
    const other = p.equipment[to];
    await this.mutateProfile('user', (cur) => {
      let next = equip(cur, to, e.text);
      next = other ? equip(next, from, other.text) : unequip(next, from);
      return next;
    });
  }

  /**
   * Equipment hotkey: the clipboard text read once by the Electron layer is
   * saved as worn, in the first free slot of its kind. No price lookup.
   */
  async captureEquipped(text: string): Promise<boolean> {
    const info = this.reads.clipboard;
    info.reads++;
    info.lastReadAt = new Date().toLocaleTimeString();
    const parsed = text.trim() && looksLikeItemText(text) ? parseItemText(text) : null;
    info.lastResult = !text.trim() ? 'empty' : parsed ? 'item' : 'not-item';
    if (!parsed) {
      this.equipMessage = text.trim()
        ? 'Panodaki metin bir PoE2 eşyası değil. Karakter panelinde eşyanın üstündeyken Ctrl+C yap.'
        : 'Pano boş. Karakter panelinde eşyanın üstüne gelip Ctrl+C yap, sonra ekipman kısayoluna bas.';
      this.emit('changed');
      return false;
    }
    const r = await this.equipParsed(parsed);
    this.equipMessage = r.message;
    this.emit('changed');
    return r.ok;
  }

  private vsEquipped(item: ParsedItem): ItemComparison[] {
    return compareWithProfile(item, this.profile, this.build, this.state.level);
  }

  private profileView(): ProfileView | undefined {
    const p = this.profile;
    if (!p) return undefined;
    const v: ProfileView = {
      character: p.character,
      imported:p.imported,
      characterSource: this.profileSource,
      goals: p.goals,
      advice: p.advice.map((a) => ({ ...a })),
      updatedAt: p.updatedAt,
    };
    if (p.focus) v.focus = p.focus;
    if (p.budget) v.budget = p.budget;
    if (p.playstyle) v.playstyle = p.playstyle;
    if (p.notes) v.notes = p.notes;
    if (p.updatedBy) v.updatedBy = p.updatedBy;
    return v;
  }

  private defenceView(): DefenceData {
    const worn: DefenceData['worn'] = {};
    const saved: string[] = [];
    const equipped = new Set<string>();
    for (const slot of defensiveSlots) {
      const entry = this.profile?.equipment[slot];
      if (!entry) continue;
      const parsed = parseCached(entry.text);
      if (!parsed || parsed.unidentified) continue;
      if (slot === 'Offhand1' && !/^(shields|bucklers|foci|quivers)$/i.test(parsed.itemClass ?? '')) continue;
      worn[slot] = defenceGear(parsed);
      equipped.add(parsed.raw);
      saved.push(slot + ':' + entry.savedAt);
    }
    const targets = this.profile && this.build ? equipmentContext(this.profile,this.build,this.state.level) : [];
    const candidates: Candidate[] = [];
    for (const entry of this.items) {
      const p = entry.parsed;
      if (p.unidentified || equipped.has(p.raw) || !['Rare','Magic','Unique','Normal'].includes(p.rarity ?? '')) continue;
      const slots = slotsForItemClass(p.itemClass).filter(slot =>
        defensiveSlots.includes(slot) && (slot !== 'Offhand1' || /^(shields|bucklers|foci|quivers)$/i.test(p.itemClass ?? '')));
      if (!slots.length) continue;
      const candidate: Candidate = { ...defenceGear(p), id: entry.id, slots, captured: entry.at.toLocaleTimeString() };
      for (const target of targets) {
        if (!slots.includes(target.slot) || !target.target || !target.targetMatch) continue;
        const missing = compareToSlot(p,{ inventoryId:target.slot, levels:[1,100], mods:target.target.mods }).missing;
        const lost = missing.filter(line => !target.targetMatch!.missing.includes(line));
        if (lost.length) (candidate.lostTargets ??= {})[target.slot] = lost;
      }
      const price = entry.price.result;
      if (price?.kind === 'trade' && price.league === this.market.league) {
        const guide = priceEvidence(price).guide;
        if (guide) candidate.price = guide.typical;
      }
      candidates.push(candidate);
    }
    return { worn, candidates, fingerprint: saved.join('|') };
  }

  private equipmentView(): EquipmentSlotView[] {
    if (!this.profile) return [];
    return equipmentContext(this.profile, this.build, this.state.level).map((c) => {
      const v: EquipmentSlotView = { slot: c.slot, label: c.label, missing: c.targetMatch?.missing ?? [], moveTo: [] };
      if (c.equipped) {
        const kinds = slotsForItemClass(parseCached(c.equipped.text)?.itemClass);
        v.moveTo = kinds.filter((x) => x !== c.slot).map((x) => ({ slot: x, label: slotLabel(x) }));
        v.equipped = { name: c.equipped.name ?? c.equipped.base ?? '?', savedAt: c.equipped.savedAt };
        if (c.equipped.base && c.equipped.base !== v.equipped.name) v.equipped.base = c.equipped.base;
        if (c.equipped.rarity) v.equipped.rarity = c.equipped.rarity;
      }
      if (c.target) {
        v.target = {};
        if (c.target.unique) v.target.name = c.target.unique;
        if (c.target.base) v.target.base = c.target.base;
      }
      if (c.targetMatch) {
        const { missing: _m, ...match } = c.targetMatch;
        v.match = match;
      }
      return v;
    });
  }

  /* ---------------------------------------------------------------- */
  /* Items: one clipboard read per hotkey press, then fit and price.  */

  /**
   * Handle the clipboard text read by the item hotkey. Returns the item id, or
   * undefined when the text is not an item. Never reads the clipboard itself.
   */
  captureItem(text: string): number | undefined {
    const info = this.reads.clipboard;
    info.reads++;
    info.lastReadAt = new Date().toLocaleTimeString();
    if (!text.trim()) {
      info.lastResult = 'empty';
      this.captureMessage = 'Pano boş. Önce oyunda eşyanın üstüne gelip Ctrl+C yap, sonra kısayola bas.';
      this.emit('changed');
      return undefined;
    }
    const id = this.addItem(text);
    info.lastResult = id === undefined ? 'not-item' : 'item';
    this.emit('changed');
    return id;
  }

  private addItem(text: string): number | undefined {
    const parsed = looksLikeItemText(text) ? parseItemText(text) : null;
    if (!parsed) {
      this.captureMessage = 'Panodaki metin bir PoE2 eşyası değil. Oyunda eşyanın üstündeyken Ctrl+C yap.';
      return undefined;
    }
    this.captureMessage = undefined;
    const same = this.items.find((i) => i.parsed.raw === parsed.raw);
    if (same) {
      this.selectedItemId = same.id;
      return same.id;
    }
    const entry: CapturedItem = {
      id: this.nextItemId++,
      at: new Date(),
      parsed,
      fit: evaluateFit(parsed, this.build, this.state.level),
      price: { status: 'idle' },
      review: { status: 'idle' },
    };
    this.items = [entry, ...this.items].slice(0, MAX_ITEMS);
    this.selectedItemId = entry.id;
    if (this.settings.get().autoPrice) void this.priceItem(entry.id, true);
    return entry.id;
  }

  selectItem(id: number): void {
    const entry = this.items.find((i) => i.id === id);
    if (entry) {
      this.selectedItemId = id;
      // An item skipped because newer ones arrived is priced when the player opens it.
      if (entry.price.status === 'idle' && this.settings.get().autoPrice) void this.priceItem(id, true);
    }
    this.emit('changed');
  }

  private findItem(id: number | 'latest' | undefined): CapturedItem | undefined {
    if (id === undefined || id === 'latest') return this.items[0];
    return this.items.find((i) => i.id === id);
  }

  /**
   * One price lookup for an item (poe.ninja or one trade2 search + fetch).
   * Lookups run one at a time, newest first; an automatic one drops the older
   * automatic ones still waiting. Concurrent calls for one item share the request.
   */
  priceItem(id: number, auto = false, custom?: CustomTrade): Promise<void> {
    const entry = this.findItem(id);
    if (!entry) return Promise.resolve();
    if (entry.pricing) return entry.pricing;
    entry.price = { status: 'loading' };
    if (auto) this.priceQueue.dropAuto(entry.id);
    this.emit('changed');
    entry.pricing = new Promise<void>((resolve) => {
      this.priceQueue.add({
        id: entry.id,
        auto,
        run: async () => {
          try {
            await this.syncLeague();
            entry.price={status:'loading'};
            const league = this.settings.get().league;
            const result = await this.priceService.price(entry.parsed, league, custom);
            if (this.settings.get().league !== league) return;
            entry.price = { status: 'done', result, at: new Date().toLocaleTimeString() };
          } catch (err) {
            entry.price = { status: 'error', error: priceErrorMessage(err), at: new Date().toLocaleTimeString() };
          } finally {
            entry.pricing = undefined;
            resolve();
            this.emit('changed');
          }
        },
        cancel: () => {
          entry.price = { status: 'idle' };
          entry.pricing = undefined;
          resolve();
          this.emit('changed');
        },
      });
    });
    return entry.pricing;
  }

  /** In-overlay companion review with the user's API key. Runs only on the user's click. */
  reviewItem(id: number, context?:string): Promise<void> {
    const entry = this.findItem(id);
    if (!entry) return Promise.resolve();
    if (entry.reviewing) return entry.reviewing;
    const owner=this.profile?.character;
    const { ai: { model, effort }, league } = this.settings.get();
    const key = this.settings.getApiKey();
    if (!key) {
      entry.review = { status: 'error', error: NO_KEY_HINT };
      this.emit('changed');
      return Promise.resolve();
    }
    entry.review = { status: 'loading' };
    this.emit('changed');
    entry.reviewing = (async () => {
      try {
        if (entry.price.status === 'idle' || entry.pricing) await this.priceItem(entry.id);
        if (this.profile?.character!==owner || this.settings.get().league !== league || this.settings.get().ai.model !== model || this.settings.getApiKey() !== key) {
          entry.review = { status: 'idle' };
          return;
        }
        const reviewer = model === OPENAI_MODEL ? new OpenAIReviewer(key) : ClaudeReviewer.fromApiKey(key);
        const review = await reviewer.reviewItem({...this.reviewInputFor(entry), decisionContext:context}, { model, effort, language: this.settings.get().language });
        await this.settings.addAiUsage({ usd: review.usage.usd, inputTokens: review.usage.inputTokens, outputTokens: review.usage.outputTokens });
        if (this.settings.get().league !== league || owner!==this.profile?.character) return;
        entry.review = { status: 'done', result: review, at: new Date().toLocaleTimeString() };
      } catch (err) {
        const usage = (err as { usage?: { usd: number; inputTokens: number; outputTokens: number } }).usage;
        if (usage) await this.settings.addAiUsage(usage);
        entry.review = { status: 'error', error: err instanceof ReviewError ? err.message : `Hata: ${(err as Error).message}` };
      } finally {
        entry.reviewing = undefined;
        this.emit('changed');
      }
    })();
    return entry.reviewing;
  }

  private reviewInputFor(entry: CapturedItem) {
    const p = entry.price;
    const args: Parameters<typeof reviewInput>[0] = {
      league: this.settings.get().league,
      state: this.state,
      item: entry.parsed,
      capturedAt: entry.at,
      fit: evaluateFit(entry.parsed, this.build, this.state.level),
      vsEquipped: this.vsEquipped(entry.parsed),
    };
    if (this.profile) args.player = profileContext(this.profile);
    if (this.build) args.build = this.build;
    if (this.buildFile) args.buildFile = this.buildFile;
    if (p.status === 'done' && p.result) args.price = p.result;
    else if (p.status === 'error') args.price = { kind: 'error', message: p.error ?? '' };
    return reviewInput(args);
  }

  private bridgeHandlers(): BridgeHandlers {
    return {
      state: () => {
        const latest = this.items[0];
        return {
          app: { version: this.version, league: this.settings.get().league },
          character: characterContext(this.state),
          build: this.build
            ? { name: this.build.name, ascendancy: this.build.ascendancy, file: this.buildFile }
            : { loaded: false, message: this.buildError ?? 'Hedef build yüklü değil. Oyunda Build Planner’dan bir build seç.' },
          items: { count: this.items.length, latest: latest ? { id: latest.id, name: latest.parsed.name } : null },
          player: this.profile
            ? { character: this.profile.character, goalsSet: this.profile.goals.length > 0, equippedSlots: Object.keys(this.profile.equipment).length }
            : { message: NO_CHARACTER },
        };
      },
      profile: () => (this.profile ? profileContext(this.profile) : { message: NO_CHARACTER }),
      equipment: () =>
        this.profile
          ? {
              character: this.profile.character,
              level: this.state.level,
              build: this.build ? this.build.name : null,
              slots: equipmentContext(this.profile, this.build, this.state.level),
              howToSave: `Oyuncu karakter panelinde eşyanın üstünde Ctrl+C, sonra ${this.settings.get().overlay.equipHotkey} ile kaydeder.`,
            }
          : { message: NO_CHARACTER },
      updateProfile: async (patch) => {
        if (!this.profile) throw new BridgeHttpError(409, NO_CHARACTER);
        const clean: ProfilePatch = {};
        if (Array.isArray(patch.goals)) clean.goals = patch.goals.filter((g): g is string => typeof g === 'string');
        if (patch.focus === null || FOCUS_VALUES.includes(patch.focus as never)) clean.focus = patch.focus as ProfilePatch['focus'];
        for (const k of ['budget', 'playstyle', 'notes'] as const) {
          const v = patch[k];
          if (v === null || typeof v === 'string') clean[k] = v;
        }
        await this.updateProfile(clean, 'claude');
        return profileContext(this.profile!);
      },
      addAdvice: async ({ text, slot }) => {
        if (!this.profile) throw new BridgeHttpError(409, NO_CHARACTER);
        const id = await this.addAdvice(text, 'claude', slot);
        if (id === undefined) throw new BridgeHttpError(400, 'empty advice');
        return { id, saved: true };
      },
      setAdvice: async ({ id, status, outcome }) => {
        if (!this.profile) throw new BridgeHttpError(409, NO_CHARACTER);
        if (!ADVICE_STATUSES.includes(status as AdviceStatus)) throw new BridgeHttpError(400, 'bad status');
        const ok = await this.setAdviceStatus(id, status as AdviceStatus, 'claude', outcome);
        if (!ok) throw new BridgeHttpError(404, 'no such advice');
        return { id, status, saved: true };
      },
      build: () =>
        this.build
          ? buildContext(this.build, this.state.level, this.buildFile)
          : { loaded: false, message: this.buildError ?? 'Hedef build yüklü değil. Oyunda Build Planner’dan bir build seç.' },
      items: () => this.items.map((i) => ({ id: i.id, name: i.parsed.name, rarity: i.parsed.rarity, capturedAt: i.at.toISOString() })),
      item: (id) => {
        const entry = this.findItem(id);
        if (!entry) return undefined;
        return {
          id: entry.id,
          priceStatus: entry.price.status,
          craft: craftPlan(entry.parsed, evaluateFit(entry.parsed, this.build, this.state.level)),
          ...this.reviewInputFor(entry),
          modPool: poolFor(entry.parsed,craftPlan(entry.parsed)),
          recentOutcomes:this.profile?.advice.filter(a=>a.status!=='open').slice(-3),
        };
      },
      price: async ({ id, text }) => {
        let target = id;
        if (text) {
          target = this.addItem(text);
          this.emit('changed');
          if (target === undefined) return { kind: 'unpriced', reason: 'Metin bir PoE2 eşyası değil.' };
        }
        const entry = this.findItem(target);
        if (!entry) return { kind: 'unpriced', reason: 'Henüz yakalanmış eşya yok.' };
        if (entry.price.status !== 'done') await this.priceItem(entry.id);
        return entry.price.status === 'done' ? entry.price.result : { kind: 'error', message: entry.price.error };
      },
    };
  }

  private itemView(entry: CapturedItem): ItemView {
    const p = entry.parsed;
    const fit = evaluateFit(p, this.build, this.state.level);
    const fitView: ItemFitView = { verdict: fit.verdict, summary: fit.summary, matches: [], missing: [] };
    if (fit.best) {
      fitView.slot = fit.best.inventoryId;
      fitView.slotLabel = slotLabel(fit.best.inventoryId);
      const target = fit.best.uniqueName ?? fit.best.base;
      if (target) fitView.target = target;
      fitView.sameBase = fit.best.sameBase;
      fitView.matches = fit.best.matches;
      fitView.missing = fit.best.missing;
    }
    const craft=craftPlan(p,fit);
    const view: ItemView = {
      pool:poolFor(p,craft),
      craftBlocked:/^(Mirrored|Sanctified)$/m.test(p.raw),
      tradeRows: editorRows(p),
      id: entry.id,
      capturedAt: entry.at.toLocaleTimeString(),
      name: p.name ?? p.base ?? '?',
      corrupted: p.corrupted,
      unidentified: p.unidentified,
      advanced: p.advanced,
      mods: [...p.implicitMods, ...p.runeMods, ...p.enchantMods, ...p.secondaryMods, ...p.explicitMods].map((m) => ({ text: m.text, source: m.source, flags: m.flags })),
      fit: fitView,
      vsEquipped: this.vsEquipped(p),
      equipSlots: slotsForItemClass(p.itemClass).map((slot) => {
        const worn = this.profile?.equipment[slot];
        const o: ItemView['equipSlots'][number] = { slot, label: slotLabel(slot) };
        if (worn) {
          const wp = parseCached(worn.text);
          o.occupied = wp?.name ?? wp?.base ?? '?';
          if (worn.text.trim() === p.raw.trim()) o.current = true;
        }
        return o;
      }),
      price: structuredClone(entry.price) as ItemView['price'],
      review: { status: entry.review.status },
      craft,
    };
    if (p.base && p.base !== view.name) view.base = p.base;
    if (p.itemClass) view.itemClass = p.itemClass;
    if (p.rarity) view.rarity = p.rarity;
    if (p.itemLevel !== undefined) view.itemLevel = p.itemLevel;
    if (p.quality !== undefined) view.quality = p.quality;
    const r = entry.review;
    if (r.error) view.review.error = r.error;
    if (r.at) view.review.at = r.at;
    if (r.result) {
      const { usage, ...rest } = r.result;
      view.review.result = { ...rest, costUsd: usage.usd };
    }
    return view;
  }

  async detectPaths(): Promise<DetectedPaths> {
    return detectAll();
  }

  private checkingUpgrades = false;
  async checkUpgrades(league: unknown, specs: unknown): Promise<CheckResponse> {
    await this.syncLeague();
    const results:CheckResponse['results'] = [];
    if (this.checkingUpgrades) return {results,error:'Önceki arama sürüyor.'};
    if (typeof league !== 'string' || !league.trim() || league!==this.settings.get().league ||
        !Array.isArray(specs) || !specs.length || specs.length>3 || !specs.every(validSpec))
      return {results,error:'Lig ve filtreleri kontrol et.'};
    this.checkingUpgrades = true;
    const trade = new Trade2SearchClient(this.http);
    try {
      for (const spec of specs) {
        if (league!==this.settings.get().league) return {results,error:'Lig değişti.'};
        results.push(await checkSlot(trade,league,spec));
      }
      return {results};
    } catch (err) {
      return {results,error:priceErrorMessage(err)};
    } finally {
      this.checkingUpgrades = false;
    }
  }

  async rewardPrices(categories:string[]):Promise<import('../shared/rewards').Quotes>{
    await this.syncLeague();
    const league=this.settings.get().league;
    const ninja=new PoeNinjaClient(this.http);
    const prices:Record<string,number>={divine:1};
    const failed:string[]=[];
    for(const cat of new Set(['Currency',...categories])){
      if(league!==this.settings.get().league)throw Error('league');
      try{
        const data=await ninja.exchangeOverview(league,cat);
        if(cat==='Currency'){
          for(const key of ['chaos','exalted']){
            const rate=data.core.rates[key];
            if(data.core.primary==='divine' && rate && rate>0)prices[key]=1/rate;
          }
        }
        for(const p of normalizeOmens(data)){
          const value=p.valueIn.divine;
          if(value && Number.isFinite(value)&&value>0)prices[p.id]=value;
        }
      }catch{failed.push(cat);}
    }
    return {league,prices,failed,at:new Date().toLocaleTimeString()};
  }

  async refreshMarket(): Promise<void> {
    await this.syncLeague();
    const league = this.settings.get().league;
    const ninja = new PoeNinjaClient(this.http);
    const trade = new Trade2Client(this.http);
    const errors: string[] = [];
    try {
      const leagues = await trade.leagues();
      this.market.leagues = leagues.map((l) => l.id);
    } catch (err) {
      errors.push(`trade2: ${(err as Error).message}`);
    }
    try {
      const prices = await ninja.currencyPrices(league);
      const omens=await ninja.exchangeOverview(league,'Ritual').then(normalizeOmens).catch(()=>[]);
      prices.push(...omens.filter(x=>/^Omen of (Sinistral|Dextral) Exaltation$/i.test(x.name)));
      if (league !== this.settings.get().league) return;
      this.market.currencies = prices.filter((p, i) => i < 12 || /^Omen of (Sinistral|Dextral) Exaltation$/i.test(p.name) || /^(divine|exalted|chaos|annul|regal|alchemy|aug|transmute|vaal)$/.test(p.id)).map((p) => {
        const c: MarketView['currencies'][number] = { id: p.id, name: p.name, value: p.value, primary: p.primary };
        if (p.valueIn['divine'] !== undefined) c.divine = p.valueIn['divine'];
        if (p.valueIn['exalted'] !== undefined) c.exalted = p.valueIn['exalted'];
        return c;
      });
      this.market.updatedAt = new Date().toLocaleTimeString();
    } catch (err) {
      errors.push(`poe.ninja: ${(err as Error).message}`);
    }
    if(league!==this.settings.get().league)return;
    this.market.league = league;
    this.market.error = errors.length ? errors.join(' · ') : undefined;
    this.emit('changed');
  }

  private buildView(): BuildView | undefined {
    if (!this.build || !this.buildFile) return undefined;
    const b = this.state.level ? buildAtLevel(this.build, this.state.level) : this.build;
    const view: BuildView = {
      name: b.name,
      fileName: this.buildFile,
      skills: b.skills.map((s) => ({ name: s.name, supports: s.supports.map((x) => x.name) })),
      passiveCount: b.passives.length,
    };
    if (b.ascendancy) view.ascendancy = b.ascendancy;
    return view;
  }

  snapshot(): AppSnapshot {
    const pub = this.settings.getPublic();
    const snap: AppSnapshot = {
      version: this.version,
      hotkeyRegistered: this.hotkeyRegistered,
      rewardRegistered:this.rewardRegistered,
      itemHotkeyRegistered: this.itemHotkeyRegistered,
      equipHotkeyRegistered: this.equipHotkeyRegistered,
      clickThroughHotkeyRegistered: this.clickThroughHotkeyRegistered,
      settings: {
        clientLogPath: pub.clientLogPath,
        buildPlannerDir: pub.buildPlannerDir,
        league: pub.league,
        autoLeague: pub.autoLeague,
        overlay: pub.overlay,
        networkContact: pub.networkContact,
        language: pub.language,
        autoPrice: pub.autoPrice,
        levelReminders: pub.levelReminders,
        ai: pub.ai,
        aiUsage: pub.aiUsage,
        mcpBridge: pub.mcpBridge,
        updateCheck: pub.updateCheck,
        hasApiKey: pub.hasApiKey,
        secretStorageAvailable: pub.secretStorageAvailable,
      },
      state: {
        afk: this.state.afk,
        deaths: this.state.deaths,
        lastDeath: this.liveDeath,
        ...(this.profile?.imported?.level && this.state.level===undefined && (!this.state.character||this.state.character===this.profile.character) ? {character:this.profile.character,characterClass:this.profile.imported.heroClass,level:this.profile.imported.level}:{}),
        ...(this.state.character !== undefined && { character: this.state.character }),
        ...(this.state.characterClass !== undefined && { characterClass: this.state.characterClass }),
        ...(this.state.level !== undefined && { level: this.state.level }),
        ...(this.state.areaId !== undefined && { areaId: this.state.areaId }),
        ...(this.state.areaLevel !== undefined && { areaLevel: this.state.areaLevel }),
        ...(this.state.zoneName !== undefined && { zoneName: this.state.zoneName }),
        ...(this.state.activeBuildPath !== undefined && { activeBuildPath: this.state.activeBuildPath }),
      },
      activity: this.activity,
      reads: structuredClone(this.reads),
      market: structuredClone(this.market),
      aiAvailable: pub.hasApiKey,
      itemHistory: this.items.map(
        (i): ItemHistoryEntry => ({
          id: i.id,
          name: i.parsed.name ?? i.parsed.base ?? '?',
          capturedAt: i.at.toLocaleTimeString(),
          ...(i.parsed.rarity !== undefined && { rarity: i.parsed.rarity }),
        }),
      ),
      claudeExtension: { available: Boolean(this.extensionPath), ...(this.extensionPath && { path: this.extensionPath }) },
      equipment: this.equipmentView(),
      update: { ...this.update },
    };
    const profile = this.profileView();
    if (profile) {
      snap.profile = profile;
      snap.defence = this.defenceView();
    }
    if (this.equipMessage) snap.equipMessage = this.equipMessage;
    const lv = this.levelUpView();
    if (lv) snap.levelUp = lv;
    const selected = this.findItem(this.selectedItemId) ?? this.items[0];
    if (selected) snap.item = this.itemView(selected);
    if (this.captureMessage) snap.captureMessage = this.captureMessage;
    const bv = this.buildView();
    if (bv) snap.build = bv;
    if (this.buildError) snap.buildError = this.buildError;
    return snap;
  }
}

const NO_CHARACTER =
  'Karakter henüz bilinmiyor: Client.txt karakter adını yalnızca level atlayınca ya da ölünce yazar. Ekipman sekmesinden karakter adını elle girebilirsin.';

function priceErrorMessage(err: unknown): string {
  if (err instanceof RateLimitedError) {
    const sec = Math.ceil(err.retryAfterSec);
    return `Trade sitesi hız sınırı: ${sec} sn sonra tekrar dene.`;
  }
  if (err instanceof HttpError) {
    if (err.status === 403) return 'Trade sitesi isteği reddetti (403).';
    if (err.status === 400) return 'Trade sitesi aramayı kabul etmedi (400); eşya metni beklenmedik olabilir.';
    return `Fiyat kaynağı hata verdi (${err.status}).`;
  }
  return `Fiyat alınamadı: ${(err as Error).message}`;
}
