/**
 * Scanned books kept on THIS device (IndexedDB), page by page.
 *
 * Every page the on-device OCR finishes is saved right away, so closing the
 * app, losing power or running out of battery never costs her the pages that
 * were already read. Nothing is uploaded and nothing goes to Firestore.
 * A book is only removed when she deletes it herself.
 */
import type { OcrPageResult } from './onDeviceOcr';

const DB_NAME = 'rafiqi_scanned_books';
const DB_VERSION = 1;
const BOOKS = 'books';
const PAGES = 'pages';

export interface ScannedBookMeta {
  key: string;
  title: string;
  totalPages: number;
  savedPages: number;
  complete: boolean;
  updatedAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(BOOKS)) db.createObjectStore(BOOKS, { keyPath: 'key' });
        if (!db.objectStoreNames.contains(PAGES)) db.createObjectStore(PAGES, { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('indexeddb-open-failed'));
    } catch (err) {
      reject(err);
    }
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('indexeddb-tx-failed'));
    tx.onabort = () => reject(tx.error || new Error('indexeddb-tx-aborted'));
  });
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('indexeddb-request-failed'));
  });
}

const pageId = (key: string, page: number) => `${key}#${String(page).padStart(6, '0')}`;

/** Saves one finished page and updates the book's progress in one step. */
export async function saveScannedPage(key: string, title: string, totalPages: number, page: OcrPageResult): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction([BOOKS, PAGES], 'readwrite');
    const books = tx.objectStore(BOOKS);
    const pages = tx.objectStore(PAGES);
    pages.put({ id: pageId(key, page.page), key, page: page.page, data: page });
    const existing = (await request(books.get(key))) as ScannedBookMeta | undefined;
    const known = new Set<number>(existing ? (existing as any).pageNumbers || [] : []);
    known.add(page.page);
    const meta: ScannedBookMeta & { pageNumbers: number[] } = {
      key,
      title,
      totalPages,
      savedPages: known.size,
      complete: known.size >= totalPages,
      updatedAt: Date.now(),
      pageNumbers: [...known],
    };
    books.put(meta);
    await done(tx);
  } finally {
    db.close();
  }
}

export async function getScannedPages(key: string): Promise<OcrPageResult[]> {
  const db = await openDb();
  try {
    const tx = db.transaction(PAGES, 'readonly');
    const all = (await request(tx.objectStore(PAGES).getAll())) as Array<{ key: string; data: OcrPageResult }>;
    return all.filter((r) => r.key === key).map((r) => r.data).sort((a, b) => a.page - b.page);
  } finally {
    db.close();
  }
}

export async function listScannedBooks(): Promise<ScannedBookMeta[]> {
  const db = await openDb();
  try {
    const tx = db.transaction(BOOKS, 'readonly');
    const all = (await request(tx.objectStore(BOOKS).getAll())) as ScannedBookMeta[];
    return all
      .map(({ key, title, totalPages, savedPages, complete, updatedAt }) => ({ key, title, totalPages, savedPages, complete, updatedAt }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } finally {
    db.close();
  }
}

/** Only called from her own delete button. */
export async function deleteScannedBook(key: string): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction([BOOKS, PAGES], 'readwrite');
    tx.objectStore(BOOKS).delete(key);
    const pages = tx.objectStore(PAGES);
    const all = (await request(pages.getAll())) as Array<{ id: string; key: string }>;
    for (const r of all) if (r.key === key) pages.delete(r.id);
    await done(tx);
  } finally {
    db.close();
  }
}
