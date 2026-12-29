import { useState } from 'react';
import { formatFeet, formatInches } from '../../core/length';
import { plateKey } from '../../core/material';
import type { Batch, Group, Line } from '../../core/types';
import { EditText, Empty, num } from './ui';

export function MaterialTab({ groups, batch, edit }: { groups: Group[]; batch: Batch; edit: (fn: (b: Batch) => Batch) => void }) {
  const [find, setFind] = useState('');
  if (!groups.length) return <Empty title="Nothing in this batch"><p>Add drawings on the Drawings tab.</p></Empty>;

  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (g: Group, l: Line): boolean => {
    const text = `${l.mark} ${l.description} ${g.grade} ${l.remark} ${l.poRef}`.toLowerCase();
    return words.every((w) => text.includes(w));
  };
  const shown = groups.map((g) => ({ g, lines: g.lines.filter((l) => matches(g, l)) })).filter((x) => x.lines.length);
  const total = groups.reduce((a, g) => a + g.weight, 0);

  const setLine = (l: Line, part: { poRef?: string; exclude?: boolean }): void =>
    edit((b) => {
      const next = { ...b.overrides[l.key], ...part };
      if (next.poRef === l.autoPoRef) delete next.poRef;
      if (!next.exclude) delete next.exclude;
      const { [l.key]: _, ...rest } = b.overrides;
      return { ...b, overrides: Object.keys(next).length ? { ...rest, [l.key]: next } : rest };
    });

  /** Moves one plate size between the plate blocks and flat bar. */
  const toggleBar = (g: Group, l: Line): void =>
    edit((b) => {
      if (g.category === 'plate') return { ...b, asBar: { ...b.asBar, [plateKey(g.title, l.width, g.grade)]: true } };
      const key = Object.keys(b.asBar).find((k) => barTitle(k) === g.key);
      if (!key) return b;
      const { [key]: _, ...rest } = b.asBar;
      return { ...b, asBar: rest };
    });

  return (
    <>
      <div className="tools">
        <input type="search" placeholder="Find a mark, profile or note" aria-label="Find a mark, profile or note" value={find} onChange={(e) => setFind(e.target.value)} />
        <div className="spacer" />
        <span className="aside">{num(total)} lbs in this batch</span>
      </div>
      <div className="scroll">
        <table className="material">
          <thead>
            <tr><th /><th>Mark</th><th className="n">Qty</th><th>Description</th><th className="n">Length</th><th>Remark</th><th>PO Ref</th><th /></tr>
          </thead>
          {shown.map(({ g, lines }) => {
            const fromPlate = g.family === 'BAR' && Object.keys(batch.asBar).some((k) => barTitle(k) === g.key);
            return (
              <tbody key={g.key}>
                <tr className="block">
                  <td colSpan={5}><b className="mono">{g.title}</b> {g.grade}</td>
                  <td colSpan={3} className="n">
                    {num(g.qty)} pcs
                    {g.category !== 'other' && `, ${num(g.measure, 2)} ${g.category === 'plate' ? 'sq ft' : 'ft'}`}
                    {g.weight > 0 && `, ${num(g.weight)} lbs`}
                    {g.category === 'linear' && g.qty > 0 && !g.weight && <em> Weight not known for this size</em>}
                  </td>
                </tr>
                {lines.map((l, i) => (
                  <tr key={l.key} className={l.excluded ? 'off' : ''}>
                    <td className="tick">
                      <input type="checkbox" aria-label={`Print ${l.mark || l.description}`} checked={!l.excluded} onChange={() => setLine(l, { exclude: !l.excluded })} />
                    </td>
                    <td className="mono">{l.mark}</td>
                    <td className="n">{num(l.qty)}</td>
                    <td className="mono">{l.description}</td>
                    <td className="n mono">{l.len ? formatFeet(l.len) : ''}</td>
                    <td>{l.remark}</td>
                    <td><EditText className="note" label={`PO Ref for ${l.mark || l.description}`} value={l.poRef} onSave={(poRef) => setLine(l, { poRef })} /></td>
                    <td className="n">
                      {g.category === 'plate' && (i === 0 || lines[i - 1].width !== l.width) && (
                        <button className="quiet" onClick={() => toggleBar(g, l)}>Nest {formatInches(l.width)}" as bar</button>
                      )}
                      {fromPlate && i === 0 && <button className="quiet" onClick={() => toggleBar(g, l)}>Back to plate</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            );
          })}
        </table>
        {!shown.length && <p className="none">Nothing matches “{find}”.</p>}
      </div>
    </>
  );
}

/** "PL 1/2|192|A36" -> "BAR 1/2 x 12|A36", the key of the flat bar group it turns into. */
function barTitle(key: string): string {
  const [title, width, grade] = key.split('|');
  return `${title.replace(/^PL/, 'BAR')} x ${formatInches(Number(width))}|${grade}`;
}
