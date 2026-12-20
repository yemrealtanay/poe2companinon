import { app, Notification } from 'electron';
import { autoUpdater } from 'electron-updater';
import {
  cleanupPortable,
  downloadVerified,
  fetchLatestRelease,
  isNewer,
  portablePaths,
  swapPortable,
  type ReleaseInfo,
} from '../core/update';
import type { AppController } from './controller';

const FIRST_CHECK_MS = 20_000;
const EVERY_MS = 6 * 60 * 60 * 1000;

/**
 * New versions from GitHub releases.
 *
 * - The check is one GitHub API request (at start and every 6 hours when
 *   "Yeni sürümü otomatik kontrol et" is on, or when the user asks). A new
 *   version shows a banner in the overlay and one Windows notification.
 * - "Güncelle" downloads and then restarts into the new version. Nothing is
 *   downloaded without that click.
 * - Installer (NSIS) builds use electron-updater (sha512 from latest.yml).
 * - The portable build downloads its new exe next to itself, checks GitHub's
 *   sha256 digest and swaps the files on restart.
 * - Running from source never updates.
 */
export class Updater {
  private timer: NodeJS.Timeout | null = null;
  private checking: Promise<void> | null = null;
  private release: ReleaseInfo | undefined;
  private installWhenReady = false;
  private notified = new Set<string>();
  readonly mode: 'installer' | 'portable' | 'dev';
  /** The portable exe the user started (not the unpacked copy in %TEMP%). */
  private readonly portableExe: string | undefined;

  constructor(
    private readonly controller: AppController,
    private readonly showOverlay: () => void = () => undefined,
  ) {
    this.portableExe = process.env['PORTABLE_EXECUTABLE_FILE'] || undefined;
    this.mode = !app.isPackaged ? 'dev' : process.env['PORTABLE_EXECUTABLE_DIR'] ? 'portable' : 'installer';
    controller.setUpdate({ mode: this.mode, status: this.mode === 'dev' ? 'off' : 'idle' });
    if (this.mode === 'installer') this.wireAutoUpdater();
  }

  start(): void {
    if (this.mode === 'dev') return;
    if (this.mode === 'portable' && this.portableExe) {
      const exe = this.portableExe;
      setTimeout(() => void cleanupPortable(exe), 15_000);
    }
    setTimeout(() => this.scheduled(), FIRST_CHECK_MS);
    this.timer = setInterval(() => this.scheduled(), EVERY_MS);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private scheduled(): void {
    const s = this.controller.update.status;
    if (!this.controller.settings.get().updateCheck || s === 'downloading' || s === 'ready') return;
    void this.check();
  }

  /** One GitHub API request; concurrent calls share it. */
  check(): Promise<void> {
    if (this.mode === 'dev') {
      this.controller.setUpdate({ status: 'off', error: 'Kaynak koddan çalışıyor; güncelleme yok.' });
      return Promise.resolve();
    }
    if (this.checking) return this.checking;
    const s = this.controller.update.status;
    if (s === 'downloading' || s === 'ready') return Promise.resolve();
    this.controller.setUpdate({ status: 'checking', error: undefined });
    this.checking = (async () => {
      try {
        const latest = await fetchLatestRelease(this.controller.loggedFetch as never, this.controller.userAgent());
        const at = new Date().toLocaleTimeString();
        if (!latest || !isNewer(latest.version, this.controller.version)) {
          this.release = undefined;
          this.controller.setUpdate({ status: 'none', checkedAt: at, latest: latest?.version, selfUpdate: undefined });
          return;
        }
        this.release = latest;
        this.controller.setUpdate({
          status: 'available',
          checkedAt: at,
          latest: latest.version,
          notes: latest.notes,
          url: latest.url,
          downloadUrl: this.mode === 'portable' ? latest.assets.portable : latest.assets.setup,
          selfUpdate: this.canSelfUpdate(latest),
        });
        this.notify(latest.version);
      } catch (err) {
        this.controller.setUpdate({
          status: 'error',
          error: `Güncelleme kontrol edilemedi: ${(err as Error).message}`,
          downloadUrl: undefined,
          selfUpdate: undefined,
        });
      } finally {
        this.checking = null;
      }
    })();
    return this.checking;
  }

  private canSelfUpdate(r: ReleaseInfo): boolean {
    if (this.mode === 'installer') return Boolean(r.assets.setup);
    return Boolean(this.mode === 'portable' && this.portableExe && r.assets.portable && r.digests.portable);
  }

  /** The one-click path: download, then restart into the new version. */
  async update(): Promise<void> {
    if (this.controller.update.status === 'ready') return this.install();
    this.installWhenReady = true;
    await this.download();
  }

  /** Download in the background (only after the user's click). */
  async download(): Promise<void> {
    const s = this.controller.update.status;
    if (s === 'downloading' || s === 'ready' || this.mode === 'dev') return;
    this.controller.setUpdate({ status: 'downloading', percent: 0, error: undefined });
    try {
      if (this.mode === 'installer') {
        const r = await autoUpdater.checkForUpdates();
        if (!r?.isUpdateAvailable) {
          this.installWhenReady = false;
          this.controller.setUpdate({ status: 'none', percent: undefined });
          return;
        }
        await autoUpdater.downloadUpdate(); // → 'update-downloaded'
        return;
      }
      const r = this.release;
      if (!this.portableExe || !r?.assets.portable || !r.digests.portable) throw new Error('bu sürüm uygulama içinden güncellenemiyor');
      await downloadVerified(this.controller.loggedFetch as never, {
        url: r.assets.portable,
        sha256: r.digests.portable,
        size: r.sizes.portable,
        dest: portablePaths(this.portableExe).update,
        userAgent: this.controller.userAgent(),
        onProgress: (percent) => this.controller.setUpdate({ status: 'downloading', percent }),
      });
      this.ready(r.version);
    } catch (err) {
      this.installWhenReady = false;
      this.controller.setUpdate({ status: 'error', percent: undefined, error: downloadError(err as NodeJS.ErrnoException) });
    }
  }

  private ready(version: string): void {
    this.controller.setUpdate({ status: 'ready', percent: 100, latest: version });
    if (this.installWhenReady) void this.install();
  }

  /** Quit and start the new version (installer: silent install with the previous choices). */
  async install(): Promise<void> {
    if (this.controller.update.status !== 'ready') return;
    if (this.mode === 'installer') {
      setImmediate(() => autoUpdater.quitAndInstall(true, true));
      return;
    }
    if (this.mode !== 'portable' || !this.portableExe) return;
    try {
      await swapPortable(this.portableExe);
    } catch (err) {
      this.installWhenReady = false;
      this.controller.setUpdate({ status: 'error', error: downloadError(err as NodeJS.ErrnoException) });
      return;
    }
    app.relaunch({ execPath: this.portableExe, args: [] });
    app.quit();
  }

  private notify(version: string): void {
    if (this.notified.has(version) || !Notification.isSupported()) return;
    this.notified.add(version);
    const n = new Notification({
      title: `PoE2 Companion ${version} çıktı`,
      body: this.controller.update.selfUpdate ? 'Overlay’deki “Güncelle” ile tek tıkla kurulur.' : 'Overlay’de indirme bağlantısı var.',
      silent: true,
    });
    n.on('click', () => this.showOverlay());
    n.show();
  }

  private wireAutoUpdater(): void {
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.allowPrerelease = false;
    autoUpdater.logger = null;
    autoUpdater.on('download-progress', (p: { percent: number }) => {
      this.controller.setUpdate({ status: 'downloading', percent: Math.min(99, Math.round(p.percent)) });
    });
    autoUpdater.on('update-downloaded', (info: { version: string }) => this.ready(info.version));
    autoUpdater.on('error', (err: Error) => {
      if (this.controller.update.status === 'downloading') {
        this.installWhenReady = false;
        this.controller.setUpdate({ status: 'error', percent: undefined, error: `İndirilemedi: ${err.message}` });
      }
    });
  }
}

function downloadError(err: NodeJS.ErrnoException): string {
  if (err.code === 'EPERM' || err.code === 'EACCES' || err.code === 'EBUSY') {
    return 'Exe’nin bulunduğu klasöre yazılamadı. Yeni sürümü indirme bağlantısından al ya da exe’yi yazılabilir bir klasöre (ör. Masaüstü) taşı.';
  }
  return `İndirilemedi: ${err.message}`;
}
