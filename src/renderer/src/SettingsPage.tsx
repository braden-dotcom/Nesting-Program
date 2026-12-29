import { useEffect, useRef, useState } from 'react';
import { formatInches, parseInches } from '../../core/length';
import { FAMILY_NAMES } from '../../core/shapes';
import type { Look, Settings } from '../../core/types';
import { readLogo } from './logo';
import { EditText, Field } from './ui';

const COLORS: { key: 'accent' | 'side' | 'bars'; label: string; built: string; choices: string[] }[] = [
  { key: 'accent', label: 'Buttons and highlights', built: '#9c3a26', choices: ['#1c6f96', '#c9410f', '#2e7d4f', '#6d4bb0'] },
  { key: 'side', label: 'Side bar', built: '#20262b', choices: ['#000000', '#123a52', '#1f3d2d', '#e9ebea'] },
  { key: 'bars', label: 'Steel bars', built: '#4d626f', choices: ['#1c6f96', '#9c4a1f', '#3f6b52', '#f4a81d'] },
];

export function SettingsPage(props: {
  settings: Settings;
  onSave: (s: Settings) => void;
  fail: (e: unknown) => void;
  tell: (t: string) => void;
}) {
  const { settings: s, onSave } = props;
  const [folder, setFolder] = useState('');
  useEffect(() => void window.api.dataFolder().then(setFolder, props.fail), [props.fail]);
  const file = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const look = (part: Partial<Look>): void => onSave({ ...s, look: { ...s.look, ...part } });
  const pickLogo = async (f: File): Promise<void> => {
    setReading(true);
    try {
      onSave({ ...s, logo: await readLogo(f) });
      props.tell('Logo saved on this computer.');
    } catch (e) {
      props.fail(e);
    } finally {
      setReading(false);
    }
  };
  const inches = (t: string): number | null => (t.trim() === '' || t.trim() === '0' ? 0 : parseInches(t));
  const valid = (t: string): boolean => {
    const n = inches(t);
    return n !== null && Number.isInteger(n) && n < 384;
  };

  return (
    <div className="page">
      <header className="top"><h1>Settings</h1></header>
      <div className="scroll settings">
        <section>
          <h2>Logo</h2>
          <p>Shown in the app and at the top of the Short List and Cut List. It is saved only on this computer.</p>
          <div className="logo-box">{s.logo ? <img src={s.logo} alt="Your logo" /> : 'No logo'}</div>
          <div className="row">
            <button disabled={reading} onClick={() => file.current?.click()}>{reading ? 'Reading' : 'Choose image or PDF'}</button>
            {s.logo && <button className="quiet" onClick={() => onSave({ ...s, logo: null })}>Remove logo</button>}
          </div>
          <input
            ref={file} type="file" hidden aria-label="Logo file" accept=".png,.jpg,.jpeg,.webp,.bmp,.gif,.svg,.pdf"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void pickLogo(f);
            }}
          />
        </section>
        <section>
          <h2>Appearance</h2>
          <Field label="Mode">
            <select value={s.look.theme} onChange={(e) => look({ theme: e.target.value as Look['theme'] })}>
              <option value="system">Same as Windows</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </Field>
          {COLORS.map((c) => (
            <div className="field" role="group" aria-label={c.label} key={c.key}>
              <span>{c.label}</span>
              <div className="colors">
                {[c.built, ...c.choices].map((v) => {
                  const value = v === c.built ? null : v;
                  return (
                    <button
                      key={v} className={`swatch ${s.look[c.key] === value ? 'on' : ''}`} style={{ '--c': v } as React.CSSProperties}
                      aria-label={value ?? 'Standard color'} aria-pressed={s.look[c.key] === value} title={value ?? 'Standard color'}
                      onClick={() => look({ [c.key]: value })}
                    />
                  );
                })}
                <ColorPicker label={`Custom color: ${c.label}`} value={s.look[c.key] ?? c.built} onPick={(v) => look({ [c.key]: v })} />
              </div>
            </div>
          ))}
          <p>These change the app only. The printed lists stay black and white, apart from your logo.</p>
        </section>
        <section>
          <h2>Lists</h2>
          <Field label="Company name on the lists">
            <EditText label="Company name" value={s.company} onSave={(company) => onSave({ ...s, company })} />
          </Field>
          <label className="check">
            <input type="checkbox" checked={s.markD} onChange={(e) => onSave({ ...s, markD: e.target.checked })} />
            Print D in PO REF for single pieces with no welding
          </label>
          <label className="check">
            <input type="checkbox" checked={s.includeShopStuds} onChange={(e) => onSave({ ...s, includeShopStuds: e.target.checked })} />
            Include shop studs
          </label>
        </section>
        <section>
          <h2>Stock lengths</h2>
          <p>Lengths in feet that you can buy, separated by commas. You can change them for one profile while nesting.</p>
          {Object.entries(FAMILY_NAMES).map(([family, name]) => (
            <Field key={family} label={name}>
              <EditText
                label={`${name} stock lengths`}
                value={(s.stockFeet[family] ?? []).join(', ')}
                check={(t) => t.split(',').every((x) => !x.trim() || (Number(x) > 0 && Number(x) <= 120))}
                onSave={(t) => {
                  const list = [...new Set(t.split(',').filter((x) => x.trim()).map(Number))].sort((a, b) => a - b);
                  onSave({ ...s, stockFeet: { ...s.stockFeet, [family]: list } });
                }}
              />
            </Field>
          ))}
        </section>
        <section>
          <h2>Cutting</h2>
          <Field label="Saw kerf (inches)" hint="Steel lost at each cut, such as 1/8. Your old lists used 0.">
            <EditText label="Saw kerf" value={s.kerf ? formatInches(s.kerf) : '0'} check={valid} onSave={(t) => onSave({ ...s, kerf: inches(t)! })} />
          </Field>
          <Field label="End trim (inches)" hint="Taken off each bar before the first piece.">
            <EditText label="End trim" value={s.trim ? formatInches(s.trim) : '0'} check={valid} onSave={(t) => onSave({ ...s, trim: inches(t)! })} />
          </Field>
        </section>
        <section>
          <h2>Spec names</h2>
          <p>Prints a different spec from the one in the KSS file.</p>
          <table className="map">
            <thead><tr><th>In the KSS file</th><th>On the lists</th><th /></tr></thead>
            <tbody>
              {s.gradeMap.map((g, i) => {
                const set = (part: Partial<typeof g>): void =>
                  onSave({ ...s, gradeMap: s.gradeMap.map((x, n) => (n === i ? { ...x, ...part } : x)) });
                return (
                  <tr key={i}>
                    <td><EditText label="Spec in the KSS file" value={g.from} onSave={(from) => set({ from })} /></td>
                    <td><EditText label="Spec on the lists" value={g.to} onSave={(to) => set({ to })} /></td>
                    <td><button className="quiet" onClick={() => onSave({ ...s, gradeMap: s.gradeMap.filter((_, n) => n !== i) })}>Remove</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <button onClick={() => onSave({ ...s, gradeMap: [...s.gradeMap, { from: '', to: '' }] })}>Add spec</button>
        </section>
        <section>
          <h2>Saved jobs</h2>
          <p>Jobs are saved in this folder. Choose one that is backed up, such as OneDrive or a network drive, to protect them.</p>
          <p className="path">{folder}</p>
          <div className="row">
            <button onClick={() => void window.api.openDataFolder().catch(props.fail)}>Open folder</button>
            <button
              onClick={() =>
                window.api.chooseDataFolder().then((f) => {
                  if (f) setFolder(f), props.tell('Your jobs were copied to the new folder.');
                }, props.fail)
              }
            >
              Change folder
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

/** Saves once the picker closes, because dragging in it sends a change for every shade passed. */
function ColorPicker(props: { label: string; value: string; onPick: (v: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const pick = useRef(props.onPick);
  pick.current = props.onPick;
  useEffect(() => {
    const el = ref.current!;
    const done = (): void => pick.current(el.value);
    el.addEventListener('change', done);
    return () => el.removeEventListener('change', done);
  }, []);
  useEffect(() => void (ref.current!.value = props.value), [props.value]);
  return <input ref={ref} type="color" aria-label={props.label} title={props.label} defaultValue={props.value} />;
}
