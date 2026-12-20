import { EventEmitter } from 'node:events';
import { basename, dirname, join } from 'node:path';
import { NO_KEY_HINT, type ItemReview } from '../core/ai/advisor';
import { ClaudeReviewer, ReviewError } from '../core/ai/claude';
import { buildContext, characterContext, reviewInput } from '../core/ai/context';
import { BridgeServer, type BridgeHandlers } from '../core/bridge';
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
import { evaluateFit, looksLikeItemText, parseItemText, slotLabel, type ItemFit, type ParsedItem } from '../core/item';
import {
  buildUserAgent,
  HttpClient,
  HttpError,
  ItemPriceService,
  PoeNinjaClient,
  RateLimitedError,
  Trade2Client,
  Trade2SearchClient,
  type FetchLike,
  type ItemPriceResult,
} from '../core/market';
import { SettingsStore, type SettingsPatch } from '../core/settings/store';
import type {
  ActivityItem,
  AppSnapshot,
  BuildView,
  DetectedPaths,
  ItemFitView,
  ItemHistoryEntry,
  ItemView,
  MarketView,
  ReadsInfo,
  TaskState,
} from '../shared/ipc';
import { detectAll } from './probe';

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
  private selectedItemId: number | undefined;
  private nextItemId = 1;
  private captureMessage: string | undefined;
  private bridge: BridgeServer;
  hotkeyRegistered = false;
  itemHotkeyRegistered = false;
  /** Path of the bundled .mcpb, set by the Electron layer when it exists. */
  extensionPath: string | undefined;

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
        status: 'on-hotkey',
        hotkey: '',
        note: 'Pano yalnızca sen eşya kısayoluna bastığında, basış başına bir kez okunur. Uygulama oyuna hiçbir tuş göndermez: Ctrl+C’yi sen yaparsın. Ekran hiç okunmaz.',
        reads: 0,
      },
      bridge: { status: 'off', requests: 0 },
      network: { hosts: MARKET_HOSTS, userAgent: this.userAgent(), recent: [] },
    };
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
    this.reads.clipboard.hotkey = this.settings.get().overlay.itemHotkey;
    this.updateHosts();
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
    if (this.settings.getPublic().hasApiKey) hosts.push(`${AI_HOST} (yalnızca “Companion yorumu al” ile)`);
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
    if (after.mcpBridge !== before.mcpBridge) await this.applyBridge();
    this.reads.clipboard.hotkey = after.overlay.itemHotkey;
    this.emit('changed');
  }

  /** Called after the API key was set or cleared. */
  apiKeyChanged(): void {
    this.updateHosts();
    this.emit('changed');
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
    if (this.settings.get().autoPrice) void this.priceItem(entry.id);
    return entry.id;
  }

  selectItem(id: number): void {
    if (this.items.some((i) => i.id === id)) this.selectedItemId = id;
    this.emit('changed');
  }

  private findItem(id: number | 'latest' | undefined): CapturedItem | undefined {
    if (id === undefined || id === 'latest') return this.items[0];
    return this.items.find((i) => i.id === id);
  }

  /** One price lookup for an item (poe.ninja or one trade2 search + fetch). Concurrent calls share the request. */
  priceItem(id: number): Promise<void> {
    const entry = this.findItem(id);
    if (!entry) return Promise.resolve();
    if (entry.pricing) return entry.pricing;
    entry.price = { status: 'loading' };
    this.emit('changed');
    entry.pricing = (async () => {
      try {
        const result = await this.priceService.price(entry.parsed, this.settings.get().league);
        entry.price = { status: 'done', result, at: new Date().toLocaleTimeString() };
      } catch (err) {
        entry.price = { status: 'error', error: priceErrorMessage(err), at: new Date().toLocaleTimeString() };
      } finally {
        entry.pricing = undefined;
        this.emit('changed');
      }
    })();
    return entry.pricing;
  }

  /** In-overlay companion review with the user's API key. Runs only on the user's click. */
  reviewItem(id: number): Promise<void> {
    const entry = this.findItem(id);
    if (!entry) return Promise.resolve();
    if (entry.reviewing) return entry.reviewing;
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
        const { model, effort } = this.settings.get().ai;
        const review = await ClaudeReviewer.fromApiKey(key).reviewItem(this.reviewInputFor(entry), { model, effort });
        await this.settings.addAiUsage({ usd: review.usage.usd, inputTokens: review.usage.inputTokens, outputTokens: review.usage.outputTokens });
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
    };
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
        };
      },
      build: () =>
        this.build
          ? buildContext(this.build, this.state.level, this.buildFile)
          : { loaded: false, message: this.buildError ?? 'Hedef build yüklü değil. Oyunda Build Planner’dan bir build seç.' },
      items: () => this.items.map((i) => ({ id: i.id, name: i.parsed.name, rarity: i.parsed.rarity, capturedAt: i.at.toISOString() })),
      item: (id) => {
        const entry = this.findItem(id);
        if (!entry) return undefined;
        return { id: entry.id, priceStatus: entry.price.status, ...this.reviewInputFor(entry) };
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
    const view: ItemView = {
      id: entry.id,
      capturedAt: entry.at.toLocaleTimeString(),
      name: p.name ?? p.base ?? '?',
      corrupted: p.corrupted,
      unidentified: p.unidentified,
      advanced: p.advanced,
      mods: [...p.implicitMods, ...p.runeMods, ...p.enchantMods, ...p.secondaryMods, ...p.explicitMods].map((m) => ({ text: m.text, source: m.source, flags: m.flags })),
      fit: fitView,
      price: structuredClone(entry.price) as ItemView['price'],
      review: { status: entry.review.status },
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
      itemHotkeyRegistered: this.itemHotkeyRegistered,
      settings: {
        clientLogPath: pub.clientLogPath,
        buildPlannerDir: pub.buildPlannerDir,
        league: pub.league,
        overlay: pub.overlay,
        networkContact: pub.networkContact,
        autoPrice: pub.autoPrice,
        ai: pub.ai,
        aiUsage: pub.aiUsage,
        mcpBridge: pub.mcpBridge,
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
    };
    const selected = this.findItem(this.selectedItemId) ?? this.items[0];
    if (selected) snap.item = this.itemView(selected);
    if (this.captureMessage) snap.captureMessage = this.captureMessage;
    const bv = this.buildView();
    if (bv) snap.build = bv;
    if (this.buildError) snap.buildError = this.buildError;
    return snap;
  }
}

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
