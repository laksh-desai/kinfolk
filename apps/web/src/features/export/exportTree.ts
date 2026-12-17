import { toCalendarDay } from '@kinfolk/shared/dates/partialDate';
import type { Paper } from '@kinfolk/shared/export/paginate';
import { buildPdf } from '@kinfolk/shared/export/pdf';
import { treeSvg } from '@kinfolk/shared/export/treeSvg';
import { writeGedcom } from '@kinfolk/shared/gedcom/gedcom';
import { writeCsv } from '@kinfolk/shared/import/csv';
import type { LayoutResult } from '@kinfolk/shared/layout/layoutTypes';
import type { TreeGraph } from '@kinfolk/shared/schemas/graph';
import type { ExportFormat } from './exportFormats';

/** A filename someone can find again: "sharma-family-2026-09-15.png". */
export function exportFilename(treeName: string, extension: string, now = new Date()): string {
  const slug = treeName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'family-tree';
  return `${slug}-${now.toISOString().slice(0, 10)}.${extension}`;
}

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoked on the next tick: Safari needs the URL to outlive the click.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const CANNOT_DRAW = 'The picture couldn’t be drawn in this browser.';

/** The SVG as a decoded image the browser can paint any part of, at any size. */
async function loadSvg(svg: string): Promise<{ image: HTMLImageElement; width: number; height: number; release: () => void }> {
  const size = /width="(\d+)" height="(\d+)"/.exec(svg);
  const width = Number(size?.[1] ?? 1200);
  const height = Number(size?.[2] ?? 800);
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error(CANNOT_DRAW));
      element.src = url;
    });
    return { image, width, height, release: () => URL.revokeObjectURL(url) };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

/** Paints one region of the image onto a white canvas at `pixelsPerUnit` pixels per picture unit. */
function paint(image: HTMLImageElement, region: { sx: number; sy: number; sw: number; sh: number }, pixelsPerUnit: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(region.sw * pixelsPerUnit));
  canvas.height = Math.max(1, Math.round(region.sh * pixelsPerUnit));
  const context = canvas.getContext('2d');
  if (!context) throw new Error(CANNOT_DRAW);
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, region.sx, region.sy, region.sw, region.sh, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

const jpegOf = (canvas: HTMLCanvasElement) => dataUrlToBytes(canvas.toDataURL('image/jpeg', 0.94));

const brandArtwork = new Map<string, Promise<string | null>>();

function brandImage(path: string): Promise<string | null> {
  const cached = brandArtwork.get(path);
  if (cached) return cached;
  const pending = fetch(path)
    .then(async (response) => {
      if (!response.ok) return null;
      const blob = await response.blob();
      return await new Promise<string | null>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
    })
    .catch(() => null);
  brandArtwork.set(path, pending);
  return pending;
}

const PHOTO_PIXELS = 176;

async function photoDataUri(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, { credentials: 'include' });
    if (!response.ok) return null;
    const bitmap = await createImageBitmap(await response.blob());
    const canvas = document.createElement('canvas');
    canvas.width = PHOTO_PIXELS;
    canvas.height = PHOTO_PIXELS;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, PHOTO_PIXELS, PHOTO_PIXELS);
    const side = Math.min(bitmap.width, bitmap.height);
    context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, PHOTO_PIXELS, PHOTO_PIXELS);
    bitmap.close();
    return canvas.toDataURL('image/jpeg', 0.9);
  } catch {
    return null;
  }
}

async function loadPhotos(people: ReadonlyArray<{ id: string; photoUrl: string | null }>) {
  const photos = new Map<string, string>();
  const waiting = people.filter((person): person is { id: string; photoUrl: string } => Boolean(person.photoUrl));
  const worker = async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      const uri = await photoDataUri(next.photoUrl);
      if (uri) photos.set(next.id, uri);
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, waiting.length) }, worker));
  return photos;
}

export interface ExportInput {
  graph: TreeGraph;
  layout: LayoutResult;
  treeName: string;
  relationOf?: (personId: string) => string | null;
}

export interface ExportOptions {
  /** For a PDF: the paper it will be printed on. */
  paper?: Paper;
}

const PNG_MAX_PIXELS = 8000;
/** High print DPI so scaled-to-fit review sheets stay crisp when printed. */
const PRINT_DPI = 300;

/** Paper dimensions in PDF points (72 pt = 1 inch), short edge x long edge. */
const PAPER_POINTS: Record<string, { short: number; long: number }> = {
  letter: { short: 612, long: 792 },
  a4: { short: 595.28, long: 841.89 },
  tabloid: { short: 792, long: 1224 },
  a3: { short: 841.89, long: 1190.55 },
};

/** Everything the export menu offers (SPEC §5.3). Each one downloads a real file. */
export async function exportTree(format: ExportFormat, input: ExportInput, options: ExportOptions = {}): Promise<void> {
  if (format === 'gedcom') {
    downloadBlob(exportFilename(input.treeName, 'ged'), new Blob([writeGedcom(input.graph, { treeName: input.treeName })], { type: 'text/plain;charset=utf-8' }));
    return;
  }
  if (format === 'csv') {
    downloadBlob(exportFilename(input.treeName, 'csv'), new Blob([writeCsv(input.graph)], { type: 'text/csv;charset=utf-8' }));
    return;
  }

  const [printMark, logo, photos] = await Promise.all([brandImage('/brand/ats-mark-print.png'), brandImage('/brand/ats-lockup.png'), loadPhotos(input.graph.people)]);
  const watermark = printMark ?? (await brandImage('/brand/ats-mark.png'));
  const now = new Date();
  const monthDayLabel = now.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
  const yearLabel = String(now.getFullYear());

  const svg = treeSvg(input.graph, input.layout, {
    title: input.treeName,
    relationOf: input.relationOf,
    footer: `${monthDayLabel}\n${yearLabel}`,
    confidential: 'CONFIDENTIAL',
    today: toCalendarDay(now),
    photoOf: (personId) => photos.get(personId) ?? null,
    ...(watermark ? { watermark } : {}),
    ...(logo ? { logo } : {}),
  });
  const { image, width, height, release } = await loadSvg(svg);
  try {
    if (format === 'png') {
      const canvas = paint(image, { sx: 0, sy: 0, sw: width, sh: height }, Math.min(2, PNG_MAX_PIXELS / Math.max(width, height)));
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('The picture couldn’t be saved in this browser.');
      downloadBlob(exportFilename(input.treeName, 'png'), blob);
      return;
    }

    // Fit the ENTIRE family tree onto a single clean review sheet (no slicing or numbered cut lines).
    const fallbackSheet = { short: 612, long: 792 };
    const sheet = PAPER_POINTS[options.paper ?? 'letter'] ?? PAPER_POINTS.letter ?? fallbackSheet;
    const landscape = width >= height;
    const pageWidth = landscape ? sheet.long : sheet.short;
    const pageHeight = landscape ? sheet.short : sheet.long;
    const marginPt = 24;

    const availableWidth = pageWidth - marginPt * 2;
    const availableHeight = pageHeight - marginPt * 2;
    const fitScale = Math.min(availableWidth / width, availableHeight / height);
    const drawWidth = width * fitScale;
    const drawHeight = height * fitScale;
    const drawX = (pageWidth - drawWidth) / 2;
    const drawY = (pageHeight - drawHeight) / 2;

    const targetPixelsPerUnit = (fitScale / 72) * PRINT_DPI;
    const maxAllowedScale = PNG_MAX_PIXELS / Math.max(width, height);
    const pixelsPerUnit = Math.min(maxAllowedScale, Math.max(1.5, targetPixelsPerUnit));

    const canvas = paint(image, { sx: 0, sy: 0, sw: width, sh: height }, pixelsPerUnit);
    const pdf = buildPdf({
      title: input.treeName,
      pages: [
        {
          width: pageWidth,
          height: pageHeight,
          images: [
            {
              jpeg: jpegOf(canvas),
              pixelWidth: canvas.width,
              pixelHeight: canvas.height,
              x: drawX,
              y: drawY,
              width: drawWidth,
              height: drawHeight,
            },
          ],
        },
      ],
    });
    downloadBlob(exportFilename(input.treeName, 'pdf'), new Blob([pdf.slice().buffer as ArrayBuffer], { type: 'application/pdf' }));
  } finally {
    release();
  }
}