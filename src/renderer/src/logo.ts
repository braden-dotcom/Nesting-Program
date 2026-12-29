import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker';

/** Large enough to print sharply at the size the lists use, small enough to keep in the settings file. */
const BOX = { w: 1200, h: 480 };
const MAX_BYTES = 40 * 1024 * 1024;

/** Turns an image, or the first page of a PDF, into a PNG with the empty border cut off. */
export async function readLogo(file: File): Promise<string> {
  if (file.size > MAX_BYTES) throw new Error('That file is too large for a logo. Choose one under 40 MB.');
  const pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  const drawn = await (pdf ? drawPdf(file) : drawImage(file)).catch(() => {
    throw new Error(`${file.name} could not be read as ${pdf ? 'a PDF' : 'an image'}.`);
  });
  const area = inked(drawn);
  if (!area) throw new Error(`${file.name} looks blank.`);
  const scale = Math.min(1, BOX.w / area.w, BOX.h / area.h);
  const out = canvas(area.w * scale, area.h * scale);
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(drawn, area.x, area.y, area.w, area.h, 0, 0, out.width, out.height);
  return out.toDataURL('image/png');
}

function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

async function drawImage(file: File): Promise<HTMLCanvasElement> {
  const img = new Image();
  const svg = /\.svg$/i.test(file.name);
  img.src = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(svg ? new Blob([file], { type: 'image/svg+xml' }) : file);
  });
  await img.decode();
  // Drawings scale without losing detail, so they are drawn large. Photos are only ever made smaller.
  const fit = 2400 / Math.max(img.naturalWidth, img.naturalHeight);
  const scale = svg ? fit : Math.min(1, fit);
  const c = canvas(img.naturalWidth * scale, img.naturalHeight * scale);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

async function drawPdf(file: File): Promise<HTMLCanvasElement> {
  const pdfjs = await import('pdfjs-dist');
  const port = new PdfWorker();
  pdfjs.GlobalWorkerOptions.workerPort = port;
  const task = pdfjs.getDocument({ data: await file.arrayBuffer() });
  try {
    const page = await (await task.promise).getPage(1);
    const size = page.getViewport({ scale: 1 });
    // Drawn at high resolution because a logo is often a small part of a full page.
    const viewport = page.getViewport({ scale: 4000 / Math.max(size.width, size.height) });
    const c = canvas(viewport.width, viewport.height);
    await page.render({ canvas: c, viewport }).promise;
    return c;
  } finally {
    await task.destroy();
    port.terminate();
  }
}

/** The part of the picture that is not transparent or white. */
function inked(c: HTMLCanvasElement): { x: number; y: number; w: number; h: number } | null {
  const { data } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
  let [x0, y0, x1, y1] = [c.width, c.height, -1, -1];
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      const i = (y * c.width + x) * 4;
      if (data[i + 3] < 16 || (data[i] > 246 && data[i + 1] > 246 && data[i + 2] > 246)) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      y1 = y;
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
