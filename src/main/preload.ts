import { contextBridge, ipcRenderer } from 'electron';
import type { Api, UpdateState } from '../core/api';

const call = (name: string) => (...args: unknown[]) => ipcRenderer.invoke(name, ...args);

const api = {
  version: call('version'),
  listJobs: call('jobs'),
  loadJob: call('load-job'),
  saveJob: call('save-job'),
  deleteJob: call('delete-job'),
  getSettings: call('settings'),
  saveSettings: call('save-settings'),
  openKss: call('open-kss'),
  exportBatch: call('export'),
  dataFolder: call('data-folder'),
  chooseDataFolder: call('choose-data-folder'),
  openDataFolder: call('open-data-folder'),
  updateState: call('update-state'),
  checkForUpdates: call('check-updates'),
  downloadUpdate: call('download-update'),
  installUpdate: call('install-update'),
  onUpdateState(fn: (s: UpdateState) => void) {
    const listener = (_e: unknown, s: UpdateState): void => fn(s);
    ipcRenderer.on('update-state', listener);
    return () => ipcRenderer.removeListener('update-state', listener);
  },
  onBeforeClose(fn: () => Promise<void>) {
    ipcRenderer.removeAllListeners('before-close');
    ipcRenderer.on('before-close', () => {
      void fn().catch(() => {}).finally(() => ipcRenderer.send('ready-to-close'));
    });
  },
} as Api;

contextBridge.exposeInMainWorld('api', api);
