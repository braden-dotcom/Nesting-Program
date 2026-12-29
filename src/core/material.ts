import type { Batch, Category, Drawing, Group, Line, Part, Settings } from './types';
import { FAMILIES, describe, type Shape } from './shapes';

const CATEGORY_ORDER: Category[] = ['linear', 'plate', 'other'];

export function isShopStud(p: Part): boolean {
  return !p.mark && /^STUD/i.test(p.grade);
}

/** Identifies one plate size, so that it can be switched to flat bar. */
export function plateKey(title: string, width: number, grade: string): string {
  return `${title}|${width}|${grade}`;
}

function autoPoRef(d: Drawing, p: Part, shape: Shape, settings: Settings): string {
  const isMain = p.mark !== '' && p.mark === d.mark;
  const out: string[] = [];
  if (isMain && d.camber) out.push(d.camber);
  if (isMain && settings.markD && shape.category === 'linear' && !d.welded) {
    if (d.parts.filter((x) => x.mark).length === 1) out.push('D');
  }
  if (isMain && /^GALV/i.test(p.finish)) out.push('GALV');
  return out.join(' ');
}

const descending = (a: string, b: string): number => (a < b ? 1 : a > b ? -1 : 0);

function compareSizes(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (b[i] ?? 0) - (a[i] ?? 0);
    if (diff) return diff;
  }
  return 0;
}

/** Bolts come before the other loose items of the same grade. */
const looseRank = (family: string): number => (family === 'HS' || family === 'MB' ? 0 : 1);

/** Everything a batch needs, grouped and sorted the way the lists print it. */
export function buildGroups(drawings: Drawing[], batch: Batch, settings: Settings): Group[] {
  const grades = new Map(settings.gradeMap.map((g) => [g.from.trim().toUpperCase(), g.to]));
  const groups = new Map<string, Group & { sort: number[]; byKey: Map<string, Line> }>();

  for (const d of drawings) {
    const wanted = Math.min(batch.drawings[d.mark] ?? 0, d.qty);
    if (wanted <= 0) continue;
    for (const p of d.parts) {
      if (!settings.includeShopStuds && isShopStud(p)) continue;
      const qty = Math.ceil((p.qty * wanted) / d.qty - 1e-9);
      const grade = grades.get(p.grade.toUpperCase()) ?? p.grade;
      let shape = describe(p.type, p.size, p.len);
      if (shape.category === 'plate' && batch.asBar[plateKey(shape.title, shape.width, grade)]) {
        shape = describe(p.type, p.size, p.len, true);
      }
      const gKey = `${shape.title}|${grade}`;
      let g = groups.get(gKey);
      if (!g) {
        g = {
          key: gKey, category: shape.category, family: shape.family, title: shape.title, grade,
          lines: [], qty: 0, weight: 0, measure: 0, sort: shape.sort, byKey: new Map(),
        };
        groups.set(gKey, g);
      }
      const len = shape.showLength ? p.len : 0;
      const auto = autoPoRef(d, p, shape, settings);
      // Built from the file's own values so that notes survive a change of settings.
      const key = [p.mark, p.type, p.size, len, p.grade, p.desc, p.mark && p.mark === d.mark ? 'main' : ''].join('|');
      const measureEach =
        shape.category === 'linear' ? len / 192 : shape.category === 'plate' ? (len * shape.width) / 36864 : 0;
      let line = g.byKey.get(key);
      if (!line) {
        const o = batch.overrides[key];
        line = {
          key, mark: p.mark, qty: 0, description: shape.description, len, width: shape.width, grade,
          remark: p.desc, autoPoRef: auto, poRef: o?.poRef ?? auto, excluded: !!o?.exclude, weight: 0, measure: 0,
        };
        g.byKey.set(key, line);
        g.lines.push(line);
      }
      line.qty += qty;
      line.measure += qty * measureEach;
      line.weight += qty * measureEach * shape.weight;
    }
  }

  const list = [...groups.values()];
  for (const g of list) {
    g.lines.sort((a, b) => b.width - a.width || b.len - a.len || descending(a.mark, b.mark));
    for (const l of g.lines) {
      if (l.excluded) continue;
      g.qty += l.qty;
      g.weight += l.weight;
      g.measure += l.measure;
    }
  }
  list.sort((a, b) => {
    const cat = CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category);
    if (cat) return cat;
    if (a.category === 'linear') {
      return (
        FAMILIES.indexOf(a.family) - FAMILIES.indexOf(b.family) ||
        compareSizes(a.sort, b.sort) ||
        descending(a.grade, b.grade)
      );
    }
    return (
      descending(a.grade, b.grade) ||
      looseRank(a.family) - looseRank(b.family) ||
      descending(a.family, b.family) ||
      compareSizes(a.sort, b.sort) ||
      descending(a.title, b.title)
    );
  });
  return list.map(({ sort: _s, byKey: _b, ...g }) => g);
}

/** The groups as they go to paper: left-off lines removed, empty blocks dropped. */
export function printable(groups: Group[]): Group[] {
  return groups
    .map((g) => ({ ...g, lines: g.lines.filter((l) => !l.excluded) }))
    .filter((g) => g.lines.length);
}

/** Drawing mark -> how many are already in other batches. */
export function usedElsewhere(batches: Batch[], except: string): Record<string, number> {
  const used: Record<string, number> = {};
  for (const b of batches) {
    if (b.id === except) continue;
    for (const [mark, n] of Object.entries(b.drawings)) used[mark] = (used[mark] ?? 0) + n;
  }
  return used;
}
