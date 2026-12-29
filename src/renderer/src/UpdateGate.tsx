import { useEffect, useState } from 'react';
import type { UpdateState } from '../../core/api';
import { Dialog } from './ui';

/** Covers the app at launch while it looks for a new version, then offers one if there is one. */
export function UpdateGate({ state, flush }: { state: UpdateState; flush: () => Promise<void> }) {
  const [waiting, setWaiting] = useState(true);
  const [later, setLater] = useState('');

  useEffect(() => {
    // A slow connection should never keep anyone out of their jobs.
    const t = setTimeout(() => setWaiting(false), 6000);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (state.kind !== 'checking') setWaiting(false);
    if (state.kind === 'ready') void flush().then(() => window.api.installUpdate(), () => {});
  }, [state, flush]);

  if (state.kind === 'checking' && waiting) {
    return (
      <div className="gate" role="status">
        <div className="sweep" />
        <p>Checking for updates</p>
      </div>
    );
  }
  if (state.kind === 'available' && later !== state.version) {
    return (
      <Dialog
        title={`Version ${state.version} is ready`}
        onClose={() => setLater(state.version)}
        actions={
          <>
            <button onClick={() => setLater(state.version)}>Later</button>
            <button className="primary" autoFocus onClick={() => void window.api.downloadUpdate()}>Update now</button>
          </>
        }
      >
        <p>The app will download the update, restart, and open again. Your jobs stay as they are.</p>
        {state.notes && <pre className="notes">{state.notes}</pre>}
      </Dialog>
    );
  }
  if (state.kind === 'downloading' || state.kind === 'ready') {
    const percent = state.kind === 'ready' ? 100 : state.percent;
    return (
      <div className="gate" role="status">
        <progress max={100} value={percent} />
        <p>{state.kind === 'ready' ? 'Restarting to finish the update' : `Downloading version ${state.version}, ${percent}%`}</p>
      </div>
    );
  }
  return null;
}

export function UpdateStatus({ state, version }: { state: UpdateState; version: string }) {
  const text = {
    checking: 'Checking for updates',
    current: 'Up to date',
    available: 'Update available',
    downloading: 'Downloading update',
    ready: 'Restarting',
    failed: `Update check failed. ${state.kind === 'failed' ? state.message : ''}`,
  }[state.kind];
  return (
    <div className="status">
      <span>Version {version}</span>
      <span>{text}</span>
      {(state.kind === 'current' || state.kind === 'failed') && (
        <button onClick={() => void window.api.checkForUpdates()}>Check again</button>
      )}
      {state.kind === 'available' && <button onClick={() => void window.api.downloadUpdate()}>Update now</button>}
    </div>
  );
}
