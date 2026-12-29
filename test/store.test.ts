import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, expect, test } from 'vitest';
import type { Job } from '../src/core/types';
import { DEFAULT_SETTINGS } from '../src/core/defaults';
import { Store } from '../src/main/store';

const job = (name: string): Job => ({
  id: 'j1', schema: 1, number: '1', name, customer: '', location: '', createdAt: '', updatedAt: '2027-01-01', imports: [], drawings: [], batches: [],
});
let home: string;
let store: Store;
beforeEach(async () => {
  home = await fs.mkdtemp(path.join(os.tmpdir(), 'nest-'));
  store = new Store(home);
});

test('saves, lists, loads and deletes jobs', async () => {
  expect(await store.jobs()).toEqual([]);
  await Promise.all([store.save(job('a')), store.save(job('b')), store.save(job('c'))]);
  expect((await store.load('j1')).name).toBe('c');
  expect(await store.jobs()).toHaveLength(1);
  await store.remove('j1');
  expect(await store.jobs()).toEqual([]);
});

test('a damaged file falls back to the last good copy', async () => {
  await store.save(job('first'));
  await store.save(job('second'));
  const file = path.join(home, 'jobs', 'j1.json');
  await fs.writeFile(file, '{"id":');
  expect((await store.load('j1')).name).toBe('first');
  await store.save(job('third'));
  await fs.writeFile(file, '');
  expect((await store.load('j1')).name).toBe('first');
});

test('settings persist, and moving folders brings the jobs along', async () => {
  await store.saveSettings({ ...DEFAULT_SETTINGS, kerf: 2 });
  await store.save(job('a'));
  const next = path.join(home, 'elsewhere');
  await store.setFolder(next);
  expect(await store.folder()).toBe(next);
  expect((await store.settings()).kerf).toBe(2);
  expect((await store.jobs())[0].name).toBe('a');
  expect(await fs.readdir(path.join(home, 'jobs'))).toContain('j1.json');
});

test('refuses ids that could leave the folder', async () => {
  await expect(store.load('../config')).rejects.toThrow('Bad job id');
});
