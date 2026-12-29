import { useMemo, useState } from 'react';
import { usedElsewhere } from '../../core/material';
import { describe } from '../../core/shapes';
import type { Batch, Job } from '../../core/types';
import { EditText, num } from './ui';

const natural = new Intl.Collator('en', { numeric: true });

export function DrawingsTab({ job, batch, edit }: { job: Job; batch: Batch; edit: (fn: (b: Batch) => Batch) => void }) {
  const [find, setFind] = useState('');
  const [seq, setSeq] = useState('');
  const [show, setShow] = useState<'all' | 'in' | 'left'>('all');
  const used = useMemo(() => usedElsewhere(job.batches, batch.id), [job.batches, batch.id]);
  const sequences = useMemo(
    () => [...new Set(job.drawings.flatMap((d) => Object.keys(d.sequences)))].sort(natural.compare),
    [job.drawings],
  );
  const rows = useMemo(
    () =>
      job.drawings
        .map((d) => {
          const main = d.parts.find((p) => p.mark === d.mark) ?? d.parts[0];
          return { d, what: describe(main.type, main.size, main.len).description, kind: main.desc };
        })
        .sort((a, b) => natural.compare(a.d.mark, b.d.mark)),
    [job.drawings],
  );
  const words = find.toLowerCase().split(/[\s,]+/).filter(Boolean);
  const shown = rows.filter(({ d, what, kind }) => {
    if (seq && !d.sequences[seq]) return false;
    if (show === 'in' && !batch.drawings[d.mark]) return false;
    if (show === 'left' && (used[d.mark] ?? 0) + (batch.drawings[d.mark] ?? 0) >= d.qty) return false;
    const text = `${d.mark} ${what} ${kind}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
  const set = (mark: string, n: number): void =>
    edit((b) => {
      const { [mark]: _, ...rest } = b.drawings;
      return { ...b, drawings: n > 0 ? { ...rest, [mark]: n } : rest };
    });
  /** What a tick adds: whatever the other batches have not taken, or only the chosen sequence. */
  const wanted = (d: Job['drawings'][number]): number => {
    const left = Math.max(0, d.qty - (used[d.mark] ?? 0));
    return seq ? Math.min(left, d.sequences[seq] ?? 0) : left;
  };
  const setAll = (on: boolean): void =>
    edit((b) => {
      const next = { ...b.drawings };
      for (const { d } of shown) {
        if (!on) delete next[d.mark];
        else if (wanted(d) > 0) next[d.mark] = Math.max(next[d.mark] ?? 0, wanted(d));
      }
      return { ...b, drawings: next };
    });
  const count = Object.keys(batch.drawings).length;

  return (
    <>
      <div className="tools">
        <input type="search" placeholder="Find a drawing or profile" aria-label="Find a drawing or profile" value={find} onChange={(e) => setFind(e.target.value)} />
        <select aria-label="Sequence" value={seq} onChange={(e) => setSeq(e.target.value)}>
          <option value="">All sequences</option>
          {sequences.map((s) => <option key={s} value={s}>Sequence {s}</option>)}
        </select>
        <select aria-label="Show" value={show} onChange={(e) => setShow(e.target.value as typeof show)}>
          <option value="all">All drawings</option>
          <option value="in">In this batch</option>
          <option value="left">Not fully batched</option>
        </select>
        <button onClick={() => setAll(true)}>Add all shown</button>
        <button onClick={() => setAll(false)}>Remove all shown</button>
        <div className="spacer" />
        <span className="aside">{num(count)} of {num(job.drawings.length)} drawings in this batch</span>
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr><th /><th>Drawing</th><th>Main piece</th><th>Type</th><th>Sequences</th><th className="n">In job</th><th className="n">Other batches</th><th className="n">This batch</th></tr>
          </thead>
          <tbody>
            {shown.map(({ d, what, kind }) => {
              const n = batch.drawings[d.mark] ?? 0;
              const others = used[d.mark] ?? 0;
              return (
                <tr key={d.mark} className={n ? '' : 'off'}>
                  <td className="tick">
                    <input type="checkbox" aria-label={`Include ${d.mark}`} checked={n > 0} disabled={!n && !wanted(d)} onChange={() => set(d.mark, n ? 0 : wanted(d))} />
                  </td>
                  <td className="mono">{d.mark}</td>
                  <td className="mono">{what}</td>
                  <td>{kind.toLowerCase()}</td>
                  <td>{Object.keys(d.sequences).sort(natural.compare).join(', ')}</td>
                  <td className="n">{d.qty}</td>
                  <td className="n">{others || ''}</td>
                  <td className="n">
                    <EditText
                      className="qty" label={`Quantity of ${d.mark}`} value={String(n)}
                      check={(t) => /^\d+$/.test(t.trim()) && Number(t) <= d.qty} onSave={(t) => set(d.mark, Number(t))}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!shown.length && <p className="none">No drawings match these filters.</p>}
      </div>
    </>
  );
}
