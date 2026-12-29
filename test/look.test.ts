import { expect, test } from 'vitest';
import { contrast, inkOn, lookVars } from '../src/core/colors';
import { renderPdf } from '../src/core/pdf';
import type { Report } from '../src/core/report';

const none = { theme: 'system', accent: null, side: null, bars: null } as const;
const COLORS = ['#000000', '#ffffff', '#ffff00', '#0000ff', '#f4a81d', '#808080', '#c9410f', '#777777'];

test('unpicked colours keep the built-in look', () => {
  expect(lookVars(none)).toEqual({});
});

test('any picked colour stays readable', () => {
  const pair = (s: string): string[] => s.match(/#[0-9a-f]{6}/g)!;
  for (const c of COLORS) {
    const v = lookVars({ ...none, accent: c, side: c, bars: c });
    const [light, dark] = pair(v['--accent']);
    expect(contrast(light, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(contrast(dark, '#1b1f23')).toBeGreaterThanOrEqual(4.5);
    pair(v['--on-accent']).forEach((ink, i) => expect(contrast(ink, [light, dark][i])).toBeGreaterThanOrEqual(4.3));
    expect(contrast(v['--side-ink'], v['--side'])).toBeGreaterThanOrEqual(4.3);
    expect(contrast(v['--on-steel'], v['--steel'])).toBeGreaterThanOrEqual(4.3);
    expect(contrast(v['--on-steel'], v['--steel-2'])).toBeGreaterThanOrEqual(4.3);
    expect(['#ffffff', '#111111']).toContain(inkOn(c));
  }
});

test('a list prints with or without a logo', async () => {
  const report: Report = {
    columns: 92, fontSize: 10, pitch: 6, top: 27.6, title: 'T', pages: [{ texts: [{ row: 0, col: 0, text: 'HELLO' }], rules: [] }],
  };
  const fonts = { regular: 'Courier', bold: 'Courier-Bold' };
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const make = async (logo?: string): Promise<string> => (await renderPdf(report, fonts, { title: '', author: '', logo })).toString('latin1');
  expect(await make()).not.toContain('/Subtype /Image');
  expect(await make(png)).toContain('/Subtype /Image');
});
