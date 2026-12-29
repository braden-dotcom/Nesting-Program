import { useMemo, useState } from 'react';
import type { ExportKind, PickedFile } from '../../core/api';
import { parseKss } from '../../core/kss';
import { buildGroups, isShopStud, printable } from '../../core/material';
import { currentNest, stockFor } from '../../core/nest';
import type { Batch, Group, GroupNest, Job, Settings } from '../../core/types';
import { makeBatch, type Save } from './App';
import { DrawingsTab } from './DrawingsTab';
import { MaterialTab } from './MaterialTab';
import { NestTab } from './NestTab';
import { OrderTab } from './OrderTab';
import type { NestRequest } from './nest.worker';
import { Dialog, Empty, Field, num } from './ui';

const TABS = ['Drawings', 'Material', 'Nesting', 'Order'] as const;

export function JobPage(props: {
  job: Job;
  settings: Settings;
  change: (fn: (j: Job) => Job) => void;
  save: Save;
  flush: () => Promise<void>;
  fail: (e: unknown) => void;
  tell: (t: string) => void;
  pick: (then: (f: PickedFile) => void) => void;
}) {
  const { job, settings, change, fail, tell } = props;
  const [batchId, setBatchId] = useState(job.batches[job.batches.length - 1]?.id ?? '');
  const [tab, setTab] = useState<(typeof TABS)[number]>('Drawings');
  const [dialog, setDialog] = useState<'details' | 'batch' | 'delete' | null>(job.number ? null : 'details');
  const [working, setWorking] = useState<{ done: number; of: number } | null>(null);
  const [exporting, setExporting] = useState(false);
  const batch = job.batches.find((b) => b.id === batchId) ?? job.batches[0];

  const groups = useMemo(
    () => (batch ? buildGroups(job.drawings, batch, settings) : []),
    [job.drawings, batch, settings],
  );
  const linear = useMemo(() => printable(groups).filter((g) => g.category === 'linear'), [groups]);
  const stale = batch ? linear.filter((g) => !currentNest(g, batch, settings)) : [];

  const editBatch = (fn: (b: Batch) => Batch, target = batch?.id): void =>
    change((j) => ({ ...j, batches: j.batches.map((b) => (b.id === target ? fn(b) : b)) }));

  const runNest = (which: Group[]): void => {
    if (!which.length || working || !batch) return;
    const target = batch.id;
    const worker = new Worker(new URL('./nest.worker.ts', import.meta.url), { type: 'module' });
    const results: Record<string, GroupNest> = {};
    setWorking({ done: 0, of: which.length });
    worker.onerror = (e) => {
      worker.terminate();
      setWorking(null);
      fail(e.message || 'Nesting stopped unexpectedly.');
    };
    worker.onmessage = (e: MessageEvent<{ key: string; nest: GroupNest } | { done: true }>) => {
      if ('done' in e.data) {
        worker.terminate();
        setWorking(null);
        editBatch((b) => ({ ...b, nests: { ...b.nests, ...results }, nestedAt: new Date().toISOString() }), target);
        return;
      }
      results[e.data.key] = e.data.nest;
      setWorking({ done: Object.keys(results).length, of: which.length });
    };
    const request: NestRequest = {
      jobs: which.map((group) => ({ group, stock: stockFor(group, batch, settings) })),
      settings,
    };
    worker.postMessage(request);
  };

  const doExport = async (kind: ExportKind): Promise<void> => {
    if (!batch || exporting) return;
    setExporting(true);
    try {
      const path = await window.api.exportBatch(job, batch.id, kind);
      if (path) tell(`Saved ${path}`);
    } catch (e) {
      fail(e);
    } finally {
      setExporting(false);
    }
  };

  const reimport = (f: PickedFile): void => {
    try {
      const k = parseKss(f.text);
      const before = new Map(job.drawings.map((d) => [d.mark, d]));
      const after = new Map(k.drawings.map((d) => [d.mark, d]));
      const added = k.drawings.filter((d) => !before.has(d.mark)).length;
      const removed = job.drawings.filter((d) => !after.has(d.mark)).length;
      const changed = k.drawings.filter((d) => {
        const old = before.get(d.mark);
        return old && JSON.stringify(old) !== JSON.stringify(d);
      }).length;
      change((j) => ({
        ...j,
        drawings: k.drawings,
        imports: [...j.imports, { file: f.name, at: new Date().toISOString(), exportedOn: k.exportedOn }],
        batches: j.batches.map((b) => ({
          ...b,
          drawings: Object.fromEntries(
            Object.entries(b.drawings)
              .filter(([m]) => after.has(m))
              .map(([m, n]) => {
                // A batch that had all of a drawing still has all of it after a quantity change.
                const old = before.get(m)?.qty ?? n;
                const now = after.get(m)!.qty;
                return [m, n === old ? now : Math.min(n, now)];
              }),
          ),
        })),
      }));
      tell(`Updated from ${f.name}: ${added} new, ${changed} changed, ${removed} removed. New drawings are not in a batch yet.`);
    } catch (e) {
      fail(e);
    }
  };

  const studs = useMemo(() => {
    if (settings.includeShopStuds || !batch) return 0;
    return job.drawings.reduce((sum, d) => {
      const n = batch.drawings[d.mark] ?? 0;
      return n ? sum + d.parts.filter(isShopStud).reduce((a, p) => a + (p.qty * n) / d.qty, 0) : sum;
    }, 0);
  }, [job.drawings, batch, settings.includeShopStuds]);

  return (
    <div className="page">
      <header className="top job">
        <div>
          <h1>{[job.number, job.name].filter(Boolean).join(' ') || 'Untitled job'}</h1>
          <p>
            {[job.customer, job.location].filter(Boolean).join(', ')}
            <button className="link" onClick={() => setDialog('details')}>Edit job details</button>
            <button className="link" onClick={() => props.pick(reimport)}>Import revised KSS</button>
          </p>
        </div>
        <div className="spacer" />
        <span className={`saved ${props.save}`} role="status">
          {{ saved: 'Saved', saving: 'Saving', failed: 'Not saved' }[props.save]}
          {props.save === 'failed' && <button className="link" onClick={() => void props.flush().catch(() => {})}>Try again</button>}
        </span>
        <button disabled={!batch || exporting} onClick={() => void doExport('short-list')}>Short List PDF</button>
        <button
          className="primary" disabled={!batch || exporting || !!stale.length}
          title={stale.length ? 'Nest this batch first' : undefined}
          onClick={() => void doExport('cut-list')}
        >
          Cut List PDF
        </button>
      </header>

      <div className="batches" role="group" aria-label="Batches">
        {job.batches.map((b) => (
          <button key={b.id} className={b.id === batch?.id ? 'on' : ''} aria-pressed={b.id === batch?.id} onClick={() => setBatchId(b.id)}>
            <b>Batch {b.number}</b>
            {b.remark && <span>{b.remark}</span>}
          </button>
        ))}
        <button
          className="add"
          onClick={() => {
            const b = makeBatch(job);
            change((j) => ({ ...j, batches: [...j.batches, b] }));
            setBatchId(b.id);
            setTab('Drawings');
          }}
        >
          New batch
        </button>
        <div className="spacer" />
        {batch && <button className="link" onClick={() => setDialog('batch')}>Edit batch</button>}
        {batch && <button className="link" onClick={() => setDialog('delete')}>Delete batch</button>}
      </div>

      {!batch ? (
        <Empty title="No batches"><p>A batch is the set of drawings that go on one short list and cut list.</p></Empty>
      ) : (
        <>
          <div className="tabs" role="tablist">
            {TABS.map((t) => (
              <button key={t} role="tab" aria-selected={t === tab} onClick={() => setTab(t)}>
                {t}
                {t === 'Nesting' && !!stale.length && <i title={`${stale.length} profiles to nest`}>{stale.length}</i>}
              </button>
            ))}
            <div className="spacer" />
            {!!studs && tab === 'Material' && (
              <span className="aside">{num(studs)} shop studs left off. Change this in Settings.</span>
            )}
          </div>
          {tab === 'Drawings' && <DrawingsTab key={batch.id} job={job} batch={batch} edit={editBatch} />}
          {tab === 'Material' && <MaterialTab key={batch.id} groups={groups} batch={batch} edit={editBatch} />}
          {tab === 'Nesting' && (
            <NestTab key={batch.id} groups={linear} batch={batch} settings={settings} edit={editBatch} run={runNest} working={working} stale={stale} />
          )}
          {tab === 'Order' && (
            <OrderTab groups={linear} batch={batch} settings={settings} onExport={() => void doExport('order')} exporting={exporting} />
          )}
        </>
      )}

      {dialog === 'details' && (
        <FormDialog
          title="Job details"
          fields={{ number: 'Job number', name: 'Job name', customer: 'Customer', location: 'Location' }}
          values={{ number: job.number, name: job.name, customer: job.customer, location: job.location }}
          onClose={() => setDialog(null)}
          onSave={(v) => change((j) => ({ ...j, ...v }))}
        />
      )}
      {dialog === 'batch' && batch && (
        <FormDialog
          title={`Batch ${batch.number}`}
          fields={{ number: 'Batch number', remark: 'Remark' }}
          values={{ number: String(batch.number), remark: batch.remark }}
          check={(v) => (/^\d{1,6}$/.test(v.number.trim()) ? '' : 'The batch number must be a whole number.')}
          onClose={() => setDialog(null)}
          onSave={(v) => editBatch((b) => ({ ...b, number: Number(v.number), remark: v.remark }))}
        />
      )}
      {dialog === 'delete' && batch && (
        <Dialog
          title={`Delete batch ${batch.number}?`}
          onClose={() => setDialog(null)}
          actions={
            <>
              <button autoFocus onClick={() => setDialog(null)}>Keep batch</button>
              <button
                className="danger"
                onClick={() => {
                  change((j) => ({ ...j, batches: j.batches.filter((b) => b.id !== batch.id) }));
                  setDialog(null);
                }}
              >
                Delete batch
              </button>
            </>
          }
        >
          <p>Its nests and notes are removed. The drawings go back to being unbatched.</p>
        </Dialog>
      )}
    </div>
  );
}

function FormDialog<K extends string>(props: {
  title: string;
  fields: Record<K, string>;
  values: Record<K, string>;
  check?: (v: Record<K, string>) => string;
  onClose: () => void;
  onSave: (v: Record<K, string>) => void;
}) {
  const [values, setValues] = useState(props.values);
  const [problem, setProblem] = useState('');
  const save = (): void => {
    const p = props.check?.(values) ?? '';
    setProblem(p);
    if (p) return;
    props.onSave(values);
    props.onClose();
  };
  return (
    <Dialog
      title={props.title}
      onClose={props.onClose}
      actions={
        <>
          <button onClick={props.onClose}>Cancel</button>
          <button className="primary" onClick={save}>Save</button>
        </>
      }
    >
      {(Object.keys(props.fields) as K[]).map((k, i) => (
        <Field key={k} label={props.fields[k]}>
          <input
            autoFocus={!i} value={values[k]}
            onChange={(e) => setValues({ ...values, [k]: e.target.value })}
            onKeyDown={(e) => e.key === 'Enter' && save()}
          />
        </Field>
      ))}
      {problem && <p className="problem" role="alert">{problem}</p>}
    </Dialog>
  );
}
