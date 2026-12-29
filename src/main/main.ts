import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, session, shell } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { ExportKind } from '../core/api';
import type { Job, Settings } from '../core/types';
import { exportName, makeExport } from './exports';
import { Store } from './store';
import { Updates } from './updates';

// Lets tests run against a throwaway profile.
if (process.env.NESTING_HOME) app.setPath('userData', process.env.NESTING_HOME);

let win: BrowserWindow | null = null;
let closing = false;
const updates = new Updates(() => win);

function createWindow(): void {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1080,
    minHeight: 680,
    show: false,
    title: 'Nesting Program',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#14171a' : '#f3f4f2',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true },
  });
  win.once('ready-to-show', () => win?.show());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  // Give the page a moment to save the last edit before it goes away.
  closing = false;
  win.on('close', (e) => {
    if (closing || !win || win.webContents.isCrashed()) return;
    e.preventDefault();
    const finish = (): void => {
      clearTimeout(timer);
      ipcMain.removeListener('ready-to-close', finish);
      closing = true;
      win?.close();
    };
    const timer = setTimeout(finish, 5000);
    ipcMain.once('ready-to-close', finish);
    win.webContents.send('before-close');
  });
  win.on('closed', () => (win = null));
  void win.loadFile(path.join(__dirname, '../renderer/index.html'));
}

function handlers(store: Store): void {
  const on = <A extends unknown[], R>(name: string, fn: (...args: A) => R): void =>
    ipcMain.handle(name, (_e, ...args) => fn(...(args as A)));

  on('version', () => app.getVersion());
  on('jobs', () => store.jobs());
  on('load-job', (id: string) => store.load(id));
  on('save-job', (job: Job) => store.save(job));
  on('delete-job', (id: string) => store.remove(id));
  on('settings', () => store.settings());
  on('save-settings', async (s: Settings) => {
    await store.saveSettings(s);
    nativeTheme.themeSource = s.look.theme;
  });
  on('data-folder', () => store.folder());
  on('open-data-folder', async () => {
    const dir = await store.folder();
    await fs.mkdir(dir, { recursive: true });
    const problem = await shell.openPath(dir);
    if (problem) throw new Error(problem);
  });
  on('choose-data-folder', async () => {
    const r = await dialog.showOpenDialog(win!, {
      title: 'Choose where jobs are saved',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (r.canceled) return null;
    await store.setFolder(r.filePaths[0]);
    return store.folder();
  });
  on('open-kss', async () => {
    const r = await dialog.showOpenDialog(win!, {
      title: 'Open a KSS file',
      filters: [{ name: 'KSS files', extensions: ['kss'] }, { name: 'All files', extensions: ['*'] }],
      properties: ['openFile'],
    });
    if (r.canceled) return null;
    return { name: path.basename(r.filePaths[0]), text: await fs.readFile(r.filePaths[0], 'latin1') };
  });
  on('export', async (job: Job, batchId: string, kind: ExportKind) => {
    const data = await makeExport(job, batchId, kind, await store.settings());
    const r = await dialog.showSaveDialog(win!, {
      defaultPath: path.join(app.getPath('documents'), exportName(job, batchId, kind)),
      filters: [kind === 'order' ? { name: 'Spreadsheet', extensions: ['csv'] } : { name: 'PDF', extensions: ['pdf'] }],
    });
    if (r.canceled || !r.filePath) return null;
    await fs.writeFile(r.filePath, data).catch((e: NodeJS.ErrnoException) => {
      if (e.code === 'EBUSY' || e.code === 'EPERM') {
        throw new Error('That file is open in another program. Close it and try again.');
      }
      throw e;
    });
    await shell.openPath(r.filePath);
    return r.filePath;
  });
  on('update-state', () => updates.state);
  on('check-updates', () => updates.check());
  on('download-update', () => updates.download());
  on('install-update', () => updates.install());
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  void app.whenReady().then(async () => {
    session.defaultSession.setPermissionRequestHandler((_wc, _permission, done) => done(false));
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        { role: 'editMenu' },
        { label: 'View', submenu: [{ role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }, { role: 'togglefullscreen' }] },
      ]),
    );
    const store = new Store(app.getPath('userData'));
    handlers(store);
    // Set before the window opens so it never flashes the wrong theme.
    nativeTheme.themeSource = await store.settings().then((s) => s.look.theme, () => 'system' as const);
    createWindow();
    win!.setMenuBarVisibility(false);
    void updates.check();
  });
  app.on('window-all-closed', () => app.quit());
}
