import fs from 'node:fs/promises';
import path from 'node:path';
import { buildGroups, printable } from '../core/material';
import { renderPdf, type Fonts } from '../core/pdf';
import { cutList, headingFor, orderCsv, orderRows, shortList } from '../core/report';
import type { ExportKind } from '../core/api';
import type { Job, Settings } from '../core/types';

/** Courier New from Windows, which the old lists were printed in, or the PDF's built-in Courier. */
export async function listFonts(): Promise<Fonts> {
  const dir = path.join(process.env.WINDIR ?? 'C:\\Windows', 'Fonts');
  try {
    const [regular, bold] = await Promise.all([
      fs.readFile(path.join(dir, 'cour.ttf')),
      fs.readFile(path.join(dir, 'courbd.ttf')),
    ]);
    return { regular, bold };
  } catch {
    return { regular: 'Courier', bold: 'Courier-Bold' };
  }
}

export function exportName(job: Job, batchId: string, kind: ExportKind): string {
  const batch = job.batches.find((b) => b.id === batchId)!;
  const what = { 'short-list': 'Short List', 'cut-list': 'Cut List', order: 'Stock Order' }[kind];
  const name = [job.number, job.name, `Batch ${batch.number}`, batch.remark, what].filter(Boolean).join(' - ');
  return `${name.replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim()}.${kind === 'order' ? 'csv' : 'pdf'}`;
}

export async function makeExport(job: Job, batchId: string, kind: ExportKind, settings: Settings): Promise<Buffer> {
  const batch = job.batches.find((b) => b.id === batchId);
  if (!batch) throw new Error('That batch no longer exists.');
  const groups = printable(buildGroups(job.drawings, batch, settings));
  if (!groups.length) throw new Error('This batch has no material to print.');
  // The byte-order mark lets Excel read the pipe sizes correctly.
  if (kind === 'order') return Buffer.from('\uFEFF' + orderCsv(orderRows(groups, batch, settings)), 'utf8');
  const heading = headingFor(job, batch, settings, new Date());
  const report = kind === 'short-list' ? shortList(groups, heading) : cutList(groups, batch, settings, heading);
  return renderPdf(report, await listFonts(), {
    title: `${job.number} ${job.name} ${report.title}`.trim(),
    author: settings.company,
    logo: settings.logo ?? undefined,
  });
}
