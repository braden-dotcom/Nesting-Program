import type { Bar, Batch, Cut, Group, GroupNest, Settings, StockLength } from './types';
import { FOOT } from './length';
import { stockFamily } from './shapes';

export interface NestOptions {
  kerf: number;
  trim: number;
  /** Time allowed for improving the first answer. */
  budgetMs: number;
  seed?: number;
}

interface Item {
  key: string;
  len: number;
}

/** One bar while solving: item numbers, plus which stock it came from. */
interface Open {
  stock: number;
  items: number[];
  used: number;
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Cutting-stock solver.
 *
 * Bars are filled one at a time: the longest piece left goes in first, then an exact subset-sum picks the pieces that
 * leave the least over, trying every stock length. The result is improved by repeatedly emptying a few bars and
 * filling them again, keeping any answer that buys no more steel.
 */
export function nest(
  pieces: { key: string; len: number; qty: number }[],
  stock: StockLength[],
  opts: NestOptions,
): { bars: Bar[]; unnested: Cut[] } {
  const { kerf, trim } = opts;
  // A cut is needed after every piece except one that ends flush with the bar, so allow one kerf over.
  const stocks = stock
    .filter((s) => s.len - trim > 0 && s.qty !== 0)
    .map((s) => ({ ...s, cap: s.len - trim + kerf }))
    .sort((a, b) => a.len - b.len);
  const longest = Math.max(0, ...stocks.map((s) => s.cap));

  const items: Item[] = [];
  const unfit = new Map<string, number>();
  for (const p of pieces) {
    if (p.qty <= 0) continue;
    if (p.len <= 0 || p.len + kerf > longest) unfit.set(p.key, (unfit.get(p.key) ?? 0) + p.qty);
    else for (let i = 0; i < p.qty; i++) items.push({ key: p.key, len: p.len });
  }
  items.sort((a, b) => b.len - a.len || (a.key < b.key ? -1 : 1));
  const need = items.map((it) => it.len + kerf);

  const from = new Int32Array(longest + 1);
  /** Fill a bar of every possible size at once; returns the best fill for each stock, always using items[first]. */
  function fill(pool: number[], first: number, allowed: number[]): { stock: number; items: number[]; used: number }[] {
    const cap = Math.max(...allowed.map((s) => stocks[s].cap)) - need[first];
    const n = Math.max(0, cap) + 1;
    from.fill(-1, 0, n);
    from[0] = -2;
    let top = 0;
    for (const i of pool) {
      if (i === first) continue;
      const w = need[i];
      if (w > cap) continue;
      const start = Math.min(top, cap - w);
      for (let c = start; c >= 0; c--) {
        if (from[c] !== -1 && from[c + w] === -1) from[c + w] = i;
      }
      top = Math.min(cap, top + w);
    }
    return allowed
      .filter((s) => stocks[s].cap >= need[first])
      .map((s) => {
        let c = stocks[s].cap - need[first];
        while (from[c] === -1) c--;
        const picked = [first];
        const used = c + need[first];
        while (c > 0) {
          const i = from[c];
          picked.push(i);
          c -= need[i];
        }
        return { stock: s, items: picked, used };
      });
  }

  const rand = random(opts.seed ?? 1);

  /** Greedy fill of the given items. Returns null when the limited stock runs out. */
  function solve(input: number[], left: (number | null)[], jitter: number): { bars: Open[]; over: number[] } {
    let pool = input.slice().sort((a, b) => a - b);
    const bars: Open[] = [];
    const over: number[] = [];
    while (pool.length) {
      const first = pool[0];
      const allowed = stocks.map((_, i) => i).filter((i) => left[i] !== 0 && stocks[i].cap >= need[first]);
      if (!allowed.length) {
        over.push(first);
        pool = pool.slice(1);
        continue;
      }
      let best: Open | null = null;
      let bestScore = Infinity;
      for (const f of fill(pool, first, allowed)) {
        const s = stocks[f.stock];
        const waste = Math.max(0, s.cap - f.used);
        // Steel already in the yard is used before anything new is bought.
        let score = waste / s.len - (s.qty === null ? 0 : 10) + (f.items.length === pool.length ? 0 : s.len * 1e-7 * -1);
        if (jitter) score += rand() * jitter;
        if (score < bestScore) {
          bestScore = score;
          best = f;
        }
      }
      if (left[best!.stock] !== null) left[best!.stock]!--;
      bars.push(best!);
      const gone = new Set(best!.items);
      pool = pool.filter((i) => !gone.has(i));
    }
    return { bars, over };
  }

  // Steel bought, then a small push toward one long drop instead of several short ones.
  const cost = (b: Open): number => {
    const s = stocks[b.stock];
    const drop = Math.max(0, s.cap - b.used);
    return (s.qty === null ? s.len : s.len * 0.01) - (drop / FOOT) ** 2 * 1e-3 + 0.5;
  };
  const total = (bars: Open[]): number => bars.reduce((a, b) => a + cost(b), 0);
  const full = (): (number | null)[] => stocks.map((s) => s.qty);

  const all = items.map((_, i) => i);
  let { bars, over } = stocks.length ? solve(all, full(), 0) : { bars: [] as Open[], over: all };
  let score = total(bars) + over.length * 1e7;

  // No answer can buy less than the steel needed, rounded up to what the stock lengths can add up to.
  const step = stocks.reduce((a, b) => gcd(a, b.len), 0) || 1;
  const lowest = Math.max(stocks[0]?.len ?? 0, Math.ceil(items.reduce((a, b) => a + b.len, 0) / step) * step);
  const until = Date.now() + opts.budgetMs;
  let rounds = 0;
  while (bars.length && Date.now() < until && rounds < 20000) {
    rounds++;
    const bought = bars.reduce((a, b) => a + stocks[b.stock].len, 0);
    if (!over.length && bought <= lowest && stocks.every((x) => x.qty === null)) break;
    if (rounds <= 12) {
      const t = solve(all, full(), 0.02 * rounds);
      const s = total(t.bars) + t.over.length * 1e7;
      if (s < score) ({ bars, over } = t), (score = s);
      continue;
    }
    // Empty a few bars, favouring the wasteful ones, and fill them again.
    const take = Math.min(bars.length, 2 + Math.floor(rand() * 4));
    const picked = new Set<number>();
    while (picked.size < take) {
      const a = Math.floor(rand() * bars.length);
      const b = Math.floor(rand() * bars.length);
      const wa = stocks[bars[a].stock].cap - bars[a].used;
      const wb = stocks[bars[b].stock].cap - bars[b].used;
      const pick = wa > wb ? a : b;
      if (picked.has(pick)) picked.add(a);
      else picked.add(pick);
    }
    const keep = bars.filter((_, i) => !picked.has(i));
    const left = full();
    for (const b of keep) if (left[b.stock] !== null) left[b.stock]!--;
    const loose = bars.filter((_, i) => picked.has(i)).flatMap((b) => b.items).concat(over);
    const t = solve(loose, left, rand() < 0.3 ? 0 : 0.15 * rand());
    const next = keep.concat(t.bars);
    const s = total(next) + t.over.length * 1e7;
    if (s <= score) (bars = next), (over = t.over), (score = s);
  }

  // Merge bars that are cut the same way.
  const merged = new Map<string, Bar>();
  for (const b of bars) {
    const s = stocks[b.stock];
    const count = new Map<string, number>();
    for (const i of b.items.slice().sort((x, y) => x - y)) count.set(items[i].key, (count.get(items[i].key) ?? 0) + 1);
    const cuts = [...count].map(([key, qty]) => ({ key, qty }));
    const id = `${b.stock}#${cuts.map((c) => `${c.qty}*${c.key}`).join('+')}`;
    const same = merged.get(id);
    if (same) same.count++;
    else {
      const drop = Math.max(0, s.cap - kerf - b.used);
      merged.set(id, { len: s.len, count: 1, cuts, drop, loc: s.loc, heat: s.heat, yard: s.qty !== null });
    }
  }
  const lenOf = new Map(items.map((it) => [it.key, it.len]));
  const out = [...merged.values()].sort(
    (a, b) => b.len - a.len || lenOf.get(b.cuts[0].key)! - lenOf.get(a.cuts[0].key)! || b.count - a.count,
  );
  for (const i of over) unfit.set(items[i].key, (unfit.get(items[i].key) ?? 0) + 1);
  return { bars: out, unnested: [...unfit].map(([key, qty]) => ({ key, qty })) };
}

/** The stock lengths in force for a group: the batch's own, or the defaults for that kind of profile. */
export function stockFor(group: Group, batch: Batch, settings: Settings): StockLength[] {
  return (
    batch.stock[group.key] ??
    (settings.stockFeet[stockFamily(group.family)] ?? []).map((ft) => ({
      id: `default-${ft}`, len: Math.round(ft * FOOT), qty: null, loc: '', heat: '',
    }))
  );
}

export function signature(group: Group, stock: StockLength[], settings: Settings): string {
  return JSON.stringify([
    settings.kerf,
    settings.trim,
    group.lines.filter((l) => !l.excluded).map((l) => [l.key, l.qty]).sort(),
    stock.map((s) => [s.len, s.qty, s.loc, s.heat]),
  ]);
}

export function nestGroup(group: Group, stock: StockLength[], settings: Settings, budgetMs: number): GroupNest {
  const pieces = group.lines.filter((l) => !l.excluded).map((l) => ({ key: l.key, len: l.len, qty: l.qty }));
  return {
    signature: signature(group, stock, settings),
    ...nest(pieces, stock, { kerf: settings.kerf, trim: settings.trim, budgetMs }),
  };
}

/** The saved nest, if it still matches the material and the stock. */
export function currentNest(group: Group, batch: Batch, settings: Settings): GroupNest | null {
  const saved = batch.nests[group.key];
  return saved && saved.signature === signature(group, stockFor(group, batch, settings), settings) ? saved : null;
}
