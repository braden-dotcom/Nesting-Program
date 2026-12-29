import { useEffect, useState } from 'react';
import { formatInches, parseInches } from '../../core/length';
import { FAMILY_NAMES } from '../../core/shapes';
import type { Settings } from '../../core/types';
import { EditText, Field } from './ui';

export function SettingsPage(props: {
  settings: Settings;
  onSave: (s: Settings) => void;
  fail: (e: unknown) => void;
  tell: (t: string) => void;
}) {
  const { settings: s, onSave } = props;
  const [folder, setFolder] = useState('');
  useEffect(() => void window.api.dataFolder().then(setFolder, props.fail), [props.fail]);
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
