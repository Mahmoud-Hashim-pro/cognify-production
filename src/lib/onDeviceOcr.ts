/**
 * Free on-device OCR for long scanned books.
 *
 * Runs Tesseract.js entirely in the browser with the Arabic and English
 * language data bundled in /public/tesseract, so a 300-page scanned book can
 * be read with NO paid API and NO network at all.
 *
 * Honest by design: every page keeps its OCR confidence, and low-confidence
 * pages are marked instead of being read aloud as if the text were certain.
 * Progress is reported per page so the reader can speak it, and the caller
 * decides how to resume a book that was interrupted.
 */
import type { Worker as TesseractWorker } from 'tesseract.js';

export interface OcrPageResult {
  page: number;
  text: string;
  confidence: number;
  lowConfidence: boolean;
}

export interface OcrBookResult {
  pages: OcrPageResult[];
  totalPages: number;
  lowConfidencePages: number[];
}

export interface OcrBookOptions {
  /** First page to process (1-based), for resuming an interrupted book. */
  startPage?: number;
  /** Last page to process (1-based, inclusive). */
  endPage?: number;
  /** Called after each page finishes, with the book's total page count. */
  onPage?: (page: OcrPageResult, totalPages: number) => void;
  /** Called while a page is being recognized (0-1). */
  onPageProgress?: (page: number, fraction: number) => void;
  signal?: AbortSignal;
}

/** Confidence under this (0-100) means the page is marked as uncertain. */
export const LOW_CONFIDENCE_THRESHOLD = 60;

const RENDER_SCALE = 1.7; // ~122 DPI: readable for OCR without huge memory

/**
 * How long each step may take before the reader gives up and says so.
 *
 * The engine could hang: a worker that never answers, a page whose render or
 * recognition never settles. The button then sat on «جاري القراءة على الجهاز»
 * for ever, with no error and no result. These bounds turn that into a reported
 * failure the reader can retry from.
 */
export const OCR_DOCUMENT_TIMEOUT_MS = 30_000;
export const OCR_WORKER_TIMEOUT_MS = 45_000;
export const OCR_PAGE_TIMEOUT_MS = 120_000;

export type OcrTimeoutReason = 'document' | 'worker' | 'page';

/** Raised when a step of the on-device read took too long. */
export class OcrTimeoutError extends Error {
  readonly reason: OcrTimeoutReason;
  constructor(reason: OcrTimeoutReason) {
    super(`ocr-timeout:${reason}`);
    this.name = 'OcrTimeoutError';
    this.reason = reason;
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, reason: OcrTimeoutReason): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new OcrTimeoutError(reason)), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (err) => { clearTimeout(timer); reject(err); }
    );
  });
}

async function loadPdfJs() {
  const pdfjs: any = await import('pdfjs-dist');
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
  }
  return pdfjs;
}

/**
 * Reads a scanned book page by page: renders each PDF page in the browser,
 * OCRs it on the device, and reports every page as it finishes.
 */
export async function ocrScannedPdf(file: File, options: OcrBookOptions = {}): Promise<OcrBookResult> {
  const { startPage = 1, endPage, onPage, onPageProgress, signal } = options;

  const pdfjs = await loadPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  const doc: any = await withTimeout<any>(
    pdfjs.getDocument({ data, isEvalSupported: false }).promise,
    OCR_DOCUMENT_TIMEOUT_MS,
    'document'
  );
  const totalPages = doc.numPages;
  const lastPage = Math.min(endPage ?? totalPages, totalPages);

  const worker = await withTimeout(createOcrWorker(), OCR_WORKER_TIMEOUT_MS, 'worker');

  const pages: OcrPageResult[] = [];
  const lowConfidencePages: number[] = [];

  try {
    for (let pageNumber = Math.max(1, startPage); pageNumber <= lastPage; pageNumber++) {
      if (signal?.aborted) break;

      const page = await doc.getPage(pageNumber);
      const viewport = page.getViewport({ scale: RENDER_SCALE });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('no-canvas');
      await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      const imageUrl = canvas.toDataURL('image/jpeg', 0.92);
      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();

      if (signal?.aborted) break;

      onPageProgress?.(pageNumber, 0);
      const { data: ocr } = await withTimeout(worker.recognize(imageUrl), OCR_PAGE_TIMEOUT_MS, 'page');
      const text = (ocr.text || '').trim();
      const confidence = typeof ocr.confidence === 'number' ? Math.round(ocr.confidence) : 0;
      const lowConfidence = text.length > 0 && confidence < LOW_CONFIDENCE_THRESHOLD;

      const result: OcrPageResult = { page: pageNumber, text, confidence, lowConfidence };
      pages.push(result);
      if (lowConfidence) lowConfidencePages.push(pageNumber);
      onPage?.(result, totalPages);
      onPageProgress?.(pageNumber, 1);
    }
  } finally {
    try {
      await worker.terminate();
    } catch {
      /* ignore */
    }
  }

  return { pages, totalPages, lowConfidencePages };
}

/** Creates the on-device OCR worker with the bundled language data. */
export async function createOcrWorker(): Promise<TesseractWorker> {
  return (await import('tesseract.js')).createWorker('ara+eng', 1, {
    workerPath: '/tesseract/worker.min.js',
    corePath: '/tesseract/tesseract-core-lstm.wasm.js',
    langPath: '/tesseract',
    gzip: true,
    // Tesseract requires a logger function; page-level progress is reported
    // by this module itself, so this one stays quiet.
    logger: () => {},
  });
}

/** OCRs one image (data URL) with an existing worker. Used by camera pages. */
export async function ocrImageDataUrl(
  worker: TesseractWorker,
  imageDataUrl: string
): Promise<OcrPageResult> {
  const { data: ocr } = await worker.recognize(imageDataUrl);
  const text = (ocr.text || '').trim();
  const confidence = typeof ocr.confidence === 'number' ? Math.round(ocr.confidence) : 0;
  return {
    page: 0,
    text,
    confidence,
    lowConfidence: text.length > 0 && confidence < LOW_CONFIDENCE_THRESHOLD,
  };
}

/** A stable key for a book, used for the local resume record. */
export function bookResumeKey(file: File): string {
  return `rafiqi_ocr_${file.name}_${file.size}`;
}

// ── Camera page reading (guided camera in the Visual Assistant) ─────────────
// One warm worker for the whole session: starting the engine costs seconds on a
// phone, and paying that per photo made camera reading feel broken.
let cameraWorker: TesseractWorker | null = null;

export type CameraPageRead =
  | { ok: true; text: string; lowConfidence: boolean }
  | { ok: false; reason: 'empty' | 'timeout' | 'failed' };

/**
 * Reads one photographed page fully on the device. Never hangs past timeoutMs:
 * a worker whose read never settles is discarded so the next photo starts
 * fresh. Empty results are reported honestly, never as success.
 */
export async function readCameraPage(file: File, timeoutMs = 90000): Promise<CameraPageRead> {
  const timeoutError = new Error('camera-ocr-timeout');
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  const withTimeout = <T,>(p: Promise<T>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      timeoutId = setTimeout(() => reject(timeoutError), timeoutMs);
      p.then(
        (v) => { if (timeoutId) clearTimeout(timeoutId); resolve(v); },
        (e) => { if (timeoutId) clearTimeout(timeoutId); reject(e); }
      );
    });
  try {
    const { downscaleImageFile } = await import('./visionRead');
    const dataUrl = await downscaleImageFile(file, 1800, 0.92);
    if (!cameraWorker) cameraWorker = await withTimeout(createOcrWorker());
    const result = await withTimeout(ocrImageDataUrl(cameraWorker, dataUrl));
    const text = (result.text || '').trim();
    if (!text) return { ok: false, reason: 'empty' };
    return { ok: true, text, lowConfidence: result.lowConfidence };
  } catch (err) {
    if (err === timeoutError) {
      try { await cameraWorker?.terminate(); } catch { /* ignore */ }
      cameraWorker = null;
      return { ok: false, reason: 'timeout' };
    }
    return { ok: false, reason: 'failed' };
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}
