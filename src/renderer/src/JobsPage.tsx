import { useState } from 'react';
import type { PickedFile } from '../../core/api';
import type { JobSummary } from '../../core/types';
import { Dialog, Empty } from './ui';

export function JobsPage(props: {
  jobs: JobSummary[] | null;
  onOpen: (id: string) => void;
  onNew: () => void;
  onDrop: (f: PickedFile) => void;
  onDelete: (id: string) => void;
  fail: (e: unknown) => void;
}) {
  const [find, setFind] = useState('');
  const [over, setOver] = useState(false);
  const [doomed, setDoomed] = useState<JobSummary | null>(null);
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = (props.jobs ?? []).filter((j) => {
    const text = `${j.number} ${j.name} ${j.customer}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });

  return (
    <div
      className={`page ${over ? 'drop' : ''}`}
      onDragOver={(e) => (e.preventDefault(), setOver(true))}
      onDragLeave={(e) => e.currentTarget === e.target && setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files[0];
        if (f) f.text().then((text) => props.onDrop({ name: f.name, text }), props.fail);
      }}
    >
      <header className="top">
        <h1>Jobs</h1>
        <div className="spacer" />
        {!!props.jobs?.length && (
          <input type="search" placeholder="Find a job" aria-label="Find a job" value={find} onChange={(e) => setFind(e.target.value)} />
        )}
        <button className="primary" onClick={props.onNew}>Import KSS file</button>
      </header>
      {props.jobs && !props.jobs.length ? (
        <Empty title="No jobs yet">
          <p>Import a KSS file, or drop one anywhere on this page. Every job you import is saved here.</p>
          <button className="primary" onClick={props.onNew}>Import KSS file</button>
        </Empty>
      ) : (
        <div className="scroll">
          <table className="jobs">
            <thead>
              <tr><th>Number</th><th>Name</th><th>Customer</th><th className="n">Drawings</th><th className="n">Batches</th><th>Last changed</th><th /></tr>
            </thead>
            <tbody>
              {shown.map((j) => (
                <tr key={j.id} onClick={() => props.onOpen(j.id)}>
                  <td><button className="link" onClick={(e) => (e.stopPropagation(), props.onOpen(j.id))}>{j.number || 'No number'}</button></td>
                  <td>{j.name}</td>
                  <td>{j.customer}</td>
                  <td className="n">{j.drawings}</td>
                  <td className="n">{j.batches}</td>
                  <td>{new Date(j.updatedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</td>
                  <td className="n"><button className="quiet" onClick={(e) => (e.stopPropagation(), setDoomed(j))}>Delete</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          {props.jobs && !shown.length && <p className="none">No jobs match “{find}”.</p>}
        </div>
      )}
      {doomed && (
        <Dialog
          title={`Delete ${doomed.number} ${doomed.name}?`}
          onClose={() => setDoomed(null)}
          actions={
            <>
              <button autoFocus onClick={() => setDoomed(null)}>Keep job</button>
              <button className="danger" onClick={() => (props.onDelete(doomed.id), setDoomed(null))}>Delete job</button>
            </>
          }
        >
          <p>This removes the job, its {doomed.batches} batch(es) and their nests from this computer. It cannot be undone.</p>
        </Dialog>
      )}
    </div>
  );
}
