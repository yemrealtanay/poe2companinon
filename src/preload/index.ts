import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { IPC, type AppSnapshot, type CompanionApi } from '../shared/ipc';

const api: CompanionApi = {
  templeOcr:png=>ipcRenderer.invoke(IPC.templeOcr,png),
  templeFrame:()=>ipcRenderer.invoke(IPC.templeFrame),
  rewardFile:()=>ipcRenderer.invoke(IPC.rewardFile),
  rewardList:()=>ipcRenderer.invoke(IPC.rewardList),
  rewardPrices:(categories)=>ipcRenderer.invoke(IPC.rewardPrices,categories),
  onRewards:(cb)=>{
    const listener=(_e:IpcRendererEvent,scan:import('../shared/rewards').RewardScan)=>cb(scan);
    ipcRenderer.on(IPC.rewardScan,listener);
    return ()=>ipcRenderer.removeListener(IPC.rewardScan,listener);
  },
  getSnapshot: () => ipcRenderer.invoke(IPC.getSnapshot),
  onSnapshot: (cb) => {
    const listener = (_e: IpcRendererEvent, s: AppSnapshot) => cb(s);
    ipcRenderer.on(IPC.snapshot, listener);
    return () => ipcRenderer.removeListener(IPC.snapshot, listener);
  },
  updateSettings: (patch) => ipcRenderer.invoke(IPC.updateSettings, patch),
  setApiKey: (key) => ipcRenderer.invoke(IPC.setApiKey, key),
  clearApiKey: () => ipcRenderer.invoke(IPC.clearApiKey),
  detectPaths: () => ipcRenderer.invoke(IPC.detectPaths),
  setClickThrough: (on) => ipcRenderer.invoke(IPC.setClickThrough, on),
  setMouseIgnore: (ignore) => ipcRenderer.invoke(IPC.setMouseIgnore, ignore),
  hideOverlay: () => ipcRenderer.invoke(IPC.hideOverlay),
  setCollapsed: (on) => ipcRenderer.invoke(IPC.setCollapsed, on),
  resetOverlayPosition: () => ipcRenderer.invoke(IPC.resetOverlayPosition),
  dismissLevelUp: () => ipcRenderer.invoke(IPC.dismissLevelUp),
  checkUpdate: () => ipcRenderer.invoke(IPC.checkUpdate),
  downloadUpdate: () => ipcRenderer.invoke(IPC.downloadUpdate),
  installUpdate: () => ipcRenderer.invoke(IPC.installUpdate),
  checkUpgrades: (league, specs) => ipcRenderer.invoke(IPC.checkUpgrades, league, specs),
  refreshMarket: () => ipcRenderer.invoke(IPC.refreshMarket),
  openExternal: (url) => ipcRenderer.invoke(IPC.openExternal, url),
  selectItem: (id) => ipcRenderer.invoke(IPC.selectItem, id),
  priceItem: (id, custom) => ipcRenderer.invoke(IPC.priceItem, id, custom),
  reviewItem: (id, context) => ipcRenderer.invoke(IPC.reviewItem, id, context),
  installClaudeExtension: () => ipcRenderer.invoke(IPC.installClaudeExtension),
  onShowItem: (cb) => {
    const listener = (_e: IpcRendererEvent, tab: unknown) => cb(tab === 'equipment' ? 'equipment' : 'item');
    ipcRenderer.on(IPC.showItem, listener);
    return () => ipcRenderer.removeListener(IPC.showItem, listener);
  },
  equipItem: (itemId, slot) => ipcRenderer.invoke(IPC.equipItem, itemId, slot),
  unequip: (slot) => ipcRenderer.invoke(IPC.unequip, slot),
  updateProfile: (patch) => ipcRenderer.invoke(IPC.updateProfile, patch),
  addAdvice: (text) => ipcRenderer.invoke(IPC.addAdvice, text),
  setAdviceStatus: (id, status) => ipcRenderer.invoke(IPC.setAdviceStatus, id, status),
  removeAdvice: (id) => ipcRenderer.invoke(IPC.removeAdvice, id),
  resetProfile: () => ipcRenderer.invoke(IPC.resetProfile),
  exportGear:()=>ipcRenderer.invoke(IPC.exportGear),
  importFile:(text,apply)=>ipcRenderer.invoke(IPC.importFile,text,apply),
  setCharacter: (name) => ipcRenderer.invoke(IPC.setCharacter, name),
  moveEquipped: (from, to) => ipcRenderer.invoke(IPC.moveEquipped, from, to),
};

contextBridge.exposeInMainWorld('companion', api);
