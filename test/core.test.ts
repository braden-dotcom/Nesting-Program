import fs from 'node:fs';
import { describe as suite, expect, test } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/core/defaults';
import { camberCode, parseKss } from '../src/core/kss';
import { formatFeet, formatInches, parseLength } from '../src/core/length';
import { buildGroups, printable } from '../src/core/material';
import { nest, nestGroup, stockFor, currentNest } from '../src/core/nest';
import { cutList, headingFor, orderCsv, orderRows, shortList, type Page, type Report } from '../src/core/report';
import { describe } from '../src/core/shapes';
import type { Batch, Job, Settings, StockLength } from '../src/core/types';

const S: Settings = DEFAULT_SETTINGS;
const kss = parseKss(fs.readFileSync(new URL('./fixtures/sample.kss', import.meta.url), 'latin1'));
const batchOf = (drawings: Record<string, number>): Batch => ({
  id: 'b', number: 4, remark: 'Core', createdAt: '', drawings, overrides: {}, asBar: {}, stock: {}, nests: {}, nestedAt: null,
});
const all = Object.fromEntries(kss.drawings.map((d) => [d.mark, d.qty]));
const jobOf = (b: Batch): Job => ({
  id: 'j', schema: 1, number: '1001', name: 'Sample', customer: '', location: '', createdAt: '', updatedAt: '',
  imports: [], drawings: kss.drawings, batches: [b],
});
const ft = (feet: number, qty: number | null = null): StockLength => ({ id: `${feet}-${qty}`, len: feet * 192, qty, loc: '', heat: '' });
/** One page as plain text rows, the way it looks on paper. */
const rows = (p: Page): string[] => {
  const out: string[] = [];
  for (const t of p.texts) {
    const col = Math.floor(t.col);
    out[t.row] = (out[t.row] ?? '').padEnd(col).slice(0, col) + t.text + (out[t.row] ?? '').slice(col + t.text.length);
  }
  return Array.from(out, (x) => (x ?? '').trimEnd());
};
const text = (r: Report): string => r.pages.flatMap(rows).join('\n');

suite('lengths', () => {
  test('print the way the lists show them', () => {
    expect(formatFeet(33 * 192 + 39)).toBe('33- 2 7/16');
    expect(formatFeet(60 * 192)).toBe('60- 0');
    expect(formatFeet(2 * 192 + 10 * 16 + 11)).toBe('2-10 11/16');
    expect(formatInches(234)).toBe('14 5/8');
  });
  test('read what a person types', () => {
    expect(parseLength('40')).toBe(7680);
    expect(parseLength("42' 6\"")).toBe(42.5 * 192);
    expect(parseLength('40-6 1/2')).toBe(7680 + 104);
    expect(parseLength('126"')).toBe(2016);
    expect(parseLength("51'")).toBe(51 * 192);
    expect(parseLength('abc')).toBeNull();
    expect(parseLength('')).toBeNull();
  });
});

suite('KSS import', () => {
  test('reads drawings, quantities, sequences, camber and welds', () => {
    expect(kss.jobNumber).toBe('1001');
    expect(kss.warnings).toEqual([]);
    const [b1, b2, c1] = kss.drawings;
    expect(b1).toMatchObject({ mark: 'B1', qty: 2, sequences: { 1: 1, 2: 1 }, camber: 'C1.25', welded: false });
    expect(b1.parts[0].len).toBe(36 * 192 + 10 * 16 + 10);
    expect(b2.welded).toBe(true);
    expect(c1).toMatchObject({ qty: 3, sequences: { 1: 2, 2: 1 } });
  });
  test('rejects other files and reports bad records', () => {
    expect(() => parseKss('hello')).toThrow(/not a KSS/);
    const k = parseKss('KISS,1.0,X\nD,A1,0,A1,A1,1,W,8X10,A992,1000,,BEAM\nS,1,1\nD,A2,0,A2,A2,x,W,8X10,A992,1000,,BEAM\nS,1,1');
    expect(k.warnings).toHaveLength(1);
    expect(k.drawings[0].qty).toBe(1);
  });
  test('camber codes', () => {
    expect([`3/4"`, `1"`, `1 1/4"`].map(camberCode)).toEqual(['C3/4', 'C1', 'C1.25']);
  });
});

suite('shapes', () => {
  test.each([
    ['W', '27X84', 'W 27 x 84', 84],
    ['HSS', '4-1/2X4-1/2X1/4', 'TS 4 1/2 x 4 1/2 x 1/4', 13.91],
    ['HSS', '12X12X1/2', 'TS 12 x 12 x 1/2', 76.07],
    ['HSS', '5X5X1/4', 'TS 5 x 5 x 1/4', 15.62],
    ['PIPE', '6STD', '6" Dia Std Pipe', 18.97],
    ['L', '4X4X1/4', 'L 4 x 4 x 1/4', 6.6],
    ['L', '8X4X5/8', 'L 8 x 4 x 5/8', 24.2],
    ['C', '12X20.7', 'C 12 x 20.7', 20.7],
    ['RB', '3/4', '3/4 Dia Rod', 1.5],
  ])('%s %s', (type, size, label, weight) => {
    const s = describe(type, size, 0);
    expect(s.description).toBe(label);
    expect(s.weight).toBeCloseTo(weight, 1);
  });
  test('bolts take their length from the length field', () => {
    expect(describe('MB', '3/4X10X10', 160).description).toBe('3/4 x 10 Mach Bolt');
    expect(describe('MB', "3/4X1'-2-1/2", 232).description).toBe('3/4 x 14 1/2 Mach Bolt');
    expect(describe('HS', '7/8X2-1/4', 36).description).toBe('7/8 x 2 1/4 HS Bolt');
  });
});

suite('batches', () => {
  test('group, map specs and fill in PO REF', () => {
    const g = buildGroups(kss.drawings, batchOf(all), S);
    expect(g.map((x) => x.key)).toEqual(['W 18 x 35|A992', 'TS 5 x 5 x 1/4|A572/50', 'PL 3/4|A36', 'PL 3/8|A36', '7/8 x 2 1/4 HS Bolt|A325']);
    expect(g[0].lines.map((l) => [l.mark, l.qty, l.poRef])).toEqual([['B1', 2, 'C1.25 D'], ['B2', 1, 'GALV']]);
  });
  test('part of a drawing takes its share of the pieces', () => {
    const g = buildGroups(kss.drawings, batchOf({ B1: 1 }), S);
    expect(g.map((x) => x.qty)).toEqual([1, 10]);
  });
  test('left-off lines leave the totals; plate can become bar; studs are optional', () => {
    const b = batchOf(all);
    const key = buildGroups(kss.drawings, b, S)[0].lines[0].key;
    b.overrides[key] = { exclude: true };
    b.asBar['PL 3/8|64|A36'] = true;
    const g = printable(buildGroups(kss.drawings, b, { ...S, includeShopStuds: true }));
    expect(g[0].qty).toBe(1);
    expect(g.some((x) => x.title === 'BAR 3/8 x 4' && x.category === 'linear')).toBe(true);
    expect(g.some((x) => x.title === '3/4 x 5 Mach Bolt')).toBe(true);
  });
});

suite('nesting', () => {
  const run = (pieces: [string, number, number][], stock: StockLength[], kerf = 0, trim = 0) =>
    nest(pieces.map(([key, len, qty]) => ({ key, len, qty })), stock, { kerf, trim, budgetMs: 80 });

  test('cuts every piece exactly once and never overfills a bar', () => {
    const pieces: [string, number, number][] = Array.from({ length: 30 }, (_, i) => [`p${i}`, 200 + ((i * 977) % 5200), 1 + (i % 7)]);
    for (const [kerf, trim] of [[0, 0], [2, 8]]) {
      const { bars, unnested } = run(pieces, [ft(20), ft(40), ft(60)], kerf, trim);
      expect(unnested).toEqual([]);
      const cut: Record<string, number> = {};
      const len = Object.fromEntries(pieces.map((p) => [p[0], p[1]]));
      for (const b of bars) {
        const n = b.cuts.reduce((a, c) => a + c.qty, 0);
        const steel = b.cuts.reduce((a, c) => a + c.qty * len[c.key], 0);
        expect(steel + kerf * (n - 1) + trim).toBeLessThanOrEqual(b.len);
        expect(b.drop).toBe(Math.max(0, b.len - trim - steel - kerf * n));
        for (const c of b.cuts) cut[c.key] = (cut[c.key] ?? 0) + c.qty * b.count;
      }
      expect(cut).toEqual(Object.fromEntries(pieces.map((p) => [p[0], p[2]])));
    }
  });
  test('finds a perfect fit', () => {
    const { bars } = run([['a', 20 * 192, 24]], [ft(20), ft(30), ft(40)]);
    expect(bars.reduce((a, b) => a + b.len * b.count, 0)).toBe(24 * 20 * 192);
    const mixed = run([['a', 25 * 192, 2], ['b', 15 * 192, 2], ['c', 10 * 192, 4]], [ft(40)]);
    expect(mixed.bars.reduce((a, b) => a + b.count, 0)).toBe(3);
  });
  test('uses yard steel first and never more than there is', () => {
    const { bars } = run([['a', 5 * 192, 6]], [ft(40), ft(12, 1)]);
    expect(bars.filter((b) => b.yard)).toMatchObject([{ len: 12 * 192, count: 1 }]);
    const short = run([['a', 5 * 192, 6]], [ft(12, 1)]);
    expect(short.unnested).toEqual([{ key: 'a', qty: 4 }]);
  });
  test('reports pieces longer than the stock', () => {
    expect(run([['a', 50 * 192, 2]], [ft(40)]).unnested).toEqual([{ key: 'a', qty: 2 }]);
    expect(run([['a', 192, 2]], []).unnested).toEqual([{ key: 'a', qty: 2 }]);
  });
  test('a nest goes out of date when the material or stock changes', () => {
    const b = batchOf(all);
    const g = buildGroups(kss.drawings, b, S)[0];
    b.nests[g.key] = nestGroup(g, stockFor(g, b, S), S, 20);
    expect(currentNest(g, b, S)).not.toBeNull();
    expect(currentNest(g, b, { ...S, kerf: 2 })).toBeNull();
    expect(currentNest(g, { ...b, stock: { [g.key]: [ft(60)] } }, S)).toBeNull();
  });
});

suite('reports', () => {
  const b = batchOf(all);
  const groups = printable(buildGroups(kss.drawings, b, S));
  for (const g of groups) if (g.category === 'linear') b.nests[g.key] = nestGroup(g, stockFor(g, b, S), S, 20);
  const h = headingFor(jobOf(b), b, S, new Date(2026, 11, 15, 11, 4));

  test('short list columns match the original', () => {
    const t = text(shortList(groups, h));
    expect(t).toContain('CUTTING LIST BATCH NUMBER: 4                         Printed: 12-15-2026 11:04am    Page:  1');
    expect(t).toContain('B1              2  W 18 x 35                   36-10 5/8    A992     BEAM         C1.25 D');
    expect(t).toContain('                                     SUB-TOTAL:     3 Pcs,      3,297 lbs,      94.19 Lin Ft');
    expect(t).toContain('p2              3  PL 3/4 x 13                  1- 6        A36      PLATE');
    expect(t).toContain('               20  7/8 x 2 1/4 HS Bolt                      A325     Field');
  });
  test('cut list columns match the original', () => {
    const t = text(cutList(groups, b, S, h));
    const bar = t.split('\n').find((l) => l.includes('B2') && l.includes('BEAM'))!;
    expect(bar.indexOf('B2')).toBe(56);
    expect(bar.slice(75, 87)).toBe(' 20- 5      ');
    expect(t).toContain('PL 3/8, A36      (not nested)');
    expect(t).toContain('                                          p1              4  4" x 12 1/2"             PLATE');
    expect(t).toContain('W 18 x 35, A992      SUB-TOTAL:     3 Pcs,      3,297 lbs,       94.2 Lin Ft');
  });
  test('long lists keep every line and stay inside the page', () => {
    const base = groups[0];
    const lines = Array.from({ length: 400 }, (_, i) => ({ ...base.lines[0], key: `k${i}`, mark: `M${i}`, qty: 1 }));
    const big = [{ ...base, lines }, { ...groups[2], lines: lines.map((l) => ({ ...l, width: 64 })) }, groups[4]];
    const heading = { ...h, drawings: Array.from({ length: 1500 }, (_, i) => `D${1000 + i}`) };
    for (const r of [shortList(big, heading), cutList(big, batchOf({}), S, heading)]) {
      const t = text(r);
      for (let i = 0; i < 400; i++) expect(t.split(new RegExp(`\\bM${i}\\b`)).length).toBe(3);
      expect(t).toContain('D2499');
      for (const p of r.pages) {
        const used = new Set<string>();
        for (const x of p.texts) {
          expect(x.row).toBeLessThanOrEqual(60);
          expect(x.col + x.text.length).toBeLessThanOrEqual(r.columns);
          expect(used.has(`${x.row}:${x.col}`)).toBe(false);
          used.add(`${x.row}:${x.col}`);
        }
      }
    }
  });
  test('stock order lists the bars to buy', () => {
    const csv = orderCsv(orderRows(groups, b, S));
    expect(csv.split('\r\n')[0]).toBe('Profile,Spec,Qty,Length,Total feet,Weight (lbs),Source');
    expect(csv).toContain('W 18 x 35,A992');
    expect(csv).toContain('Buy');
  });
});
