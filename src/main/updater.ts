import { app } from 'electron';
import { autoUpdater } from 'electron-updater';
import { fetchLatestRelease, isNewer } from '../core/update';
import type { AppController } from './controller';

const FIRST_CHECK_MS = 20_000;
const EVERY_MS = 6 * 60 * 60 * 1000;

/**
 * New versions from GitHub releases.
 *
 * - The check is one GitHub API request (at start and every 6 hours when
 *   "Yeni sürümü otomatik kontrol et" is on, or when the user asks).
 * - Installer (NSIS) builds download only when the user presses "İndir" and
 *   install when they press "Yeniden başlat" (or on the next quit).
 * - The portable build cannot replace itself: it shows the download link.
 * - Running from source never updates.
 */
export class Updater {
  private timer: NodeJS.Timeout | null = null;
  private checking: Promise<void> | null = null;
  readonly mode: 'installer' | 'portable' | 'dev';

  constructor(private readonly controller: AppController) {
    this.mode = !app.isPackaged ? 'dev' : process.env['PORTABLE_EXECUTABLE_DIR'] ? 'portable' : 'installer';
    controller.setUpdate({ mode: this.mode, status: this.mode === 'dev' ? 'off' : 'idle' });
    if (this.mode === 'installer') this.wireAutoUpdater();
  }

  start(): void {
    if (this.mode === 'dev') return;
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
    this.controller.setUpdate({ status: 'checking', error: undefined });
    this.checking = (async () => {
      try {
        const latest = await fetchLatestRelease(this.controller.loggedFetch as never, this.controller.userAgent());
        const at = new Date().toLocaleTimeString();
        if (!latest || !isNewer(latest.version, this.controller.version)) {
          this.controller.setUpdate({ status: 'none', checkedAt: at, latest: latest?.version });
          return;
        }
        this.controller.setUpdate({
          status: 'available',
          checkedAt: at,
          latest: latest.version,
          notes: latest.notes,
          url: latest.url,
          downloadUrl: this.mode === 'portable' ? latest.assets.portable : latest.assets.setup,
        });
      } catch (err) {
        this.controller.setUpdate({ status: 'error', error: `Güncelleme kontrol edilemedi: ${(err as Error).message}` });
      } finally {
        this.checking = null;
      }
    })();
    return this.checking;
  }

  /** Installer builds: download in the background (the user pressed "İndir"). */
  async download(): Promise<void> {
    if (this.mode !== 'installer') return;
    const s = this.controller.update.status;
    if (s === 'downloading' || s === 'ready') return;
    this.controller.setUpdate({ status: 'downloading', percent: 0, error: undefined });
    try {
      const r = await autoUpdater.checkForUpdates();
      if (!r?.isUpdateAvailable) {
        this.controller.setUpdate({ status: 'none', percent: undefined });
        return;
      }
      await autoUpdater.downloadUpdate();
    } catch (err) {
      this.controller.setUpdate({ status: 'error', percent: undefined, error: `İndirilemedi: ${(err as Error).message}` });
    }
  }

  /** Installer builds: quit, install silently with the previous choices, start again. */
  install(): void {
    if (this.mode !== 'installer' || this.controller.update.status !== 'ready') return;
    setImmediate(() => autoUpdater.quitAndInstall(true, true));
  }

  private wireAutoUpdater(): void {
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.allowPrerelease = false;
    autoUpdater.logger = null;
    autoUpdater.on('download-progress', (p: { percent: number }) => {
      this.controller.setUpdate({ status: 'downloading', percent: Math.round(p.percent) });
    });
    autoUpdater.on('update-downloaded', (info: { version: string }) => {
      this.controller.setUpdate({ status: 'ready', percent: 100, latest: info.version });
    });
    autoUpdater.on('error', (err: Error) => {
      if (this.controller.update.status === 'downloading') {
        this.controller.setUpdate({ status: 'error', percent: undefined, error: `İndirilemedi: ${err.message}` });
      }
    });
  }
}
