import fs from 'node:fs/promises';
import path from 'node:path';
import { DEFAULT_SETTINGS } from '../core/defaults';
import type { Job, JobSummary, Settings } from '../core/types';

/**
 * Jobs are plain JSON files, one per job, so they can be backed up or kept in a shared folder.
 * Each save goes to a temporary file first, and the previous version is kept as .bak.
 */
export class Store {
  private queue: Promise<unknown> = Promise.resolve();

  /** `home` always holds the settings; jobs sit in `home/jobs` unless another folder is chosen. */
  constructor(private home: string) {}

  private configFile = (): string => path.join(this.home, 'config.json');

  private async config(): Promise<{ dataFolder?: string; settings?: Partial<Settings> }> {
    return (await readJson(this.configFile())) ?? {};
  }

  async folder(): Promise<string> {
    return (await this.config()).dataFolder ?? path.join(this.home, 'jobs');
  }

  /** Switches folders, copying over jobs the new one does not have. The old folder is left alone. */
  setFolder(dataFolder: string): Promise<void> {
    return this.run(async () => {
      const old = await this.folder();
      if (path.resolve(old) === path.resolve(dataFolder)) return;
      await fs.mkdir(dataFolder, { recursive: true });
      for (const f of await list(old)) {
        await fs.copyFile(path.join(old, f), path.join(dataFolder, f), fs.constants.COPYFILE_EXCL).catch((e) => {
          if (e.code !== 'EEXIST') throw e;
        });
      }
      await writeJson(this.configFile(), { ...(await this.config()), dataFolder });
    });
  }

  async settings(): Promise<Settings> {
    const saved = (await this.config()).settings ?? {};
    return {
      ...DEFAULT_SETTINGS, ...saved,
      stockFeet: { ...DEFAULT_SETTINGS.stockFeet, ...saved.stockFeet },
      look: { ...DEFAULT_SETTINGS.look, ...saved.look },
    };
  }

  saveSettings(settings: Settings): Promise<void> {
    return this.run(async () => writeJson(this.configFile(), { ...(await this.config()), settings }));
  }

  async jobs(): Promise<JobSummary[]> {
    const dir = await this.folder();
    const all = await Promise.all(
      (await list(dir)).map(async (f): Promise<JobSummary | null> => {
        const job = await readJson<Job>(path.join(dir, f)).catch(() => null);
        // The file name is what load() uses, so it decides the id.
        if (!job || `${job.id}.json` !== f) return null;
        return {
          id: job.id, number: job.number, name: job.name, customer: job.customer, updatedAt: job.updatedAt,
          drawings: job.drawings.length, batches: job.batches.length,
        };
      }),
    );
    return all.filter((j) => j !== null).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async load(id: string): Promise<Job> {
    const job = await readJson<Job>(await this.file(id));
    if (!job) throw new Error('That job could not be found in the data folder.');
    return job;
  }

  save(job: Job): Promise<void> {
    return this.run(async () => writeJson(await this.file(job.id), job));
  }

  remove(id: string): Promise<void> {
    return this.run(async () => {
      const file = await this.file(id);
      await fs.rm(file, { force: true });
      await fs.rm(`${file}.bak`, { force: true });
    });
  }

  private async file(id: string): Promise<string> {
    if (!/^[\w-]+$/.test(id)) throw new Error('Bad job id.');
    return path.join(await this.folder(), `${id}.json`);
  }

  /** One write at a time, in order. */
  private run<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(fn, fn);
    this.queue = next.catch(() => {});
    return next;
  }
}

async function list(dir: string): Promise<string[]> {
  const names = await fs.readdir(dir).catch((e) => {
    if (e.code === 'ENOENT') return [] as string[];
    throw e;
  });
  return names.filter((n) => n.endsWith('.json'));
}

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8')) as T;
  } catch (e) {
    const missing = (e as NodeJS.ErrnoException).code === 'ENOENT';
    if (!missing && !(e instanceof SyntaxError)) throw e;
    // A damaged or missing file falls back to the last good copy.
    try {
      return JSON.parse(await fs.readFile(`${file}.bak`, 'utf8')) as T;
    } catch {
      if (missing) return null;
      throw new Error(`${path.basename(file)} is damaged and has no usable backup.`);
    }
  }
}

async function writeJson(file: string, value: unknown): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  const handle = await fs.open(tmp, 'w');
  try {
    await handle.writeFile(JSON.stringify(value));
    await handle.sync();
  } finally {
    await handle.close();
  }
  // Never let a damaged file replace a good backup.
  const old = await fs.readFile(file, 'utf8').catch(() => null);
  if (old) {
    try {
      JSON.parse(old);
      await fs.copyFile(file, `${file}.bak`);
    } catch (e) {
      if (!(e instanceof SyntaxError)) throw e;
    }
  }
  await fs.rename(tmp, file);
}
