import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { IPC, type AppSnapshot, type CompanionApi } from '../shared/ipc';

const api: CompanionApi = {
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
  hideOverlay: () => ipcRenderer.invoke(IPC.hideOverlay),
  refreshMarket: () => ipcRenderer.invoke(IPC.refreshMarket),
  openExternal: (url) => ipcRenderer.invoke(IPC.openExternal, url),
};

contextBridge.exposeInMainWorld('companion', api);
