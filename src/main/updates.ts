import { app, type BrowserWindow } from 'electron';
import { autoUpdater } from 'electron-updater';
import type { UpdateState } from '../core/api';

/** Checks GitHub Releases for a newer version. Nothing downloads or installs until the user says so. */
export class Updates {
  state: UpdateState = { kind: 'checking' };
  private version = '';

  constructor(private window: () => BrowserWindow | null) {
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;
    autoUpdater.on('update-available', (i) => {
      this.version = i.version;
      const notes = typeof i.releaseNotes === 'string' ? i.releaseNotes.replace(/<[^>]+>/g, '').trim() : '';
      this.set({ kind: 'available', version: i.version, notes });
    });
    autoUpdater.on('update-not-available', () => this.set({ kind: 'current' }));
    autoUpdater.on('download-progress', (p) =>
      this.set({ kind: 'downloading', version: this.version, percent: Math.round(p.percent) }),
    );
    autoUpdater.on('update-downloaded', (i) => this.set({ kind: 'ready', version: i.version }));
    autoUpdater.on('error', (e) => this.fail(e));
  }

  private set(state: UpdateState): void {
    this.state = state;
    this.window()?.webContents.send('update-state', state);
  }

  private fail(e: unknown): void {
    const text = e instanceof Error ? e.message : String(e);
    const offline = /ENOTFOUND|ERR_INTERNET|ERR_NAME|ERR_NETWORK|ETIMEDOUT|ECONN|EAI_AGAIN/i.test(text);
    this.set({
      kind: 'failed',
      message: offline ? 'No internet connection.' : 'The update server could not be reached.',
    });
  }

  async check(): Promise<void> {
    if (this.state.kind === 'downloading' || this.state.kind === 'ready') return;
    this.set({ kind: 'checking' });
    if (!app.isPackaged) return this.set({ kind: 'current' });
    await autoUpdater.checkForUpdates().catch((e) => this.fail(e));
  }

  async download(): Promise<void> {
    if (this.state.kind !== 'available') return;
    this.set({ kind: 'downloading', version: this.version, percent: 0 });
    await autoUpdater.downloadUpdate().catch((e) => this.fail(e));
  }

  install(): void {
    if (this.state.kind === 'ready') autoUpdater.quitAndInstall(true, true);
  }
}
