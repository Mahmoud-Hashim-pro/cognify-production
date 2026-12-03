/**
 * Makes the document reader and the on-device OCR usable with no network.
 *
 * While online, once, it loads the PDF reader, its worker and the OCR engine
 * with its Arabic and English data, so the service worker stores them. It then
 * checks the cache itself, so "ready for offline" is only reported when the
 * files are really there. It does nothing in data-saver mode.
 */

const FLAG = 'rafiqi_offline_reader_v1';
const OCR_FILES = [
  '/tesseract/worker.min.js',
  '/tesseract/tesseract-core-lstm.wasm.js',
  '/tesseract/ara.traineddata.gz',
  '/tesseract/eng.traineddata.gz',
];

export type OfflineReaderState = 'ready' | 'not-ready' | 'unsupported';

export async function checkOfflineReader(): Promise<OfflineReaderState> {
  if (typeof caches === 'undefined') return 'unsupported';
  try {
    for (const file of OCR_FILES) {
      if (!(await caches.match(file))) return 'not-ready';
    }
    return 'ready';
  } catch {
    return 'unsupported';
  }
}

/** Downloads the offline pieces once. Returns the state afterwards. */
export async function warmOfflineReader(): Promise<OfflineReaderState> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || typeof caches === 'undefined') return 'unsupported';
  const existing = await checkOfflineReader();
  if (existing === 'ready') return 'ready';
  if (navigator.onLine === false) return existing;
  const connection: any = (navigator as any).connection;
  if (connection?.saveData) return existing;
  // The service worker must be controlling the page to store what we fetch.
  if (!navigator.serviceWorker.controller) return existing;
  try {
    const pdfjs: any = await import('pdfjs-dist');
    const workerUrl = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
    void pdfjs;
    await fetch(workerUrl);
    await import('tesseract.js');
    for (const file of OCR_FILES) await fetch(file);
  } catch {
    /* a failed download is reported by the check below, not hidden */
  }
  // The service worker stores responses just after serving them, so give it a moment.
  let state = await checkOfflineReader();
  for (let i = 0; i < 8 && state === 'not-ready'; i++) {
    await new Promise((r) => setTimeout(r, 750));
    state = await checkOfflineReader();
  }
  try { if (state === 'ready') localStorage.setItem(FLAG, String(Date.now())); } catch { /* ignore */ }
  return state;
}
