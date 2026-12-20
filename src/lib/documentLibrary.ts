/**
 * Local document library.
 *
 * Keeps the actual file bytes of documents the user opened, on THIS device
 * only (IndexedDB), so a reading-history entry can really reopen the document
 * instead of asking her to find the file again. Nothing is uploaded anywhere
 * and nothing is written to Firestore. Files are removed when the user deletes
 * the history entry or clears the history.
 */

const DB_NAME = 'rafiqi_documents';
const STORE = 'files';
const DB_VERSION = 1;

export interface StoredDocument {
  key: string;
  name: string;
  type: string;
  blob: Blob;
  savedAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'key' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('indexeddb-open-failed'));
    } catch (err) {
      reject(err);
    }
  });
}

/** Stable key for a document, so the same file always maps to one record. */
export function documentFileKey(file: File): string {
  return `${file.name}__${file.size}`;
}

export async function saveDocumentFile(file: File): Promise<string> {
  const key = documentFileKey(file);
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({
        key,
        name: file.name,
        type: file.type || 'application/octet-stream',
        blob: file,
        savedAt: Date.now(),
      } as StoredDocument);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('indexeddb-write-failed'));
    });
    return key;
  } finally {
    db.close();
  }
}

export async function getDocumentFile(key: string): Promise<File | null> {
  const db = await openDb();
  try {
    const record = await new Promise<StoredDocument | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result as StoredDocument | undefined);
      req.onerror = () => reject(req.error || new Error('indexeddb-read-failed'));
    });
    if (!record || !record.blob) return null;
    return new File([record.blob], record.name, { type: record.type });
  } finally {
    db.close();
  }
}

export async function deleteDocumentFile(key: string): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } finally {
    db.close();
  }
}

export async function clearDocumentFiles(): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } finally {
    db.close();
  }
}
