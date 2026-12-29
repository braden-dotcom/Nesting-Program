import { useState } from 'react';
import { displayFeet, formatFeet, parseLength } from '../../core/length';
import { currentNest, stockFor } from '../../core/nest';
import type { Bar, Batch, Group, Line, Settings, StockLength } from '../../core/types';
import { EditText, Empty, id, num } from './ui';

export function NestTab(props: {
  groups: Group[];
  batch: Batch;
  settings: Settings;
  edit: (fn: (b: Batch) => Batch) => void;
  run: (g: Group[]) => void;
  working: { done: number; of: number } | null;
  stale: Group[];
}) {
  const { groups, batch, settings, edit, run, working, stale } = props;
  const [picked, setPicked] = useState('');
  const g = groups.find((x) => x.key === picked) ?? groups[0];
  if (!g) return <Empty title="Nothing to nest"><p>This batch has no beams, tube, angle or other bar stock in it.</p></Empty>;

  const nest = currentNest(g, batch, settings);
  const stock = stockFor(g, batch, settings);
  const lines = new Map(g.lines.map((l) => [l.key, l]));
  const bars = nest?.bars ?? [];
  const count = bars.reduce((a, b) => a + b.count, 0);
  const total = bars.reduce((a, b) => a + b.count * b.len, 0);
  const cut = bars.reduce((a, b) => a + b.count * b.cuts.reduce((x, c) => x + c.qty * lines.get(c.key)!.len, 0), 0);
  const longest = Math.max(1, ...bars.map((b) => b.len));
  const missing = nest?.unnested.reduce((a, b) => a + b.qty, 0) ?? 0;
  const custom = !!batch.stock[g.key];

  const setStock = (next: StockLength[]): void => edit((b) => ({ ...b, stock: { ...b.stock, [g.key]: next } }));
  const editRow = (row: StockLength, part: Partial<StockLength>): void =>
    setStock(stock.map((s) => (s === row ? { ...s, ...part } : s)));
  const setBar = (i: number, part: Partial<Bar>): void =>
    edit((b) => ({
      ...b,
      nests: { ...b.nests, [g.key]: { ...b.nests[g.key], bars: b.nests[g.key].bars.map((x, n) => (n === i ? { ...x, ...part } : x)) } },
    }));

  return (
    <div className="nest">
      <div className="profiles">
        <button className="primary" disabled={!!working || !stale.length} onClick={() => run(stale)}>
          {working ? `Nesting ${working.done} of ${working.of}` : stale.length ? `Nest ${stale.length} profile${stale.length > 1 ? 's' : ''}` : 'All profiles nested'}
        </button>
        {working && <progress max={working.of} value={working.done} />}
        <ul>
          {groups.map((x) => {
            const n = currentNest(x, batch, settings);
            const note = !n ? 'Not nested' : n.unnested.length ? 'Too long' : '';
            return (
              <li key={x.key}>
                <button className={x.key === g.key ? 'on' : ''} aria-current={x.key === g.key} onClick={() => setPicked(x.key)}>
                  <span className="mono">{x.title}</span>
                  <small className={note === 'Too long' ? 'warn' : ''}>{note || barCount(n!.bars)}</small>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="scroll detail">
        <div className="lead">
          <h2 className="mono">{g.title}</h2>
          <span>{g.grade}</span>
          <div className="spacer" />
          <button disabled={!!working} onClick={() => run([g])}>{nest ? 'Nest again' : 'Nest this profile'}</button>
        </div>
        <dl className="figures">
          <div><dt>Pieces</dt><dd>{num(g.qty)}</dd></div>
          <div><dt>Feet needed</dt><dd>{num(g.measure, 1)}</dd></div>
          <div><dt>Bars</dt><dd>{nest ? num(count) : '–'}</dd></div>
          <div><dt>Feet of stock</dt><dd>{nest ? num(total / 192, 1) : '–'}</dd></div>
          <div><dt>Used</dt><dd>{total ? `${num((cut / total) * 100, 1)}%` : '–'}</dd></div>
        </dl>
        {!!missing && (
          <p className="warning" role="alert">
            {num(missing)} piece{missing > 1 ? 's do' : ' does'} not fit the stock below. Add a longer length or more bars. They print as “not nested”.
          </p>
        )}

        <details className="stock" open={!nest || !!missing || custom}>
          <summary>Stock lengths: {stock.map((s) => displayFeet(s.len) + (s.qty === null ? '' : ` (${s.qty})`)).join(', ') || 'none'}</summary>
          <table>
            <thead><tr><th>Length</th><th>How many</th><th>Location</th><th>Heat or note</th><th /></tr></thead>
            <tbody>
              {stock.map((s) => (
                <tr key={s.id}>
                  <td><EditText label="Length" value={displayFeet(s.len)} check={(t) => (parseLength(t) ?? 0) > 0} onSave={(t) => editRow(s, { len: parseLength(t)! })} /></td>
                  <td>
                    <EditText
                      label="How many" value={s.qty === null ? '' : String(s.qty)} placeholder="Any number"
                      check={(t) => /^\d*$/.test(t.trim())} onSave={(t) => editRow(s, { qty: t.trim() ? Number(t) : null })}
                    />
                  </td>
                  <td><EditText label="Location" value={s.loc} onSave={(loc) => editRow(s, { loc })} /></td>
                  <td><EditText label="Heat or note" value={s.heat} onSave={(heat) => editRow(s, { heat })} /></td>
                  <td><button className="quiet" onClick={() => setStock(stock.filter((x) => x !== s))}>Remove</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="row">
            <AddLength onAdd={(len) => setStock([...stock, { id: id(), len, qty: null, loc: '', heat: '' }])} />
            {custom && (
              <button
                onClick={() =>
                  edit((b) => {
                    const { [g.key]: _, ...rest } = b.stock;
                    return { ...b, stock: rest };
                  })
                }
              >
                Use default lengths
              </button>
            )}
            <span className="aside">Enter how many for steel you already have. It is used first and left off the order.</span>
          </div>
        </details>

        {nest ? (
          <ol className="bars">
            {bars.map((b, i) => (
              <li key={i}>
                <div className="bar-head">
                  <b>{b.count} × {displayFeet(b.len)}</b>
                  {b.yard && <span>In stock</span>}
                  <span>{b.drop ? `Drop ${displayFeet(b.drop)}` : 'No drop'}</span>
                  <div className="spacer" />
                  <EditText className="note" label="Location" placeholder="Location" value={b.loc} onSave={(loc) => setBar(i, { loc })} />
                  <EditText className="note" label="Heat or note" placeholder="Heat or note" value={b.heat} onSave={(heat) => setBar(i, { heat })} />
                </div>
                <BarPicture bar={b} lines={lines} scale={b.len / longest} />
              </li>
            ))}
          </ol>
        ) : (
          <p className="none">{batch.nests[g.key] ? 'The material or stock changed since this was nested.' : 'This profile has not been nested.'}</p>
        )}
      </div>
    </div>
  );
}

const barCount = (bars: Bar[]): string => {
  const n = bars.reduce((a, b) => a + b.count, 0);
  return `${num(n)} bar${n === 1 ? '' : 's'}`;
};

/** One bar drawn to scale: pieces end to end, the drop hatched. */
function BarPicture({ bar, lines, scale }: { bar: Bar; lines: Map<string, Line>; scale: number }) {
  const pieces = bar.cuts.flatMap((c) => Array.from({ length: c.qty }, () => lines.get(c.key)!));
  return (
    <div className="bar" style={{ width: `${scale * 100}%` }}>
      {pieces.map((l, i) => (
        <span key={i} style={{ flexGrow: l.len }} title={`${l.mark}  ${formatFeet(l.len)}  ${l.remark} ${l.poRef}`}>
          <b>{l.mark}</b>
          <small>{displayFeet(l.len)}</small>
        </span>
      ))}
      {!!bar.drop && <i style={{ flexGrow: bar.drop }} title={`Drop ${displayFeet(bar.drop)}`} />}
    </div>
  );
}

function AddLength({ onAdd }: { onAdd: (len: number) => void }) {
  const [text, setText] = useState('');
  const len = parseLength(text);
  const add = (): void => {
    if (len) onAdd(len), setText('');
  };
  return (
    <>
      <input
        aria-label="New length" placeholder={'New length, such as 51 or 42\' 6"'} value={text} aria-invalid={!!text && !len}
        onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()}
      />
      <button disabled={!len} onClick={add}>Add length</button>
    </>
  );
}
