import type { Look } from './types';

/** The surfaces that links and headings sit on, light then dark. Keep in step with --sheet in app.css. */
const SHEET = ['#ffffff', '#1b1f23'];

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const hex = (c: number[]): string => `#${c.map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')}`;

export const isColor = (s: string): boolean => /^#[0-9a-f]{6}$/i.test(s);

export function mix(a: string, b: string, part: number): string {
  const [x, y] = [rgb(a), rgb(b)];
  return hex(x.map((n, i) => n + (y[i] - n) * part));
}

function luminance(color: string): number {
  const [r, g, b] = rgb(color).map((n) => (n / 255 <= 0.04045 ? n / 255 / 12.92 : ((n / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Black or white, whichever reads better on the colour. */
export const inkOn = (color: string): string => (contrast(color, '#ffffff') >= contrast(color, '#111111') ? '#ffffff' : '#111111');

/** Moves a colour toward black or white only as far as it takes to read as text on `ground`. */
export function readable(color: string, ground: string): string {
  const toward = inkOn(ground) === '#ffffff' ? '#ffffff' : '#000000';
  for (let part = 0; part < 1; part += 0.05) {
    const c = mix(color, toward, part);
    if (contrast(c, ground) >= 4.5) return c;
  }
  return toward;
}

/** CSS variables for the colours the user picked. Anything not picked keeps the value in app.css. */
export function lookVars(look: Look): Record<string, string> {
  const vars: Record<string, string> = {};
  if (look.accent) {
    const [light, dark] = SHEET.map((s) => readable(look.accent!, s));
    vars['--accent'] = `light-dark(${light}, ${dark})`;
    vars['--on-accent'] = `light-dark(${inkOn(light)}, ${inkOn(dark)})`;
    vars['--accent-soft'] = `light-dark(${mix(light, SHEET[0], 0.88)}, ${mix(dark, SHEET[1], 0.8)})`;
  }
  if (look.side) {
    vars['--side'] = look.side;
    vars['--side-ink'] = inkOn(look.side);
  }
  if (look.bars) {
    const ink = inkOn(look.bars);
    vars['--steel'] = look.bars;
    // The second shade steps away from the text colour, so the text stays readable on both.
    vars['--steel-2'] = mix(look.bars, ink === '#ffffff' ? '#000000' : '#ffffff', 0.18);
    vars['--on-steel'] = ink;
  }
  return vars;
}
