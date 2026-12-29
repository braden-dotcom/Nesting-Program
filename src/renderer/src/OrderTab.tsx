import { useMemo } from 'react';
import { displayFeet } from '../../core/length';
import { orderRows } from '../../core/report';
import type { Batch, Group, Settings } from '../../core/types';
import { Empty, num } from './ui';

export function OrderTab(props: { groups: Group[]; batch: Batch; settings: Settings; onExport: () => void; exporting: boolean }) {
  const { groups, batch, settings } = props;
  const rows = useMemo(() => orderRows(groups, batch, settings), [groups, batch, settings]);
  const open = rows.filter((r) => !r.nested).length;
  const missing = rows.reduce((a, r) => a + (r.nested ? r.unnested : 0), 0);
  const nested = rows.filter((r) => r.nested);
  if (!nested.length) {
    return <Empty title="Nothing to order yet"><p>Nest this batch first. The bars it needs are listed here.</p></Empty>;
  }
  const buy = nested.reduce((a, r) => a + r.bars.reduce((x, b) => x + (b.yard ? 0 : b.count), 0), 0);
  return (
    <>
      <div className="tools">
        <strong>{num(buy)} bars to buy, {num(nested.reduce((a, r) => a + r.feet, 0))} ft, {num(nested.reduce((a, r) => a + r.weight, 0))} lbs</strong>
        <div className="spacer" />
        <button disabled={props.exporting || !!open} title={open ? 'Nest every profile first' : undefined} onClick={props.onExport}>Save as spreadsheet</button>
      </div>
      {(!!open || !!missing) && (
        <p className="warning" role="alert">
          {!!open && `${open} profile${open > 1 ? 's are' : ' is'} not nested and not in these totals. `}
          {!!missing && `${num(missing)} piece${missing > 1 ? 's are' : ' is'} too long for the stock and not in these totals.`}
        </p>
      )}
      <div className="scroll">
        <table>
          <thead><tr><th>Profile</th><th>Spec</th><th>Buy</th><th>From stock</th><th className="n">Feet</th><th className="n">Weight</th><th className="n">Drop</th></tr></thead>
          <tbody>
            {nested.map((r) => {
              const text = (yard: boolean): string =>
                r.bars.filter((b) => b.yard === yard).map((b) => `${b.count} at ${displayFeet(b.len)}`).join(', ');
              return (
                <tr key={r.group.key}>
                  <td className="mono">{r.group.title}</td>
                  <td>{r.group.grade}</td>
                  <td>{text(false)}{!!r.unnested && <em> {r.unnested} pcs too long</em>}</td>
                  <td>{text(true)}</td>
                  <td className="n">{num(r.feet, 1)}</td>
                  <td className="n">{num(r.weight)} lbs</td>
                  <td className="n">{num(r.waste * 100, 1)}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
