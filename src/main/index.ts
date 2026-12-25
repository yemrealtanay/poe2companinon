import {gameFrame} from './gameFrame';
import {templeOcr} from './templeOcr';
import { existsSync, promises as fsp } from 'node:fs';
import { join } from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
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
import { FOCUS_VALUES, type ProfilePatch } from '../core/profile';
import { SecretStorageUnavailableError, SettingsStore, type SecretCodec } from '../core/settings/store';
import { IPC, type SettingsPatchView, type UpdateView } from '../shared/ipc';
import {locate,alternatives,label,catalogue} from '../core/market/recognition';
import type {RewardScan} from '../shared/rewards';
import { AppController } from './controller';
import { Updater } from './updater';

/*
 * GGG third-party policy, enforced by design:
 * - no game memory access, no input injection, no macros;
 * - one global hotkey = one action: show/hide the overlay, or read the
 *   clipboard once (the user presses Ctrl+C in game themselves; we never send
 *   keys to the game);
 * - optional local reward recognition uses one window snapshot per manual press;
 * - everything read from disk is listed in the "Ne okuyorum?" panel.
 */

declare const __APP_VERSION__: string;

const isDev = !app.isPackaged && Boolean(process.env['ELECTRON_RENDERER_URL']);

let overlay: BrowserWindow | null = null;
let tray: Tray | null = null;
let controller: AppController;
let updater: Updater;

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

/** Height of the mini mode (one strip: grip, last item summary, buttons) at zoom 1. */
const COLLAPSED_HEIGHT = 36;

/** Window bounds from settings; the saved position is used only if it is still on a screen. */
function overlayBounds(): { x: number; y: number; width: number; height: number } {
  const o = controller.settings.get().overlay;
  const width = Math.round(o.width * o.zoom);
  const full = Math.round(o.height * o.zoom);
  const height = o.collapsed ? Math.round(COLLAPSED_HEIGHT * o.zoom) : full;
  if (o.x !== undefined && o.y !== undefined) {
    const area = screen.getDisplayMatching({ x: o.x, y: o.y, width, height: Math.min(height, 200) }).workArea;
    const visible = o.x + 80 > area.x && o.x < area.x + area.width - 80 && o.y >= area.y - 10 && o.y < area.y + area.height - 40;
    if (visible) return { x: o.x, y: o.y, width, height: Math.min(height, area.height) };
  }
  const { workArea } = screen.getPrimaryDisplay();
  return {
    x: workArea.x + workArea.width - width - 24,
    y: workArea.y + 40,
    width: Math.min(width, workArea.width),
    height: Math.min(height, workArea.height - 80),
  };
}

function createOverlay(): BrowserWindow {
  const bounds = overlayBounds();
  const win = new BrowserWindow({
    ...bounds,
    show: false,
    frame: false,
    transparent: true,
    // Transparent frameless windows cannot be resized by their edges on Windows; size comes from settings.
    resizable: false,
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
  win.on('show', sendSnapshot);
  win.on('closed', () => {
    overlay = null;
  });
  // Remember where the user dragged the overlay (saved once the drag has settled).
  let moveTimer: NodeJS.Timeout | null = null;
  win.on('moved', () => {
    if (moveTimer) clearTimeout(moveTimer);
    moveTimer = setTimeout(() => {
      moveTimer = null;
      if (win.isDestroyed()) return;
      const [x, y] = win.getPosition();
      void controller.updateSettings({ overlay: { x: x!, y: y! } });
    }, 600);
  });
  return win;
}

function applyOverlaySettings(win: BrowserWindow): void {
  const { clickThrough, opacity, zoom } = controller.settings.get().overlay;
  win.setOpacity(opacity);
  win.webContents.setZoomFactor(zoom);
  const b = overlayBounds();
  const [w, h] = win.getSize();
  if (w !== b.width || h !== b.height) {
    win.setResizable(true);
    win.setSize(b.width, b.height);
    win.setResizable(false);
  }
  // forward: true keeps hover events flowing so the UI can still react visually.
  win.setIgnoreMouseEvents(clickThrough, { forward: true });
}

let scanning=false;
let previousScan=0;

async function scanRewards(file=false){
  if(scanning||Date.now()-previousScan<1000)return;
  previousScan=Date.now();
  scanning=true;
  const show=async(scan:RewardScan)=>{
    if(!overlay)overlay=createOverlay();
    const win=overlay;
    if(controller.settings.get().overlay.collapsed){
      await controller.updateSettings({overlay:{collapsed:false}});
      applyOverlaySettings(win);
    }
    if(!win.isVisible())win.showInactive();
    const send=()=>win.webContents.send(IPC.rewardScan,scan);
    if(win.webContents.isLoading())win.webContents.once('did-finish-load',send);
    else send();
  };
  try{
    if(!controller.settings.get().overlay.rewardEnabled)return await show({hits:[],error:'consent'});
    let frame;
    if(file){
      if(!overlay)return;
      const pick=await dialog.showOpenDialog(overlay,{properties:['openFile'],filters:[{name:'PNG / JPEG',extensions:['png','jpg','jpeg']}]});
      const path=pick.filePaths[0];
      if(!path||pick.canceled)return;
      if((await fsp.stat(path)).size>32*1024*1024)throw Error();
      frame=nativeImage.createFromBuffer(await fsp.readFile(path));
      if(frame.isEmpty())throw Error();
      const size=frame.getSize();
      const ratio=Math.min(1,2560/size.width,1080/size.height);
      if(ratio<1)frame=frame.resize({width:Math.max(1,Math.round(size.width*ratio)),height:Math.max(1,Math.round(size.height*ratio))});
    }else frame=await gameFrame();
    if(typeof frame==='string')return await show({hits:[],error:frame});
    const {width,height}=frame.getSize();
    const bitmap=frame.toBitmap({scaleFactor:1});
    if(bitmap.length!==width*height*4)throw Error();
    await show({hits:[],error:'loading'});
    const found=await locate(bitmap,width,height);
    const hits=found.map(hit=>{
      const options=alternatives(hit);
      const {count,tier,uncertain}=label(bitmap,width,hit);
      const selected=options.find(o=>tier===2?/^Greater /.test(o.name):tier===3?/^Perfect /.test(o.name):! /^(Greater|Perfect) /.test(o.name))??options[0]!;
      const icon=frame.crop({x:hit.x,y:hit.y,width:hit.size,height:hit.size}).toDataURL();
      return {options,id:selected.id,count,uncertain:uncertain||options.length>1,icon,x:(hit.x+hit.size/2)/width,y:(hit.y+hit.size/2)/height,score:hit.score};
    });
    if(controller.settings.get().overlay.rewardEnabled)await show({hits,preview:frame.resize({width:640}).toDataURL()});
  }catch{await show({hits:[],error:file?'file':'capture'});}
  finally{scanning=false;}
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

/** (Re)register all global hotkeys from settings. A key used twice is registered once, for the first action. */
function registerHotkeys(): void {
  globalShortcut.unregisterAll();
  const o = controller.settings.get().overlay;
  const used = new Set<string>();
  const reg = (key: string, action: () => void): boolean => {
    if (!key || used.has(key)) return false;
    try {
      if (!globalShortcut.register(key, action)) return false;
    } catch {
      return false;
    }
    used.add(key);
    return true;
  };
  controller.hotkeyRegistered = reg(o.hotkey, toggleOverlay);
  controller.itemHotkeyRegistered = reg(o.itemHotkey, () => void captureItem('item'));
  controller.equipHotkeyRegistered = reg(o.equipHotkey, () => void captureItem('equip'));
  controller.rewardRegistered=reg(o.rewardKey,()=>void scanRewards());
  controller.clickThroughHotkeyRegistered = reg(o.clickThroughHotkey, () => void setClickThrough(!controller.settings.get().overlay.clickThrough));
}

/**
 * Item hotkey (`item`) or equipment hotkey (`equip`): one clipboard read per
 * press, then show the item or equipment tab. Never sends keys to the game.
 */
async function captureItem(kind: 'item' | 'equip' = 'item'): Promise<void> {
  const text = await clipboard.readText();
  if (kind === 'equip') await controller.captureEquipped(text);
  else controller.captureItem(text);
  if (!overlay) overlay = createOverlay();
  else if (!overlay.isVisible()) overlay.showInactive();
  refreshTrayMenu();
  const win = overlay;
  const tab = kind === 'equip' ? 'equipment' : 'item';
  if (win.webContents.isLoading()) win.webContents.once('did-finish-load', () => win.webContents.send(IPC.showItem, tab));
  else win.webContents.send(IPC.showItem, tab);
}

// Smoke tests drive the item hotkey through this hook; it exists only when the variable is set.
if (process.env['POE2_COMPANION_SMOKE'] === '1') {
  (globalThis as { __companionCaptureItem?: (kind?: 'item' | 'equip') => Promise<void> }).__companionCaptureItem = captureItem;
  (globalThis as { __companionSetUpdate?: (p: Partial<UpdateView>) => void }).__companionSetUpdate = (p) => controller.setUpdate(p);
}

function extensionPath(): string | undefined {
  const p = app.isPackaged ? join(process.resourcesPath, 'poe2-companion.mcpb') : join(__dirname, '../poe2-companion.mcpb');
  return existsSync(p) ? p : undefined;
}

/**
 * Put the bundled .mcpb somewhere permanent (Downloads; the portable build
 * runs from a temporary folder) and show it. Windows does not open .mcpb
 * files with Claude Desktop on double-click, so the overlay shows the steps.
 */
async function installClaudeExtension(): Promise<{ ok: boolean; message: string; path?: string }> {
  const p = extensionPath();
  if (!p) return { ok: false, message: 'Eklenti dosyası bu kurulumda yok.' };
  let target = p;
  try {
    const dest = join(app.getPath('downloads'), 'poe2-companion.mcpb');
    await fsp.copyFile(p, dest);
    target = dest;
  } catch {
    /* show the bundled file instead */
  }
  shell.showItemInFolder(target);
  return { ok: true, path: target, message: `Dosya hazır: ${target}` };
}

function refreshTrayMenu(): void {
  if (!tray) return;
  const s = controller.settings.get();
  const en = s.language==='en';
  tray.setToolTip(`PoE2 Companion ${controller.version} — ${s.overlay.hotkey}`);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: en ? (overlay?.isVisible() ? 'Hide overlay':'Show overlay') : overlay?.isVisible() ? 'Overlay’i gizle' : 'Overlay’i göster', click: toggleOverlay },
      {
        label: `${en ? "Click-through" : "Tıklama geçirgen"} (${s.overlay.clickThroughHotkey})`,
        type: 'checkbox',
        checked: s.overlay.clickThrough,
        click: (item) => void setClickThrough(item.checked),
      },
      { type: 'separator' },
      { label: `${en ? "Shortcut" : "Kısayol"}: ${s.overlay.hotkey}${controller.hotkeyRegistered ? '' : ' (kayıt edilemedi)'}`, enabled: false },
      {
        label: `${en ? "Item shortcut" : "Eşya kısayolu"}: ${s.overlay.itemHotkey}${controller.itemHotkeyRegistered ? '' : ' (kayıt edilemedi)'}`,
        enabled: false,
      },
      {
        label: `${en ? "Gear shortcut" : "Ekipman kısayolu"}: ${s.overlay.equipHotkey}${controller.equipHotkeyRegistered ? '' : ' (kayıt edilemedi)'}`,
        enabled: false,
      },
      {
        label: en ? 'Mini mode' : 'Mini mod (yalnızca özet satırı)',
        type: 'checkbox',
        checked: s.overlay.collapsed,
        click: (item) =>
          void controller.updateSettings({ overlay: { collapsed: item.checked } }).then(() => {
            if (overlay) applyOverlaySettings(overlay);
          }),
      },
      {
        label: en ? 'Reset position' : 'Konumu sıfırla (sağ üst)',
        click: () =>
          void controller.updateSettings({ overlay: { x: null, y: null } }).then(() => overlay?.setBounds(overlayBounds())),
      },
      { type: 'separator' },
      {
        label: en ? (controller.update.status==='ready'?'Restart and install update':'Check for updates') : controller.update.status === 'ready' ? `Yeniden başlat ve ${controller.update.latest ?? ''} sürümünü kur` : 'Güncellemeleri denetle',
        enabled: updater?.mode !== 'dev',
        click: () => (controller.update.status === 'ready' ? updater.install() : void updater.check()),
      },
      { label: en ? 'Open settings folder' : 'Ayarlar klasörünü aç', click: () => void shell.openPath(app.getPath('userData')) },
      { type: 'separator' },
      { label: en ? 'Quit' : 'Çıkış', click: () => app.quit() },
    ]),
  );
}

function createTray(): void {
  const img = nativeImage.createFromPath(resource('tray.png'));
  tray = new Tray(img.isEmpty() ? nativeImage.createEmpty() : img.resize({ width: 16, height: 16 }));
  tray.on('click', toggleOverlay);
  refreshTrayMenu();
}

let lastUpdateStatus = '';
let broadcastTimer: NodeJS.Timeout | null = null;
let lastSent = '';

/** Send the current state to the overlay: coalesced (bursts become one send), skipped while hidden, skipped when unchanged. */
function sendSnapshot(): void {
  if (!overlay || overlay.isDestroyed() || !overlay.isVisible()) return;
  const snapshot = controller.snapshot();
  const json = JSON.stringify(snapshot);
  if (json === lastSent) return;
  lastSent = json;
  overlay.webContents.send(IPC.snapshot, snapshot);
}

function broadcast(): void {
  if (controller.update.status !== lastUpdateStatus) {
    lastUpdateStatus = controller.update.status;
    refreshTrayMenu();
  }
  if (broadcastTimer) return;
  broadcastTimer = setTimeout(() => {
    broadcastTimer = null;
    sendSnapshot();
  }, 50);
}

function registerIpc(): void {
  ipcMain.handle(IPC.getSnapshot, () => {
    const snapshot = controller.snapshot();
    lastSent = JSON.stringify(snapshot);
    return snapshot;
  });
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
  ipcMain.handle(IPC.setMouseIgnore, (_e, ignore: unknown) => {
    // Only narrows click-through to "everything but the title bar"; never turns it on by itself.
    if (overlay && controller.settings.get().overlay.clickThrough) overlay.setIgnoreMouseEvents(Boolean(ignore), { forward: true });
  });
  ipcMain.handle(IPC.hideOverlay, () => {
    overlay?.hide();
    refreshTrayMenu();
  });
  ipcMain.handle(IPC.setCollapsed, async (_e, on: unknown) => {
    await controller.updateSettings({ overlay: { collapsed: Boolean(on) } });
    if (overlay) applyOverlaySettings(overlay);
  });
  ipcMain.handle(IPC.resetOverlayPosition, async () => {
    await controller.updateSettings({ overlay: { x: null, y: null } });
    if (overlay) overlay.setBounds(overlayBounds());
  });
  ipcMain.handle(IPC.checkUpdate, () => updater.check());
  ipcMain.handle(IPC.downloadUpdate, () => updater.update());
  ipcMain.handle(IPC.installUpdate, () => updater.install());
  ipcMain.handle(IPC.checkUpgrades, (_event, league: unknown, specs: unknown) => controller.checkUpgrades(league, specs));
  ipcMain.handle(IPC.refreshMarket, () => controller.refreshMarket());
  const itemId = (id: unknown): number | undefined => (typeof id === 'number' && Number.isInteger(id) ? id : undefined);
  ipcMain.handle(IPC.dismissLevelUp, () => controller.dismissLevelUp());
  ipcMain.handle(IPC.selectItem, (_e, id: unknown) => {
    const n = itemId(id);
    if (n !== undefined) controller.selectItem(n);
  });
  ipcMain.handle(IPC.priceItem, (_e, id: unknown, custom?: import("../shared/tradeEditor").CustomTrade) => {
    const n = itemId(id);
    return n === undefined ? undefined : controller.priceItem(n, false, custom);
  });
  ipcMain.handle(IPC.reviewItem, (_e, id: unknown, context:unknown) => {
    const n = itemId(id);
    return n === undefined ? undefined : controller.reviewItem(n,typeof context==='string' && context.length<=6000 ? context : undefined);
  });
  ipcMain.handle(IPC.installClaudeExtension, () => installClaudeExtension());
  const str = (x: unknown, max = 200): string | undefined => (typeof x === 'string' ? x.slice(0, max) : undefined);
  ipcMain.handle(IPC.equipItem, async (_e, id: unknown, slot: unknown) => {
    const n = itemId(id);
    const s = str(slot, 32);
    if (n === undefined || !s) return { ok: false, message: 'Geçersiz istek.' };
    try {
      return await controller.equipItem(n, s);
    } catch (err) {
      return { ok: false, message: (err as Error).message };
    }
  });
  const quiet = async (fn: () => Promise<unknown>): Promise<void> => {
    try {
      await fn();
    } catch {
      /* the overlay shows the missing-character note */
    }
  };
  ipcMain.handle(IPC.unequip, (_e, slot: unknown) => quiet(async () => str(slot, 32) && controller.unequip(str(slot, 32)!)));
  ipcMain.handle(IPC.moveEquipped, (_e, from: unknown, to: unknown) =>
    quiet(async () => str(from, 32) && str(to, 32) && controller.moveEquipped(str(from, 32)!, str(to, 32)!)),
  );
  ipcMain.handle(IPC.updateProfile, (_e, patch: unknown) => quiet(() => controller.updateProfile(sanitizeProfilePatch(patch))));
  ipcMain.handle(IPC.addAdvice, (_e, text: unknown) => quiet(async () => str(text, 600) && controller.addAdvice(str(text, 600)!)));
  ipcMain.handle(IPC.setAdviceStatus, (_e, id: unknown, status: unknown) =>
    quiet(async () => {
      const n = itemId(id);
      if (n !== undefined && (status === 'open' || status === 'done' || status === 'rejected')) await controller.setAdviceStatus(n, status);
    }),
  );
  ipcMain.handle(IPC.removeAdvice, (_e, id: unknown) => quiet(async () => itemId(id) !== undefined && controller.removeAdvice(itemId(id)!)));
  ipcMain.handle(IPC.resetProfile, () => quiet(() => controller.resetProfile()));
  ipcMain.handle(IPC.exportGear,async ()=>{
    const gear=controller.exportGear();
    if(!gear)return 'error';
    try{
      const {canceled,filePath}=await dialog.showSaveDialog({defaultPath:'PoE2-gear.json',filters:[{name:'JSON',extensions:['json']}]});
      if(canceled||!filePath)return 'cancel';
      await fsp.writeFile(filePath,JSON.stringify(gear,null,2),'utf8');
      return 'ok';
    }catch{return 'error';}
  });
  let capturingTemple=false;
  ipcMain.handle(IPC.templeOcr,(event,png:unknown)=>event.sender===overlay?.webContents?templeOcr(png):'');
  ipcMain.handle(IPC.templeFrame,async(event)=>{
    if(capturingTemple||event.sender!==overlay?.webContents)return '';
    capturingTemple=true;
    try{
      const frame=await gameFrame();
      return typeof frame==='string'?frame:frame.toDataURL();
    }finally{capturingTemple=false}
  });
  ipcMain.handle(IPC.rewardFile,event=>{if(event.sender===overlay?.webContents)return scanRewards(true)});
  ipcMain.handle(IPC.rewardList,()=>catalogue);
  const allowedCategories=new Set(catalogue.map(o=>o.cat));
  ipcMain.handle(IPC.rewardPrices,(_e,cats:unknown)=>{
    if(!Array.isArray(cats)||cats.length>20||!cats.every(c=>allowedCategories.has(c)))throw Error('category');
    return controller.rewardPrices(cats);
  });
  ipcMain.handle(IPC.importFile,async (_e,text:unknown,apply:unknown)=>{
    if(typeof text!=='string'||typeof apply!=='boolean')return {ok:false,summary:''};
    try {return await controller.importFile(text,apply);}catch{return {ok:false,summary:''};}
  });
  ipcMain.handle(IPC.setCharacter, (_e, name: unknown) => quiet(async () => str(name, 64) && controller.setCharacter(str(name, 64)!)));
  ipcMain.handle(IPC.openExternal, (_e, url: unknown) => {
    if (typeof url === 'string' && /^https:\/\/(www\.)?(pathofexile\.com|poe\.ninja|github\.com|claude\.ai|yemrealtanay\.github\.io)\//.test(url)) {
      return shell.openExternal(url);
    }
    return undefined;
  });
}

function sanitizeProfilePatch(p: unknown): ProfilePatch {
  const out: ProfilePatch = {};
  if (!p || typeof p !== 'object') return out;
  const r = p as Record<string, unknown>;
  if (Array.isArray(r['goals'])) out.goals = r['goals'].filter((g): g is string => typeof g === 'string');
  if (r['focus'] === null || (FOCUS_VALUES as readonly unknown[]).includes(r['focus'])) out.focus = r['focus'] as ProfilePatch['focus'];
  for (const k of ['budget', 'playstyle', 'notes'] as const) {
    const v = r[k];
    if (v === null || typeof v === 'string') out[k] = v;
  }
  return out;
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
    if(typeof p.overlay.rewardEnabled==='boolean')o.rewardEnabled=p.overlay.rewardEnabled;
    if(typeof p.overlay.rewardKey==='string'&&p.overlay.rewardKey.trim())o.rewardKey=p.overlay.rewardKey.trim();
    if (typeof p.overlay.itemHotkey === 'string' && p.overlay.itemHotkey.trim()) o.itemHotkey = p.overlay.itemHotkey.trim();
    if (typeof p.overlay.equipHotkey === 'string' && p.overlay.equipHotkey.trim()) o.equipHotkey = p.overlay.equipHotkey.trim();
    if (typeof p.overlay.clickThroughHotkey === 'string' && p.overlay.clickThroughHotkey.trim()) o.clickThroughHotkey = p.overlay.clickThroughHotkey.trim();
    if (typeof p.overlay.clickThrough === 'boolean') o.clickThrough = p.overlay.clickThrough;
    if (typeof p.overlay.opacity === 'number') o.opacity = p.overlay.opacity;
    for (const k of ['width', 'height', 'zoom'] as const) if (typeof p.overlay[k] === 'number') o[k] = p.overlay[k];
    if (typeof p.overlay.collapsed === 'boolean') o.collapsed = p.overlay.collapsed;
    out.overlay = o;
  }
  if (typeof p.autoLeague==='boolean') out.autoLeague=p.autoLeague;
  if (p.language==='en' || p.language==='tr') out.language=p.language;
  if (typeof p.autoPrice === 'boolean') out.autoPrice = p.autoPrice;
  if (typeof p.levelReminders === 'boolean') out.levelReminders = p.levelReminders;
  if (typeof p.mcpBridge === 'boolean') out.mcpBridge = p.mcpBridge;
  if (typeof p.updateCheck === 'boolean') out.updateCheck = p.updateCheck;
  if (p.ai && typeof p.ai === 'object') {
    const ai: NonNullable<SettingsPatchView['ai']> = {};
    if (p.ai.model === 'gpt-5-mini' || p.ai.model === 'claude-opus-5-5' || p.ai.model === 'claude-sonnet-5-5' || p.ai.model === 'claude-haiku-5-5') ai.model = p.ai.model;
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
  const settingsFile = join(app.getPath('userData'), 'settings.json');
  const firstRun = !existsSync(settingsFile);
  controller = new AppController(new SettingsStore(settingsFile, codec), __APP_VERSION__);
  controller.extensionPath = extensionPath();
  controller.on('changed', broadcast);
  updater = new Updater(controller, () => {
    if (overlay && !overlay.isDestroyed()) overlay.show();
    else overlay = createOverlay();
  });
  registerIpc();
  await controller.start();
  if (firstRun && !app.getLocale().toLowerCase().startsWith('tr')) {
    await controller.updateSettings({ language:'en' });
  }
  updater.start();
  registerHotkeys();
  createTray();
  overlay = createOverlay();
});

app.on('will-quit', () => {
  updater?.stop();
  globalShortcut.unregisterAll();
  controller?.stop();
});

// Keep running in the tray when the overlay window is closed.
app.on('window-all-closed', () => {
  /* tray app: quit only from the tray menu */
});
