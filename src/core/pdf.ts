import PDFDocument from 'pdfkit';
import type { Report } from './report';

export interface Fonts {
  regular: string | Buffer;
  bold: string | Buffer;
}

const LEFT = 21.6;
/** The logo sits in the blank corner above JOB NUMBER, so no text moves to make room for it. */
const LOGO = { top: 17, box: [150, 36] as [number, number] };

/** Draws a report on letter pages. Every character is placed on the grid so columns line up in any font. */
export function renderPdf(report: Report, fonts: Fonts, info: { title: string; author: string; logo?: string }): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'LETTER', margin: 0, autoFirstPage: false,
      info: { Title: info.title, Author: info.author },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.registerFont('regular', fonts.regular);
    doc.registerFont('bold', fonts.bold);

    const y = (row: number): number => report.top + 12 * row;
    // The short list sits its text a little below the rule line, as the original did.
    const drop = report.columns < 100 ? 1.92 : 0;
    // @types/pdfkit leaves out openImage, which embeds the picture once for all pages.
    const logo = info.logo ? (doc as unknown as { openImage(src: string): string }).openImage(info.logo) : null;
    for (const page of report.pages) {
      doc.addPage();
      if (logo) doc.image(logo, LEFT, LOGO.top, { fit: LOGO.box, valign: 'center' });
      for (const t of page.texts) {
        doc.font(t.bold ? 'bold' : 'regular').fontSize(report.fontSize);
        const advance = doc.widthOfString('0');
        doc.text(t.text, LEFT + t.col * report.pitch, y(t.row) + drop, {
          lineBreak: false, baseline: 'alphabetic', characterSpacing: report.pitch - advance,
        });
      }
      doc.lineWidth(0.84);
      for (const r of page.rules) {
        const right = LEFT + r.to * report.pitch + (r.to === report.columns ? 0.4 : 0);
        doc.moveTo(LEFT + r.from * report.pitch, y(r.row)).lineTo(right, y(r.row)).stroke();
      }
    }
    doc.end();
  });
}
