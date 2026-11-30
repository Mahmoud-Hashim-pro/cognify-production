/**
 * Share target: files shared into Rafiqi from other apps (WhatsApp, Files,
 * the camera app, ...).
 *
 * Flow: the share sheet POSTs the files to /share; the service worker
 * (public/sw.js) stores them in the Cache API and redirects to /?shared=1.
 * This module hands the stored files to the app once, then clears them, and
 * keeps the newest file in an in-memory slot so the reader views can pick it
 * up on mount (the same pattern as rafiqi_vision_autostart_tool).
 *
 * Nothing here touches user data storage: the cache entry is deleted as soon
 * as the app takes the file, and the in-memory slot is gone on reload.
 */

const SHARE_CACHE = 'rafiqi-shared-files';

/** Files the app took from the share cache but a reader view has not used yet. */
let pendingFile: File | null = null;

export function setPendingSharedFile(file: File | null): void {
  pendingFile = file;
}

export function takePendingSharedFile(): File | null {
  const f = pendingFile;
  pendingFile = null;
  return f;
}

export function isDocumentFile(file: File): boolean {
  const name = (file.name || '').toLowerCase();
  return (
    file.type === 'application/pdf' ||
    name.endsWith('.pdf') ||
    name.endsWith('.docx') ||
    name.endsWith('.epub') ||
    name.endsWith('.txt') ||
    file.type.startsWith('text/')
  );
}

export function isImageFile(file: File): boolean {
  return (file.type || '').startsWith('image/') || /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/i.test(file.name || '');
}

/**
 * Reads and deletes any files the service worker stored from a share.
 * Returns [] when nothing was shared or the Cache API is unavailable.
 */
export async function takeSharedFiles(): Promise<File[]> {
  try {
    if (typeof caches === 'undefined') return [];
    const cache = await caches.open(SHARE_CACHE);
    const keys = await cache.keys();
    const files: File[] = [];
    for (const key of keys) {
      const response = await cache.match(key);
      if (!response) continue;
      const name = decodeURIComponent(response.headers.get('x-file-name') || 'shared-file');
      const type = response.headers.get('x-file-type') || 'application/octet-stream';
      const blob = await response.blob();
      files.push(new File([blob], name, { type }));
      await cache.delete(key);
    }
    return files;
  } catch {
    return [];
  }
}
