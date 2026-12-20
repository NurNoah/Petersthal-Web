/**
 * Browser-only helpers for flyer uploads:
 *  - turn an image or PDF into a compressed JPEG for upload
 *  - read the text locally (PDF text layer or Tesseract OCR running in WebAssembly)
 *
 * Nothing is sent to an external AI service – the OCR model (German, ~2 MB) is
 * downloaded once from the jsDelivr CDN and then cached by the browser.
 */
import type { FlyerTextLine } from './parse';

const MAX_UPLOAD_EDGE = 2000;
const MIN_OCR_EDGE = 1800;

export interface PreparedFlyer {
  uploadBlob: Blob;
  previewUrl: string;
  canvas: HTMLCanvasElement;
  /** Text read directly from a PDF (if the PDF contains real text) */
  pdfLines?: FlyerTextLine[];
}

export type FlyerProgress = { phase: 'loading' | 'reading'; progress: number };

function createCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

function canvasToJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Bild konnte nicht verarbeitet werden.'))),
      'image/jpeg',
      0.86
    );
  });
}

async function decodeImage(file: File): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file);
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      return image;
    } catch {
      throw new Error('Dieses Bildformat wird nicht unterstützt. Bitte als JPG, PNG, WebP oder PDF hochladen.');
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

async function loadPdfJs() {
  const pdfjs = await import('pdfjs-dist');
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;
  }
  return pdfjs;
}

type PdfTextItem = { str: string; transform: number[]; width: number; height: number; hasEOL: boolean };

function pdfItemsToLines(items: PdfTextItem[], pageHeight: number): FlyerTextLine[] {
  type Raw = { text: string; y: number; x: number; size: number; end: number };
  const rawLines: Raw[] = [];
  let current: Raw | null = null;

  for (const item of items) {
    const [, , c, d, x, y] = item.transform;
    const size = Math.hypot(c, d) || item.height || 1;
    if (current && Math.abs(y - current.y) > Math.max(size, current.size) * 0.5) {
      rawLines.push(current);
      current = null;
    }
    if (!current) {
      current = { text: '', y, x, size, end: x };
    }
    const gap = x - current.end;
    if (current.text && gap > size * 0.15 && !current.text.endsWith(' ') && !item.str.startsWith(' ')) {
      current.text += ' ';
    }
    current.text += item.str;
    current.size = Math.max(current.size, size);
    current.end = x + item.width;
    if (item.hasEOL) {
      rawLines.push(current);
      current = null;
    }
  }
  if (current) rawLines.push(current);

  const lines = rawLines
    .map((line) => ({ ...line, text: line.text.replace(/\s+/g, ' ').trim() }))
    .filter((line) => line.text)
    .sort((a, b) => b.y - a.y || a.x - b.x);

  let paragraph = 0;
  return lines.map((line, index) => {
    const previous = lines[index - 1];
    if (previous) {
      const gap = previous.y - line.y - line.size;
      const sizeChange = Math.max(line.size, previous.size) / Math.min(line.size, previous.size);
      if (gap > line.size * 0.9 || sizeChange > 1.3) paragraph += 1;
    }
    return {
      text: line.text,
      height: line.size,
      confidence: 100,
      top: pageHeight - line.y - line.size,
      left: line.x,
      paragraph,
    };
  });
}

async function preparePdf(file: File): Promise<{ canvas: HTMLCanvasElement; pdfLines: FlyerTextLine[] }> {
  const pdfjs = await loadPdfJs();
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  try {
    const page = await pdf.getPage(1);
    const baseViewport = page.getViewport({ scale: 1 });
    const scale = MAX_UPLOAD_EDGE / Math.max(baseViewport.width, baseViewport.height);
    const viewport = page.getViewport({ scale });
    const canvas = createCanvas(viewport.width, viewport.height);
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: context, viewport }).promise;

    const content = await page.getTextContent();
    const items = content.items.flatMap((item) => ('str' in item ? [item as PdfTextItem] : []));
    return { canvas, pdfLines: pdfItemsToLines(items, baseViewport.height) };
  } finally {
    await pdf.destroy();
  }
}

export async function prepareFlyer(file: File): Promise<PreparedFlyer> {
  let canvas: HTMLCanvasElement;
  let pdfLines: FlyerTextLine[] | undefined;

  if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
    ({ canvas, pdfLines } = await preparePdf(file));
  } else {
    const image = await decodeImage(file);
    const scale = Math.min(1, MAX_UPLOAD_EDGE / Math.max(image.width, image.height));
    canvas = createCanvas(image.width * scale, image.height * scale);
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#ffffff'; // transparent PNGs → white paper
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    if ('close' in image) image.close();
  }

  const uploadBlob = await canvasToJpeg(canvas);
  return { uploadBlob, canvas, pdfLines, previewUrl: URL.createObjectURL(uploadBlob) };
}

function ocrCanvasFrom(source: HTMLCanvasElement): HTMLCanvasElement {
  const longEdge = Math.max(source.width, source.height);
  const scale = longEdge < MIN_OCR_EDGE ? Math.min(2.5, MIN_OCR_EDGE / longEdge) : 1;
  const canvas = createCanvas(source.width * scale, source.height * scale);
  const context = canvas.getContext('2d')!;
  context.imageSmoothingQuality = 'high';
  context.filter = 'grayscale(1) contrast(1.15)';
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function countLetters(lines: FlyerTextLine[]) {
  return lines.reduce((sum, line) => sum + (line.text.match(/[a-zäöüß]/gi)?.length ?? 0), 0);
}

export async function readFlyerText(
  prepared: PreparedFlyer,
  onProgress?: (progress: FlyerProgress) => void
): Promise<FlyerTextLine[]> {
  if (prepared.pdfLines && countLetters(prepared.pdfLines) >= 15) {
    onProgress?.({ phase: 'reading', progress: 1 });
    return prepared.pdfLines;
  }

  const Tesseract = await import('tesseract.js');
  onProgress?.({ phase: 'loading', progress: 0 });
  const worker = await Tesseract.createWorker('deu', Tesseract.OEM.LSTM_ONLY, {
    logger: (message) => {
      if (message.status === 'recognizing text') {
        onProgress?.({ phase: 'reading', progress: message.progress });
      } else if (message.status.startsWith('loading')) {
        onProgress?.({ phase: 'loading', progress: message.progress });
      }
    },
  });

  try {
    // Flyers have scattered text in many sizes – "sparse text" finds far more of it than page segmentation.
    await worker.setParameters({
      tessedit_pageseg_mode: Tesseract.PSM.SPARSE_TEXT,
      preserve_interword_spaces: '1',
      user_defined_dpi: '300',
    });
    const { data } = await worker.recognize(ocrCanvasFrom(prepared.canvas), {}, { blocks: true, text: true });

    const lines: FlyerTextLine[] = [];
    let paragraph = 0;
    for (const block of data.blocks ?? []) {
      for (const para of block.paragraphs) {
        for (const line of para.lines) {
          const wordHeights = line.words
            .filter((word) => word.confidence > 40 && /[a-zäöüß0-9]/i.test(word.text))
            .map((word) => word.bbox.y1 - word.bbox.y0)
            .sort((a, b) => a - b);
          const height = wordHeights.length
            ? wordHeights[Math.floor(wordHeights.length / 2)]
            : line.bbox.y1 - line.bbox.y0;
          lines.push({
            text: line.text.trim(),
            height,
            confidence: line.confidence,
            top: line.bbox.y0,
            left: line.bbox.x0,
            paragraph,
          });
        }
        paragraph += 1;
      }
    }

    // Sparse mode returns many tiny blocks: rebuild reading order and paragraphs from the geometry.
    lines.sort((a, b) => a.top - b.top || a.left - b.left);
    let currentParagraph = 0;
    return lines.map((line, index) => {
      const previous = lines[index - 1];
      if (previous) {
        const gap = line.top - (previous.top + previous.height);
        const sizeChange = Math.max(line.height, previous.height) / Math.max(1, Math.min(line.height, previous.height));
        if (gap > line.height * 1.1 || sizeChange > 1.35) currentParagraph += 1;
      }
      return { ...line, paragraph: currentParagraph };
    });
  } finally {
    await worker.terminate();
  }
}
