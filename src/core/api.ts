import type { Job, JobSummary, Settings } from './types';

export type UpdateState =
  | { kind: 'checking' }
  | { kind: 'current' }
  | { kind: 'available'; version: string; notes: string }
  | { kind: 'downloading'; version: string; percent: number }
  | { kind: 'ready'; version: string }
  | { kind: 'failed'; message: string };

export type ExportKind = 'short-list' | 'cut-list' | 'order';

export interface PickedFile {
  name: string;
  text: string;
}

/** What the window can ask the main process to do. */
export interface Api {
  version(): Promise<string>;
  listJobs(): Promise<JobSummary[]>;
  loadJob(id: string): Promise<Job>;
  saveJob(job: Job): Promise<void>;
  deleteJob(id: string): Promise<void>;
  getSettings(): Promise<Settings>;
  saveSettings(s: Settings): Promise<void>;
  openKss(): Promise<PickedFile | null>;
  /** Saves the export and opens it. Returns the path, or null when cancelled. */
  exportBatch(job: Job, batchId: string, kind: ExportKind): Promise<string | null>;
  dataFolder(): Promise<string>;
  chooseDataFolder(): Promise<string | null>;
  openDataFolder(): Promise<void>;
  updateState(): Promise<UpdateState>;
  checkForUpdates(): Promise<void>;
  downloadUpdate(): Promise<void>;
  installUpdate(): Promise<void>;
  onUpdateState(fn: (s: UpdateState) => void): () => void;
  /** Runs before the window closes so that nothing typed is lost. */
  onBeforeClose(fn: () => Promise<void>): void;
}
