import type { Batch, Group, Job, Line, Settings } from './types';
import { currentNest } from './nest';
import { formatFeet, formatInches } from './length';

/**
 * The reports are laid out on a fixed character grid, the same one the old program printed on:
 * 61 rows to a letter page, 92 columns for the short list and 125 for the cut list.
 */
export interface Text {
  row: number;
  /** May be fractional for centred titles. */
  col: number;
  text: string;
  bold?: boolean;
}
export interface Rule {
  /** Row the rule sits on; fractions fall between rows. */
  row: number;
  /** Columns covered. */
  from: number;
  to: number;
}
export interface Page {
  texts: Text[];
  rules: Rule[];
}
export interface Report {
  columns: number;
  fontSize: number;
  /** Points between characters. */
  pitch: number;
  /** Baseline of row 0 in points from the top. */
  top: number;
  title: string;
  pages: Page[];
}

export interface Heading {
  company: string;
  jobNumber: string;
  jobName: string;
  customer: string;
  location: string;
  batch: number;
  remark: string;
  printed: Date;
  drawings: string[];
}

export function headingFor(job: Job, batch: Batch, settings: Settings, printed: Date): Heading {
  return {
    company: settings.company,
    jobNumber: job.number,
    jobName: job.name,
    customer: job.customer,
    location: job.location,
    batch: batch.number,
    remark: batch.remark,
    printed,
    drawings: Object.keys(batch.drawings).filter((m) => batch.drawings[m] > 0).sort(),
  };
}

const LAST = 59;
const FOOT_ROW = 60;
const FIRST = 8;

const num = (n: number, decimals = 0): string =>
  n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

/** Writes `text` over `line` starting at `col`. */
function put(line: string, col: number, text: string): string {
  return line.padEnd(col).slice(0, col) + text + line.slice(col + text.length);
}

/** A row of the list from [column, text] pairs. Long text is cut where the next column starts. */
function row(...cells: [number, string][]): string {
  return cells.reduce((line, [col, text], i) => {
    const room = i + 1 < cells.length ? Math.max(0, cells[i + 1][0] - col - 1) : Infinity;
    return put(line, col, text.slice(0, room));
  }, '');
}

/** Lengths line up on the dash, with room for three digits of feet. */
const feet = (len: number, width = 3): string => {
  const t = formatFeet(len);
  return ' '.repeat(Math.max(0, width - t.indexOf('-'))) + t;
};

const stamp = (d: Date): string => {
  const two = (n: number): string => String(n).padStart(2, '0');
  const time = `${d.getHours() % 12 || 12}:${two(d.getMinutes())}${d.getHours() < 12 ? 'am' : 'pm'}`;
  return `${two(d.getMonth() + 1)}-${two(d.getDate())}-${d.getFullYear()} ${time.padStart(7)}`;
};

function wrap(words: string[], lead: string, width: number): string[] {
  const lines: string[] = [];
  let line = lead;
  words.forEach((w, i) => {
    const piece = i < words.length - 1 ? `${w},` : w;
    if (line.length + piece.length >= width && line) {
      lines.push(line.trimEnd());
      line = '';
    }
    line += `${piece} `;
  });
  lines.push(line.trimEnd());
  return lines;
}

class Sheet {
  pages: Page[] = [];
  row = FIRST;
  constructor(
    private spaced: string,
    private columns: number,
    private h: Heading,
    /** Drawn at the top of every page after the job heading. */
    private onPage: (s: Sheet) => void = () => {},
  ) {
    this.start();
  }
  get page(): Page {
    return this.pages[this.pages.length - 1];
  }
  text(row: number, col: number, text: string, bold = false): void {
    if (text.trim()) this.page.texts.push(bold ? { row, col, text, bold } : { row, col, text });
  }
  rule(row: number, from = 0, to = this.columns): void {
    this.page.rules.push({ row, from, to });
  }
  private start(): void {
    const { h, columns } = this;
    this.pages.push({ texts: [], rules: [] });
    this.text(0, (columns - this.spaced.length) / 2, this.spaced);
    this.text(1, (columns - h.company.length) / 2, h.company);
    const right = `Printed: ${stamp(h.printed)}    Page:  ${this.pages.length}`;
    const mid = 44;
    this.text(3, 0, row([0, `JOB NUMBER: ${h.jobNumber}`], [mid, `CUSTOMER: ${h.customer}`]));
    this.text(4, 0, row([0, `JOB NAME: ${h.jobName}`], [mid, `LOCATION: ${h.location}`]));
    this.text(5, 0, row([0, `CUTTING LIST BATCH NUMBER: ${h.batch}`], [columns - right.length, right]));
    this.text(6, 0, `Remark: ${h.remark}`);
    this.rule(7);
    this.row = FIRST;
  }
  next(): void {
    this.text(FOOT_ROW, 0, 'Continued Next Page');
    this.rule(FOOT_ROW, 19);
    this.start();
    this.onPage(this);
  }
  finish(): Page[] {
    this.rule(FOOT_ROW);
    return this.pages;
  }
  /** The list of drawings on the first page. */
  intro(): void {
    this.text(this.row++, 0, 'Includes: All Materials');
    const lead = 'Drawing(s) included in this cutting list: ';
    for (const line of wrap(this.h.drawings, lead, this.columns)) {
      if (this.row > LAST - 1) {
        this.text(FOOT_ROW, 0, 'Continued Next Page');
        this.rule(FOOT_ROW, 19);
        this.start();
      }
      this.text(this.row++, 0, line);
    }
  }
}

const unit = (g: Group): string => (g.category === 'plate' ? 'Sq Ft' : 'Lin Ft');

/** "SUB-TOTAL:     2 Pcs,      5,256 lbs,      62.57 Lin Ft" */
function subtotal(g: Group, decimals: number): string {
  const base = `SUB-TOTAL:${num(g.qty).padStart(6)} Pcs,${num(Math.round(g.weight)).padStart(11)} lbs,`;
  return g.category === 'other' ? base : `${base}${num(g.measure, decimals).padStart(11)} ${unit(g)}`;
}

/** SHOP CUTTING LIST: every piece by profile, with the total length of each. This is the supplier's short list. */
export function shortList(groups: Group[], h: Heading): Report {
  const WIDTH = 92;
  const heads = (s: Sheet): void => {
    s.text(
      s.row, 0,
      '====MARK====  QTY  =======DESCRIPTION======== ===LENGTH===  ==SPEC== REMARK====== PO REF====',
    );
    s.rule(s.row + 1);
    s.row += 2;
  };
  const s = new Sheet('S H O P   C U T T I N G   L I S T', WIDTH, h, heads);
  s.intro();
  s.rule(s.row++);
  heads(s);

  groups.forEach((g, i) => {
    // A block needs room for at least four rows, and plate and hardware start on their own page.
    if (i && (s.row > 56 || g.category !== groups[i - 1].category)) s.next();
    for (const l of g.lines) {
      if (s.row > LAST) s.next();
      s.text(s.row++, 0, listRow(l));
    }
    s.row++;
    if (s.row > LAST) s.next();
    s.text(s.row, g.category === 'other' ? 38 : 37, subtotal(g, 2));
    if (s.row + 2 < LAST) s.rule(s.row + 2);
    s.row += 3;
  });
  return { columns: WIDTH, fontSize: 10.061, pitch: 5.995, top: 27.6, title: 'Short List', pages: s.finish() };
}

function listRow(l: Line): string {
  return row(
    [0, l.mark],
    [17 - Math.max(3, String(l.qty).length), String(l.qty).padStart(3)],
    [19, l.description],
    [46, l.len ? feet(l.len) : ''],
    [60, l.grade],
    [69, l.remark],
    [82, l.poRef],
  );
}

const BAR_HEAD = [
  '=============CUT FROM=============== =====EACH PC=====  =================CUT YIELD=============================  ====DROP====',
  ' QTY ===LENGTH=== LOC HeatNum        CUTS ===LENGTH===  ====MARK====  QTY  ===LENGTH=== REMARK====== PO REF====  ===LENGTH===',
];
const PLATE_HEAD = [
  '===============CUT FROM=================  ======================CUT YIELD==================================',
  '                                          ====MARK====  QTY  ====WIDTH x LENGTH==== REMARK====== PO REF====',
];

/** NESTED SHOP CUTTING LIST: which bar each piece is cut from, for the shop floor. */
export function cutList(groups: Group[], batch: Batch, settings: Settings, h: Heading): Report {
  const WIDTH = 125;
  /** Last row that can hold a piece; the row after it stays blank. */
  const LAST_ITEM = 58;
  const s = new Sheet('N E S T E D   S H O P   C U T T I N G   L I S T', WIDTH, h);
  s.intro();
  s.rule(s.row++);

  const title = (g: Group, note: string): void => {
    s.text(s.row, 0, `${g.title}, ${g.grade.padEnd(8)}${note}`, true);
    const heads = g.category === 'plate' ? PLATE_HEAD : BAR_HEAD;
    s.text(s.row + 1, 0, heads[0]);
    s.text(s.row + 2, 0, heads[1]);
    s.rule(s.row + 3);
    s.row += 4;
  };
  /** Starts a block title, on a new page when there is no room for one piece under it. */
  const open = (g: Group, note: string, ruled: boolean): void => {
    if (s.row > 53) s.next();
    else if (ruled) s.rule(s.row - 1);
    title(g, note);
  };
  const turn = (g: Group, note: string): void => {
    s.next();
    title(g, note);
  };

  groups.forEach((g, i) => {
    if (i && g.category !== groups[i - 1].category) s.next();
    const lines = new Map(g.lines.map((l) => [l.key, l]));
    const saved = g.category === 'linear' ? currentNest(g, batch, settings) : null;
    const loose = saved ? saved.unnested : g.lines.map((l) => ({ key: l.key, qty: l.qty }));
    const looseNote = ' (not nested)';
    let ruled = i > 0;

    if (saved?.bars.length) {
      open(g, '', ruled);
      saved.bars.forEach((bar) => {
        if (s.row > LAST_ITEM) turn(g, '');
        bar.cuts.forEach((cut, n) => {
          if (s.row > LAST_ITEM) turn(g, ' (continued)');
          s.text(s.row++, 0, barRow(bar, cut.qty, lines.get(cut.key)!, n === 0));
        });
        s.row++;
      });
      ruled = true;
      if (loose.length) s.row += 1;
    }
    if (loose.length) {
      open(g, looseNote, ruled);
      for (const { key, qty } of loose) {
        if (s.row > LAST_ITEM) turn(g, looseNote);
        const l = lines.get(key)!;
        s.text(s.row, 0, g.category === 'plate' ? plateRow(l, qty) : looseRow(l, qty));
        // A line for the shop to write in what it was cut from.
        s.rule(s.row + 1, 0, g.category === 'plate' ? 40.03 : 36.02);
        s.row += 2;
      }
    }

    s.row += 1;
    if (s.row > LAST) s.next();
    const shift = g.category === 'other' ? 1 : 0;
    const label = `${g.title}, ${g.grade.padEnd(8)}`;
    s.text(s.row, Math.max(0, 68 + shift - label.length), label);
    s.text(s.row, 70 + shift, subtotal(g, 1));
    if (s.row < LAST_ITEM) {
      s.rule(s.row + 0.5);
      s.rule(s.row + 1);
      s.rule(s.row + 1.25);
    }
    s.row += 3;
  });
  return { columns: WIDTH, fontSize: 7.426, pitch: 4.4366, top: 27.6, title: 'Cut List', pages: s.finish() };
}

function barRow(bar: { len: number; count: number; drop: number; loc: string; heat: string }, qty: number, l: Line, first: boolean): string {
  const total = String(qty * bar.count);
  return row(
    [0, first ? String(bar.count).padStart(4) : ''],
    [5, first ? feet(bar.len) : ''],
    [18, first ? bar.loc : ''],
    [22, first ? bar.heat : ''],
    [41 - Math.max(3, String(qty).length), String(qty).padStart(3)],
    [42, feet(l.len)],
    [56, l.mark],
    [73 - Math.max(3, total.length), total.padStart(3)],
    [75, feet(l.len)],
    [88, l.remark],
    [101, l.poRef],
    [113, first && bar.drop ? feet(bar.drop) : ''],
  );
}

function looseRow(l: Line, qty: number): string {
  const n = String(qty);
  return row(
    [56, l.mark],
    [73 - Math.max(3, n.length), n.padStart(3)],
    [75, l.len ? feet(l.len) : ''],
    [88, l.remark],
    [101, l.poRef],
  );
}

function plateRow(l: Line, qty: number): string {
  const n = String(qty);
  return row(
    [42, l.mark],
    [59 - Math.max(3, n.length), n.padStart(3)],
    [61, `${formatInches(l.width)}" x ${formatInches(l.len)}"`],
    [86, l.remark],
    [99, l.poRef],
  );
}

export interface OrderRow {
  group: Group;
  /** Bars to buy, longest first. */
  bars: { len: number; count: number; yard: boolean }[];
  feet: number;
  weight: number;
  waste: number;
  unnested: number;
  nested: boolean;
}

/** Bars to buy for each profile, from the current nest. */
export function orderRows(groups: Group[], batch: Batch, settings: Settings): OrderRow[] {
  return groups.filter((g) => g.category === 'linear').map((g) => {
    const saved = currentNest(g, batch, settings);
    const bars = new Map<string, { len: number; count: number; yard: boolean }>();
    let total = 0;
    let drop = 0;
    for (const b of saved?.bars ?? []) {
      const yard = b.yard;
      const id = `${b.len}|${yard}`;
      const e = bars.get(id) ?? { len: b.len, count: 0, yard };
      e.count += b.count;
      bars.set(id, e);
      if (!yard) total += b.len * b.count;
      drop += b.drop * b.count;
    }
    const all = [...bars.values()].reduce((a, b) => a + b.len * b.count, 0);
    return {
      group: g,
      bars: [...bars.values()].sort((a, b) => Number(a.yard) - Number(b.yard) || b.len - a.len),
      feet: total / 192,
      weight: g.measure ? (total / 192) * (g.weight / g.measure) : 0,
      waste: all ? drop / all : 0,
      unnested: saved ? saved.unnested.reduce((a, b) => a + b.qty, 0) : g.qty,
      nested: !!saved,
    };
  });
}

/** The bars to buy, as a spreadsheet file. */
export function orderCsv(rows: OrderRow[]): string {
  const cell = (v: string | number): string => {
    const t = String(v);
    return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const out = [['Profile', 'Spec', 'Qty', 'Length', 'Total feet', 'Weight (lbs)', 'Source']];
  for (const r of rows) {
    for (const b of r.bars) {
      const ft = (b.len * b.count) / 192;
      const each = r.group.measure ? r.group.weight / r.group.measure : 0;
      out.push([
        r.group.title, r.group.grade, String(b.count), formatFeet(b.len).replace(/\s+/g, ' '),
        String(Number(ft.toFixed(2))), String(Math.round(ft * each)), b.yard ? 'In stock' : 'Buy',
      ]);
    }
  }
  return out.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
