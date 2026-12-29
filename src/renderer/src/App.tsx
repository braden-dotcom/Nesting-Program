import { useCallback, useEffect, useRef, useState } from 'react';
import type { PickedFile, UpdateState } from '../../core/api';
import { lookVars } from '../../core/colors';
import { parseKss } from '../../core/kss';
import type { Batch, Job, JobSummary, Settings } from '../../core/types';
import { JobPage } from './JobPage';
import { JobsPage } from './JobsPage';
import { SettingsPage } from './SettingsPage';
import { UpdateGate, UpdateStatus } from './UpdateGate';
import { errorText, id } from './ui';

export type Save = 'saved' | 'saving' | 'failed';

export function makeBatch(job: Pick<Job, 'batches' | 'drawings'>): Batch {
  const used: Record<string, number> = {};
  for (const b of job.batches) for (const [m, n] of Object.entries(b.drawings)) used[m] = (used[m] ?? 0) + n;
  const drawings: Record<string, number> = {};
  for (const d of job.drawings) {
    const left = d.qty - (used[d.mark] ?? 0);
    if (left > 0) drawings[d.mark] = left;
  }
  return {
    id: id(),
    number: Math.max(0, ...job.batches.map((b) => b.number)) + 1,
    remark: '',
    createdAt: new Date().toISOString(),
    drawings, overrides: {}, asBar: {}, stock: {}, nests: {}, nestedAt: null,
  };
}

export function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [jobs, setJobs] = useState<JobSummary[] | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [page, setPage] = useState<'jobs' | 'settings'>('jobs');
  const [save, setSave] = useState<Save>('saved');
  const [notice, setNotice] = useState<{ text: string; bad: boolean } | null>(null);
  const [update, setUpdate] = useState<UpdateState>({ kind: 'checking' });
  const [version, setVersion] = useState('');
  const pending = useRef<Job | null>(null);
  const timer = useRef(0);

  const fail = useCallback((e: unknown) => setNotice({ text: errorText(e), bad: true }), []);
  const tell = useCallback((text: string) => setNotice({ text, bad: false }), []);
  const refresh = useCallback(() => window.api.listJobs().then(setJobs, fail), [fail]);

  /** Writes any waiting edits to disk now. */
  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const j = pending.current;
    if (!j) return;
    pending.current = null;
    try {
      await window.api.saveJob(j);
      if (!pending.current) setSave('saved');
    } catch (e) {
      pending.current ??= j;
      setSave('failed');
      fail(e);
      throw e;
    }
  }, [fail]);

  useEffect(() => {
    void window.api.getSettings().then(setSettings, fail);
    void window.api.version().then(setVersion);
    void window.api.updateState().then(setUpdate);
    void refresh();
    window.api.onBeforeClose(flush);
    return window.api.onUpdateState(setUpdate);
  }, [fail, flush, refresh]);

  // Puts the chosen colours on the page.
  useEffect(() => {
    if (!settings) return;
    const vars = Object.entries(lookVars(settings.look));
    const root = document.documentElement.style;
    root.colorScheme = settings.look.theme === 'system' ? 'light dark' : settings.look.theme;
    for (const [k, v] of vars) root.setProperty(k, v);
    return () => vars.forEach(([k]) => root.removeProperty(k));
  }, [settings]);

  // Shown at once and saved in order. A failed save puts back what is on disk.
  const saveSettings = (s: Settings): void => {
    setSettings(s);
    window.api.saveSettings(s).catch((e) => {
      fail(e);
      void window.api.getSettings().then(setSettings, fail);
    });
  };

  useEffect(() => {
    if (!notice || notice.bad) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const change = useCallback(
    (fn: (j: Job) => Job) => {
      setJob((old) => {
        if (!old) return old;
        const next = fn(old);
        if (next === old) return old;
        const stamped = { ...next, updatedAt: new Date().toISOString() };
        pending.current = stamped;
        clearTimeout(timer.current);
        timer.current = window.setTimeout(() => void flush().catch(() => {}), 400);
        return stamped;
      });
      setSave('saving');
    },
    [flush],
  );

  const go = async (to: 'jobs' | 'settings'): Promise<void> => {
    try {
      await flush();
    } catch {
      return; // Stay put so that unsaved work is not dropped.
    }
    setJob(null);
    setPage(to);
    void refresh();
  };

  const create = async (file: PickedFile): Promise<void> => {
    try {
      const k = parseKss(file.text);
      const now = new Date().toISOString();
      const made: Job = {
        // Tekla often writes the job name in both places. Leave the number blank so the app asks for it.
        id: id(), schema: 1, number: k.jobNumber.toLowerCase() === k.jobName.toLowerCase() ? '' : k.jobNumber, name: k.jobName, customer: '', location: '',
        createdAt: now, updatedAt: now,
        imports: [{ file: file.name, at: now, exportedOn: k.exportedOn }],
        drawings: k.drawings, batches: [],
      };
      made.batches = [makeBatch(made)];
      await window.api.saveJob(made);
      setJob(made);
      setSave('saved');
      if (k.warnings.length) setNotice({ text: `Imported with ${k.warnings.length} warning(s). ${k.warnings.slice(0, 3).join(' ')}`, bad: true });
      else tell(`Imported ${k.drawings.length} drawings from ${file.name}.`);
    } catch (e) {
      fail(e);
    }
  };

  const pick = (then: (f: PickedFile) => void): void => {
    window.api.openKss().then((f) => f && then(f), fail);
  };

  if (!settings) return <div className="boot">{notice?.text}</div>;
  return (
    <div className="shell">
      <nav className="side">
        <div className={`brand ${settings.logo ? 'own' : ''}`}>
          {settings.logo ? (
            <img src={settings.logo} alt={settings.company} />
          ) : (
            <svg viewBox="0 0 32 32" aria-hidden="true">
              <path d="M4 5h24v5H19v12h9v5H4v-5h9V10H4z" />
            </svg>
          )}
          <b>Nesting Program</b>
        </div>
        <button className={page === 'jobs' ? 'on' : ''} onClick={() => void go('jobs')}>Jobs</button>
        <button className={page === 'settings' && !job ? 'on' : ''} onClick={() => void go('settings')}>Settings</button>
        <UpdateStatus state={update} version={version} />
      </nav>
      <main>
        {job ? (
          <JobPage
            key={job.id} job={job} settings={settings} change={change} save={save} flush={flush}
            fail={fail} tell={tell} pick={pick}
          />
        ) : page === 'settings' ? (
          <SettingsPage
            settings={settings} fail={fail} tell={tell}
            onSave={saveSettings}
          />
        ) : (
          <JobsPage
            jobs={jobs}
            onOpen={(j) => window.api.loadJob(j).then((x) => (setSave('saved'), setJob(x)), fail)}
            onNew={() => pick((f) => void create(f))}
            onDrop={(f) => void create(f)}
            onDelete={(j) => window.api.deleteJob(j).then(refresh, fail)}
            fail={fail}
          />
        )}
      </main>
      {notice && (
        <div className={`notice ${notice.bad ? 'bad' : ''}`} role={notice.bad ? 'alert' : 'status'}>
          <span>{notice.text}</span>
          <button aria-label="Dismiss" onClick={() => setNotice(null)}>×</button>
        </div>
      )}
      <UpdateGate state={update} flush={flush} />
    </div>
  );
}
