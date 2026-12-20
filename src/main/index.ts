import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  app,
  BrowserWindow,
  clipboard,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  safeStorage,
  screen,
  shell,
  Tray,
} from 'electron';
import { SecretStorageUnavailableError, SettingsStore, type SecretCodec } from '../core/settings/store';
import { IPC, type SettingsPatchView } from '../shared/ipc';
import { AppController } from './controller';

/*
 * GGG third-party policy, enforced by design:
 * - no game memory access, no input injection, no macros;
 * - one global hotkey = one action: show/hide the overlay, or read the
 *   clipboard once (the user presses Ctrl+C in game themselves; we never send
 *   keys to the game);
 * - the screen is never read;
 * - everything read from disk is listed in the "Ne okuyorum?" panel.
 */

declare const __APP_VERSION__: string;

const isDev = !app.isPackaged && Boolean(process.env['ELECTRON_RENDERER_URL']);

let overlay: BrowserWindow | null = null;
let tray: Tray | null = null;
let controller: AppController;
let registeredHotkey: string | null = null;
let registeredItemHotkey: string | null = null;

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

const codec: SecretCodec = {
  isAvailable: () => safeStorage.isEncryptionAvailable(),
  encrypt: (s) => safeStorage.encryptString(s),
  decrypt: (b) => safeStorage.decryptString(b),
};

function resource(name: string): string {
  return app.isPackaged ? join(process.resourcesPath, name) : join(__dirname, '../../resources', name);
}

function createOverlay(): BrowserWindow {
  const { workArea } = screen.getPrimaryDisplay();
  const width = 420;
  const height = Math.min(720, workArea.height - 80);
  const win = new BrowserWindow({
    width,
    height,
    x: workArea.x + workArea.width - width - 24,
    y: workArea.y + 40,
    show: false,
    frame: false,
    transparent: true,
    resizable: true,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    title: 'PoE2 Companion',
    icon: resource('icon.png'),
    backgroundColor: '#00000000',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  // Stay above borderless-windowed games.
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  if (isDev) void win.loadURL(process.env['ELECTRON_RENDERER_URL']!);
  else void win.loadFile(join(__dirname, '../renderer/index.html'));

  win.once('ready-to-show', () => {
    applyOverlaySettings(win);
    win.showInactive();
  });
  win.on('closed', () => {
    overlay = null;
  });
  return win;
}

function applyOverlaySettings(win: BrowserWindow): void {
  const { clickThrough, opacity } = controller.settings.get().overlay;
  win.setOpacity(opacity);
  // forward: true keeps hover events flowing so the UI can still react visually.
  win.setIgnoreMouseEvents(clickThrough, { forward: true });
}

function toggleOverlay(): void {
  if (!overlay) {
    overlay = createOverlay();
    return;
  }
  if (overlay.isVisible()) overlay.hide();
  else overlay.showInactive();
  refreshTrayMenu();
}

async function setClickThrough(on: boolean): Promise<void> {
  await controller.updateSettings({ overlay: { clickThrough: on } });
  if (overlay) applyOverlaySettings(overlay);
  refreshTrayMenu();
}

function register(current: string | null, wanted: string, action: () => void): string | null {
  if (current === wanted) return current;
  if (current) globalShortcut.unregister(current);
  try {
    return globalShortcut.register(wanted, action) ? wanted : null;
  } catch {
    return null;
  }
}

function registerHotkeys(): void {
  const o = controller.settings.get().overlay;
  registeredHotkey = register(registeredHotkey, o.hotkey, toggleOverlay);
  controller.hotkeyRegistered = registeredHotkey !== null;
  if (o.itemHotkey === o.hotkey) {
    if (registeredItemHotkey && registeredItemHotkey !== registeredHotkey) globalShortcut.unregister(registeredItemHotkey);
    registeredItemHotkey = null;
  } else {
    registeredItemHotkey = register(registeredItemHotkey, o.itemHotkey, () => void captureItem());
  }
  controller.itemHotkeyRegistered = registeredItemHotkey !== null;
}

/** Item hotkey: one clipboard read per press, then show the item tab. */
async function captureItem(): Promise<void> {
  const text = await clipboard.readText();
  controller.captureItem(text);
  if (!overlay) overlay = createOverlay();
  else if (!overlay.isVisible()) overlay.showInactive();
  refreshTrayMenu();
  const win = overlay;
  if (win.webContents.isLoading()) win.webContents.once('did-finish-load', () => win.webContents.send(IPC.showItem));
  else win.webContents.send(IPC.showItem);
}

// Smoke tests drive the item hotkey through this hook; it exists only when the variable is set.
if (process.env['POE2_COMPANION_SMOKE'] === '1') {
  (globalThis as { __companionCaptureItem?: () => Promise<void> }).__companionCaptureItem = captureItem;
}

function extensionPath(): string | undefined {
  const p = app.isPackaged ? join(process.resourcesPath, 'poe2-companion.mcpb') : join(__dirname, '../poe2-companion.mcpb');
  return existsSync(p) ? p : undefined;
}

/** Open the bundled .mcpb: Claude Desktop shows its install dialog. Falls back to showing the file. */
async function installClaudeExtension(): Promise<{ ok: boolean; message: string }> {
  const p = extensionPath();
  if (!p) return { ok: false, message: 'Eklenti dosyası bu kurulumda yok.' };
  const err = await shell.openPath(p);
  if (!err) return { ok: true, message: 'Claude Desktop’ta açılan pencereden “Install” de. Sonra sohbette “son eşyamı yorumla” yazabilirsin.' };
  shell.showItemInFolder(p);
  return {
    ok: false,
    message: 'Dosya Claude Desktop ile açılamadı. Açılan klasördeki poe2-companion.mcpb dosyasını Claude Desktop → Settings → Extensions penceresine sürükle.',
  };
}

function refreshTrayMenu(): void {
  if (!tray) return;
  const s = controller.settings.get();
  tray.setToolTip(`PoE2 Companion — ${s.overlay.hotkey}`);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: overlay?.isVisible() ? 'Overlay’i gizle' : 'Overlay’i göster', click: toggleOverlay },
      {
        label: 'Tıklama geçirgen (click-through)',
        type: 'checkbox',
        checked: s.overlay.clickThrough,
        click: (item) => void setClickThrough(item.checked),
      },
      { type: 'separator' },
      { label: `Kısayol: ${s.overlay.hotkey}${controller.hotkeyRegistered ? '' : ' (kayıt edilemedi)'}`, enabled: false },
      {
        label: `Eşya kısayolu: ${s.overlay.itemHotkey}${controller.itemHotkeyRegistered ? '' : ' (kayıt edilemedi)'}`,
        enabled: false,
      },
      { label: 'Ayarlar klasörünü aç', click: () => void shell.openPath(app.getPath('userData')) },
      { type: 'separator' },
      { label: 'Çıkış', click: () => app.quit() },
    ]),
  );
}

function createTray(): void {
  const img = nativeImage.createFromPath(resource('tray.png'));
  tray = new Tray(img.isEmpty() ? nativeImage.createEmpty() : img.resize({ width: 16, height: 16 }));
  tray.on('click', toggleOverlay);
  refreshTrayMenu();
}

function broadcast(): void {
  if (overlay && !overlay.isDestroyed()) overlay.webContents.send(IPC.snapshot, controller.snapshot());
}

function registerIpc(): void {
  ipcMain.handle(IPC.getSnapshot, () => controller.snapshot());
  ipcMain.handle(IPC.updateSettings, async (_e, patch: SettingsPatchView) => {
    await controller.updateSettings(sanitizePatch(patch));
    registerHotkeys();
    if (overlay) applyOverlaySettings(overlay);
    refreshTrayMenu();
    return controller.snapshot();
  });
  ipcMain.handle(IPC.setApiKey, async (_e, key: unknown) => {
    try {
      await controller.settings.setApiKey(typeof key === 'string' ? key : '');
      controller.apiKeyChanged();
      return { ok: true };
    } catch (err) {
      const msg = err instanceof SecretStorageUnavailableError ? 'Windows güvenli depolama kullanılamıyor.' : (err as Error).message;
      return { ok: false, error: msg };
    }
  });
  ipcMain.handle(IPC.clearApiKey, async () => {
    await controller.settings.clearApiKey();
    controller.apiKeyChanged();
  });
  ipcMain.handle(IPC.detectPaths, () => controller.detectPaths());
  ipcMain.handle(IPC.setClickThrough, (_e, on: unknown) => setClickThrough(Boolean(on)));
  ipcMain.handle(IPC.hideOverlay, () => {
    overlay?.hide();
    refreshTrayMenu();
  });
  ipcMain.handle(IPC.refreshMarket, () => controller.refreshMarket());
  const itemId = (id: unknown): number | undefined => (typeof id === 'number' && Number.isInteger(id) ? id : undefined);
  ipcMain.handle(IPC.selectItem, (_e, id: unknown) => {
    const n = itemId(id);
    if (n !== undefined) controller.selectItem(n);
  });
  ipcMain.handle(IPC.priceItem, (_e, id: unknown) => {
    const n = itemId(id);
    return n === undefined ? undefined : controller.priceItem(n);
  });
  ipcMain.handle(IPC.reviewItem, (_e, id: unknown) => {
    const n = itemId(id);
    return n === undefined ? undefined : controller.reviewItem(n);
  });
  ipcMain.handle(IPC.installClaudeExtension, () => installClaudeExtension());
  ipcMain.handle(IPC.openExternal, (_e, url: unknown) => {
    if (typeof url === 'string' && /^https:\/\/(www\.)?(pathofexile\.com|poe\.ninja|github\.com)\//.test(url)) {
      return shell.openExternal(url);
    }
    return undefined;
  });
}

/** Only accept known fields of the right type from the renderer. */
function sanitizePatch(p: SettingsPatchView): SettingsPatchView {
  const out: SettingsPatchView = {};
  if (!p || typeof p !== 'object') return out;
  for (const k of ['clientLogPath', 'buildPlannerDir', 'league', 'networkContact'] as const) {
    if (typeof p[k] === 'string') out[k] = p[k]!.trim();
  }
  if (p.overlay && typeof p.overlay === 'object') {
    const o: NonNullable<SettingsPatchView['overlay']> = {};
    if (typeof p.overlay.hotkey === 'string' && p.overlay.hotkey.trim()) o.hotkey = p.overlay.hotkey.trim();
    if (typeof p.overlay.itemHotkey === 'string' && p.overlay.itemHotkey.trim()) o.itemHotkey = p.overlay.itemHotkey.trim();
    if (typeof p.overlay.clickThrough === 'boolean') o.clickThrough = p.overlay.clickThrough;
    if (typeof p.overlay.opacity === 'number') o.opacity = p.overlay.opacity;
    out.overlay = o;
  }
  if (typeof p.autoPrice === 'boolean') out.autoPrice = p.autoPrice;
  if (typeof p.mcpBridge === 'boolean') out.mcpBridge = p.mcpBridge;
  if (p.ai && typeof p.ai === 'object') {
    const ai: NonNullable<SettingsPatchView['ai']> = {};
    if (p.ai.model === 'claude-opus-5-5' || p.ai.model === 'claude-sonnet-5-5' || p.ai.model === 'claude-haiku-5-5') ai.model = p.ai.model;
    if (p.ai.effort === 'low' || p.ai.effort === 'medium' || p.ai.effort === 'high') ai.effort = p.ai.effort;
    out.ai = ai;
  }
  return out;
}

app.on('second-instance', () => {
  if (overlay) overlay.showInactive();
  else overlay = createOverlay();
});

app.whenReady().then(async () => {
  if (process.platform === 'win32') app.setAppUserModelId('com.poe2companion.app');
  controller = new AppController(new SettingsStore(join(app.getPath('userData'), 'settings.json'), codec), __APP_VERSION__);
  controller.extensionPath = extensionPath();
  controller.on('changed', broadcast);
  registerIpc();
  await controller.start();
  registerHotkeys();
  createTray();
  overlay = createOverlay();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  controller?.stop();
});

// Keep running in the tray when the overlay window is closed.
app.on('window-all-closed', () => {
  /* tray app: quit only from the tray menu */
});
