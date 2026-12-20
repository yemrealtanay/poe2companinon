import { EventEmitter } from 'node:events';
import { basename, join } from 'node:path';
import { NullAdvisor, type Advisor } from '../core/ai/advisor';
import { buildAtLevel, listBuildFiles, loadBuildFile, type Build } from '../core/buildplanner';
import {
  describeEvent,
  initialGameState,
  LogTailer,
  parseClientLogLine,
  reduceGameState,
  type ClientLogEvent,
  type GameState,
} from '../core/clientlog';
import { buildUserAgent, HttpClient, PoeNinjaClient, Trade2Client, type FetchLike } from '../core/market';
import { SettingsStore, type SettingsPatch } from '../core/settings/store';
import type { ActivityItem, AppSnapshot, BuildView, DetectedPaths, MarketView, ReadsInfo } from '../shared/ipc';
import { detectAll } from './probe';

const MAX_ACTIVITY = 40;
const MARKET_HOSTS = ['poe.ninja', 'www.pathofexile.com'];

interface ControllerEvents {
  changed: [];
}

/**
 * Owns the app's state: settings, the Client.txt tailer, the active build
 * and market data. The Electron layer (index.ts) only wires windows and IPC.
 */
export class AppController extends EventEmitter<ControllerEvents> {
  private state: GameState = initialGameState();
  private activity: ActivityItem[] = [];
  private tailer: LogTailer | null = null;
  private build: Build | undefined;
  private buildFile: string | undefined;
  private buildError: string | undefined;
  private reads: ReadsInfo;
  private market: MarketView;
  private http: HttpClient;
  private advisor: Advisor = new NullAdvisor();
  hotkeyRegistered = false;

  constructor(
    readonly settings: SettingsStore,
    readonly version: string,
  ) {
    super();
    this.http = this.createHttp();
    this.market = { league: 'Standard', leagues: [], currencies: [] };
    this.reads = {
      clientLog: { path: '', autoDetected: false, status: 'not-configured', bytesOffset: 0, linesSeen: 0, eventsSeen: 0 },
      buildPlanner: { dir: '', autoDetected: false, status: 'not-configured', fileCount: 0 },
      clipboard: {
        status: 'off',
        note: 'Faz 0 panoyu ve ekranı hiç okumaz. Faz 1: yalnızca sen eşya kısayoluna bastığında, basış başına bir kez.',
      },
      network: { hosts: MARKET_HOSTS, userAgent: this.userAgent(), recent: [] },
    };
  }

  private userAgent(): string {
    return buildUserAgent(this.version, this.settings.get().networkContact);
  }

  private createHttp(): HttpClient {
    const base = globalThis.fetch as unknown as FetchLike;
    const logged: FetchLike = async (url, init) => {
      const at = new Date().toLocaleTimeString();
      try {
        const res = await base(url, init);
        this.logRequest(url, String(res.status), at);
        return res;
      } catch (err) {
        this.logRequest(url, `hata: ${(err as Error).message}`, at);
        throw err;
      }
    };
    return new HttpClient({ userAgent: this.userAgent(), fetch: logged, minIntervalMs: 1500 });
  }

  private logRequest(url: string, status: string, at: string): void {
    this.reads.network.recent = [{ url, status, at }, ...this.reads.network.recent].slice(0, 10);
    this.emit('changed');
  }

  async start(): Promise<void> {
    await this.settings.load();
    this.market.league = this.settings.get().league;
    await this.applySources();
  }

  stop(): void {
    this.tailer?.stop();
    this.tailer = null;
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

  private startTailer(path: string, autoDetected: boolean): void {
    this.tailer?.stop();
    this.tailer = null;
    this.state = initialGameState();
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
      if (info.status !== 'error') info.status = 'reading';
      info.bytesOffset = tailer.offset;
      this.emit('changed');
    });
  }

  private onEvent(ev: ClientLogEvent, backfill: boolean): void {
    const prevBuild = this.state.activeBuildPath;
    const prevLevel = this.state.level;
    this.state = reduceGameState(this.state, ev);
    this.reads.clientLog.eventsSeen++;
    if (this.tailer) this.reads.clientLog.bytesOffset = this.tailer.offset;
    this.activity = [{ type: ev.type, timestamp: ev.timestamp, text: describeEvent(ev) }, ...this.activity].slice(0, MAX_ACTIVITY);

    if (this.state.activeBuildPath && this.state.activeBuildPath !== prevBuild) {
      void this.loadActiveBuild(this.state.activeBuildPath);
    }
    if (!backfill && this.state.level !== prevLevel) {
      // Faz 2 hook: level-up triggers for the build advisor go here.
    }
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

  async updateSettings(patch: SettingsPatch): Promise<void> {
    const before = this.settings.get();
    const after = await this.settings.update(patch);
    if (after.networkContact !== before.networkContact) {
      this.http = this.createHttp();
      this.reads.network.userAgent = this.userAgent();
    }
    if (after.league !== before.league) {
      this.market = { league: after.league, leagues: this.market.leagues, currencies: [] };
    }
    if (after.clientLogPath !== before.clientLogPath || after.buildPlannerDir !== before.buildPlannerDir) {
      this.build = undefined;
      this.wantedBuild = undefined;
      await this.applySources();
    }
    this.emit('changed');
  }

  async detectPaths(): Promise<DetectedPaths> {
    return detectAll();
  }

  /** Fetch leagues and currency prices. Only called on an explicit user action. */
  async refreshMarket(): Promise<void> {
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
      this.market.currencies = prices.slice(0, 12).map((p) => {
        const c: MarketView['currencies'][number] = { id: p.id, name: p.name, value: p.value, primary: p.primary };
        if (p.valueIn['exalted'] !== undefined) c.exalted = p.valueIn['exalted'];
        return c;
      });
      this.market.updatedAt = new Date().toLocaleTimeString();
    } catch (err) {
      errors.push(`poe.ninja: ${(err as Error).message}`);
    }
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
      settings: {
        clientLogPath: pub.clientLogPath,
        buildPlannerDir: pub.buildPlannerDir,
        league: pub.league,
        overlay: pub.overlay,
        networkContact: pub.networkContact,
        hasApiKey: pub.hasApiKey,
        secretStorageAvailable: pub.secretStorageAvailable,
      },
      state: {
        afk: this.state.afk,
        deaths: this.state.deaths,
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
      aiAvailable: this.advisor.available,
    };
    const bv = this.buildView();
    if (bv) snap.build = bv;
    if (this.buildError) snap.buildError = this.buildError;
    return snap;
  }
}
