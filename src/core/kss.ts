import type { Drawing, KssFile } from './types';
import { mmToSixteenths, parseInches } from './length';

/**
 * Reads a KISS (.kss) file.
 *
 *   KISS,1.0,<program>
 *   H,job number,job name,customer,date,time,units
 *   *
 *   D,drawing,rev,main mark,piece mark,qty,shape,size,grade,length mm,finish,description
 *   L,Cuts|Holes|Weld|Camber,...      labour on the D record above it
 *   S,sequence,qty                    which sequence the drawing ships in
 */
export function parseKss(text: string): KssFile {
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  if (!/^KISS\s*,/i.test(lines[0] ?? '')) {
    throw new Error('This is not a KSS file. The first line should start with "KISS".');
  }
  const out: KssFile = {
    jobNumber: '',
    jobName: '',
    source: (lines[0].split(',')[2] ?? '').trim(),
    exportedOn: '',
    drawings: [],
    warnings: [],
  };
  const byMark = new Map<string, Drawing>();
  let current: Drawing | null = null;

  lines.forEach((raw, i) => {
    const f = raw.split(',').map((s) => s.trim());
    const at = `Line ${i + 1}`;
    switch (f[0].toUpperCase()) {
      case 'H':
        out.jobNumber = f[1] ?? '';
        out.jobName = f[2] ?? '';
        out.exportedOn = f[4] ?? '';
        break;
      case 'D': {
        const [, drawing, rev, , mark, qtyText, type, size, grade, lenText, finish] = f;
        const qty = Number(qtyText);
        const mm = lenText ? Number(lenText) : 0;
        if (!drawing || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(mm)) {
          // Later S and L records belong to this unreadable record, not the drawing before it.
          current = null;
          out.warnings.push(`${at}: skipped a material record that could not be read.`);
          break;
        }
        let d = byMark.get(drawing);
        if (!d) {
          d = { mark: drawing, rev: rev ?? '', qty: 0, sequences: {}, camber: '', welded: false, parts: [] };
          byMark.set(drawing, d);
          out.drawings.push(d);
        }
        current = d;
        d.parts.push({
          drawing,
          mark: mark ?? '',
          qty,
          type: type ?? '',
          size: size ?? '',
          grade: grade ?? '',
          len: mmToSixteenths(mm),
          finish: finish ?? '',
          desc: f.slice(11).join(',').trim(),
        });
        break;
      }
      case 'L':
        if (!current) break;
        if (/^weld/i.test(f[1] ?? '')) current.welded = true;
        else if (/^camber/i.test(f[1] ?? '') && !current.camber) current.camber = camberCode(f[3] ?? '');
        break;
      case 'S': {
        const n = Number(f[2]);
        if (current && Number.isFinite(n)) {
          current.sequences[f[1]] = (current.sequences[f[1]] ?? 0) + n;
        }
        break;
      }
    }
  });

  for (const d of out.drawings) {
    // The main member carries the drawing's own mark, and its quantity is the number of assemblies.
    const main = d.parts.find((p) => p.mark === d.mark);
    const shipped = Object.values(d.sequences).reduce((a, b) => a + b, 0);
    d.qty = main?.qty || shipped || 1;
    if (main && shipped && main.qty !== shipped) {
      out.warnings.push(`Drawing ${d.mark}: quantity is ${main.qty} but its sequences add up to ${shipped}.`);
    }
  }
  if (!out.drawings.length) throw new Error('This KSS file has no material in it.');
  return out;
}

/** 3/4" -> C3/4, 1" -> C1, 1 1/4" -> C1.25 */
export function camberCode(text: string): string {
  const n = parseInches(text);
  if (!n) return '';
  const inches = n / 16;
  return inches < 1 ? `C${text.replace(/"/g, '').trim()}` : `C${Number(inches.toFixed(4))}`;
}
