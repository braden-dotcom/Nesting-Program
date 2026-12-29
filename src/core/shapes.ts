import { formatInches, parseInches } from './length';
import type { Category } from './types';

/** Steel weighs 3.4028 lb per foot per square inch of section. */
const LB = 3.4028;

export interface Shape {
  category: Category;
  family: string;
  /** Text in the DESCRIPTION column. */
  description: string;
  /** Block title on the cut list. Plates leave the width off. */
  title: string;
  /** Pounds per foot, or per square foot for plate. 0 when unknown or not a weighed item. */
  weight: number;
  /** Plate width in sixteenths. */
  width: number;
  /** Numbers used to sort big to small. */
  sort: number[];
  /** Whether the length column is printed. */
  showLength: boolean;
}

/** Order the shape families appear in on the reports. */
export const FAMILIES = ['W', 'M', 'S', 'HP', 'WT', 'MT', 'ST', 'TS', 'PIPE', 'C', 'MC', 'L', 'ROD', 'BAR'];

export const FAMILY_NAMES: Record<string, string> = {
  W: 'Beams (W, S, M, HP)',
  WT: 'Tees (WT, MT, ST)',
  TS: 'Tube (HSS)',
  PIPE: 'Pipe',
  C: 'Channel (C, MC)',
  L: 'Angle (L)',
  ROD: 'Rod',
  BAR: 'Flat bar',
};

/** Families that share a set of default stock lengths. */
export function stockFamily(family: string): string {
  if (['M', 'S', 'HP'].includes(family)) return 'W';
  if (['MT', 'ST'].includes(family)) return 'WT';
  if (family === 'MC') return 'C';
  return family;
}

// Published weights that differ from section area x density.
const ANGLES: Record<string, number> = {
  '4x4x3/8': 9.8, '6x6x3/8': 14.9, '4x4x1/2': 12.8, '6x6x1/2': 19.6, '4x4x5/16': 8.2, '3x3x3/8': 7.2,
  '6x4x3/8': 12.3, '6x4x7/16': 14.3, '6x4x5/16': 10.3, '3x3x1/2': 9.4, '4x3x5/16': 7.2, '3x3x5/16': 6.1, '3x2x1/4': 4.1,
  '8x8x1/2': 26.4, '5x5x3/8': 12.3, '3 1/2x3 1/2x1/4': 5.8, '3 1/2x3 1/2x3/8': 8.5, '3x3x3/16': 3.71,
  '2x2x3/16': 2.44, '2x2x1/4': 3.19, '2x2x1/8': 1.65, '2 1/2x2 1/2x1/4': 4.1, '2 1/2x2 1/2x3/16': 3.07,
};

const PIPE_STD: Record<string, number> = {
  '1/2': 0.85, '3/4': 1.13, '1': 1.68, '1 1/4': 2.27, '1 1/2': 2.72, '2': 3.65, '2 1/2': 5.79, '3': 7.58,
  '3 1/2': 9.11, '4': 10.79, '5': 14.62, '6': 18.97, '8': 28.55, '10': 40.48, '12': 49.56,
};
const PIPE_XS: Record<string, number> = {
  '1/2': 1.09, '3/4': 1.47, '1': 2.17, '1 1/4': 3.0, '1 1/2': 3.63, '2': 5.02, '2 1/2': 7.66, '3': 10.25,
  '3 1/2': 12.5, '4': 14.98, '5': 20.78, '6': 28.57, '8': 43.39, '10': 54.74, '12': 65.42,
};

/** Splits "12X12X1/2" into pieces, writing "4-1/2" as "4 1/2". */
function dims(size: string): string[] {
  return size.split(/\s*[xX]\s*/).map((s) => s.trim().replace(/(\d)-(\d+\/\d+)/g, '$1 $2').replace(/"/g, ''));
}

const inches = (s: string): number => (parseInches(s) ?? 0) / 16;
const round2 = (n: number): number => Math.round(n * 100) / 100;
const join = (parts: string[]): string => parts.join(' x ');

/** Weight per foot named by the last number of the size, as in W 27 x 84. */
function namedWeight(d: string[]): number {
  return Number(d[1]) || 0;
}

function tubeWeight(d: string[]): number {
  const n = d.map(inches);
  if (n.length === 2) return round2(10.69 * n[1] * (n[0] - n[1]));
  if (n.length !== 3) return 0;
  const [b, h, t] = n;
  // Outside corner radius 2t, inside radius t.
  return round2((2 * t * (b + h) - 4 * t * t - (4 - Math.PI) * 3 * t * t) * LB);
}

function angleWeight(d: string[]): number {
  const [a, b, t] = d.map(inches);
  if (!t) return 0;
  const listed = ANGLES[d.join('x')] ?? ANGLES[[d[1], d[0], d[2]].join('x')];
  return listed ?? Math.round(t * (a + b - t) * LB * 10) / 10;
}

/** Pounds per square foot; 3/16 is listed as 7.66 in the steel tables. */
export function plateWeight(thickness: string): number {
  return thickness === '3/16' ? 7.66 : inches(thickness) * 40.8;
}

/** Turns a KSS shape and size into how it prints, weighs and sorts. */
export function describe(type: string, size: string, len: number, asBar = false): Shape {
  const t = type.trim().toUpperCase();
  const d = dims(size);
  const nums = d.map(inches);
  const linear = (family: string, label: string, weight: number, sort = nums): Shape => ({
    category: 'linear', family, description: label, title: label, weight, width: 0, sort, showLength: true,
  });

  switch (t) {
    case 'W': case 'M': case 'S': case 'HP': case 'WT': case 'MT': case 'ST': case 'C': case 'MC':
      return linear(t, `${t} ${join(d)}`, namedWeight(d));
    case 'HSS': case 'TS': case 'TUBE':
      return linear('TS', `TS ${join(d)}`, tubeWeight(d));
    case 'L':
      return linear('L', `L ${join(d)}`, angleWeight(d));
    case 'PIPE': case 'PI': case 'P': {
      const m = /^(.*?)\s*(STD|XS|XXS|SCH\s*\d+)?$/i.exec(d[0])!;
      const dia = m[1].trim();
      const wall = (m[2] ?? '').toUpperCase();
      const name = wall === 'STD' ? 'Std Pipe' : wall === 'XS' ? 'X-Stg Pipe' : wall ? `${wall} Pipe` : 'Pipe';
      const label = `${dia}" Dia ${[name, ...d.slice(1)].join(' x ')}`;
      const weight =
        wall === 'STD' ? PIPE_STD[dia] ?? 0
        : wall === 'XS' ? PIPE_XS[dia] ?? 0
        : nums.length === 2 ? tubeWeight(d) : 0;
      return linear('PIPE', label, weight, [inches(dia), ...nums.slice(1)]);
    }
    case 'RB': case 'RD':
      return linear('ROD', `${d[0]} Dia Rod`, 2.67 * nums[0] ** 2);
    case 'FB': case 'BAR': case 'PL': case 'FL': {
      if (d.length < 2) break;
      // The file does not promise thickness first, so take the smaller number as thickness.
      const [thick, wide] = nums[0] <= nums[1] ? [d[0], d[1]] : [d[1], d[0]];
      const [tn, wn] = [inches(thick), inches(wide)];
      if (asBar || t === 'FB' || t === 'BAR') {
        return linear('BAR', `BAR ${thick} x ${wide}`, (plateWeight(thick) * wn) / 12, [tn, wn]);
      }
      return {
        category: 'plate', family: 'PL', description: `PL ${thick} x ${wide}`, title: `PL ${thick}`,
        weight: plateWeight(thick), width: Math.round(wn * 16), sort: [tn], showLength: true,
      };
    }
  }

  const other = (label: string, showLength: boolean, sort = nums): Shape => ({
    category: 'other', family: t || 'MISC', description: label, title: label, weight: 0, width: 0, sort, showLength,
  });
  switch (t) {
    case 'HS': case 'MB': {
      // The length in the size can be cut short or repeated ("3/4X10X10"), so use the real length.
      const dia = d[0];
      return other(`${dia} x ${formatInches(len)} ${t === 'HS' ? 'HS' : 'Mach'} Bolt`, false, [inches(dia.split(' ').pop()!), len]);
    }
    case 'AB':
      return other(`${d[0]} Anc Bolt`, false);
    default:
      return other(t && !['DBA', 'ALL THREAD', 'ROD', 'GRTG', 'NU', 'WA'].includes(t) ? `${t} ${size}` : size.includes('_') || t === 'GRTG' || !t ? size : d.join(' x '), true);
  }
}
