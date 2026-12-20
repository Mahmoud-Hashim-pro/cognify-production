/**
 * One shared way to send a single image to the existing AI route and get text
 * back. Used by the chart reader, and later by the scanned-PDF OCR and the
 * Mobility camera tools, so all of them behave the same way: one frame per
 * request, downscaled in the browser, an honest failure when the model cannot
 * read the image, and no invented content.
 */
import { getAuthHeaders } from '../services/gemini';
import { isDeviceOffline, notifyOffline } from './offlineNotice';

export type VisionReadResult = {
  ok: boolean;
  text?: string;
  reason?: 'too-large' | 'unavailable' | 'error';
};

/** Downscale a picked image in the browser and return a JPEG data URL. */
export function downscaleImageFile(file: File, maxSide = 1400, quality = 0.85): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read-failed'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('decode-failed'));
      img.onload = () => {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('no-canvas'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

/** Send one image (or a PDF) plus a prompt to the app's own AI route. */
export async function readImageWithPrompt(
  imageDataUrl: string,
  prompt: string,
  mimeType = 'image/jpeg'
): Promise<VisionReadResult> {
  if (isDeviceOffline()) {
    notifyOffline('القراءة بالذكاء الاصطناعي', 'AI reading');
    return { ok: false, reason: 'unavailable' };
  }
  const base64 = imageDataUrl.includes('base64,') ? imageDataUrl.split('base64,')[1] : imageDataUrl;
  const resolvedMime = imageDataUrl.startsWith('data:') ? imageDataUrl.slice(5, imageDataUrl.indexOf(';')) || mimeType : mimeType;
  const approxBytes = Math.round((base64.length * 3) / 4);
  if (approxBytes > 3 * 1024 * 1024) return { ok: false, reason: 'too-large' };

  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/gemini/generateContent', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        parts: [
          { text: prompt },
          { inlineData: { mimeType: resolvedMime, data: base64 } },
        ],
      }),
      signal: AbortSignal.timeout(45000),
    });
    if (!res.ok) return { ok: false, reason: res.status === 413 ? 'too-large' : 'error' };
    const data = await res.json();
    const text = String(data?.result || '').trim();
    if (!text) return { ok: false, reason: 'unavailable' };
    return { ok: true, text };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

/** Pull the first JSON object out of a model reply, tolerating code fences. */
export function parseJsonReply<T>(text: string): T | null {
  if (!text) return null;
  try {
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    const candidate = fenced ? fenced[1].trim() : text.trim();
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    return JSON.parse(candidate.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}

/** Send a text-only prompt to the app's own AI route and get text back. */
export async function askTextWithPrompt(prompt: string): Promise<VisionReadResult> {
  if (isDeviceOffline()) {
    notifyOffline('القراءة بالذكاء الاصطناعي', 'AI reading');
    return { ok: false, reason: 'unavailable' };
  }
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/gemini/generateContent', {
      method: 'POST',
      headers,
      body: JSON.stringify({ parts: [{ text: prompt }] }),
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) return { ok: false, reason: 'error' };
    const data = await res.json();
    const text = String(data?.result || '').trim();
    if (!text) return { ok: false, reason: 'unavailable' };
    return { ok: true, text };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

export type AiTaskResult = {
  ok: boolean;
  text?: string;
  /** signin = 401, limit = 429, overloaded = 503, config = 503 without a key, error = other HTTP failure, unavailable = no reply / network */
  reason?: 'signin' | 'limit' | 'overloaded' | 'config' | 'error' | 'unavailable' | 'empty';
  status?: number;
  /** HTTP status the AI provider (Google) gave the server, when the server reports it. */
  providerStatus?: number;
  /** Gemini block/finish reason when it answered OK but sent no text. */
  providerReason?: string;
};

/**
 * One-shot text task (quiz, study notes) sent straight to the plain generation route, with no chat persona
 * wrapped around it, so a JSON answer stays JSON. Reports WHY it failed so the screen can say so.
 */
export async function askTextTask(prompt: string, timeoutMs = 55000): Promise<AiTaskResult> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/gemini/generateContent', {
      method: 'POST',
      headers,
      body: JSON.stringify({ parts: [{ text: prompt }] }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      let code = '';
      try { code = (await res.clone().json())?.code || ''; } catch { /* ignore */ }
      if (res.status === 401) return { ok: false, reason: 'signin', status: 401 };
      if (res.status === 429) return { ok: false, reason: 'limit', status: 429 };
      if (res.status === 503) return { ok: false, reason: code === 'SERVER_CONFIG_MISSING' ? 'config' : 'overloaded', status: 503 };
      return { ok: false, reason: 'error', status: res.status };
    }
    const data = await res.json();
    const text = String(data?.result || '').trim();
    if (!text) return { ok: false, reason: 'empty', status: res.status, providerStatus: Number(data?.providerStatus) || 0, providerReason: String(data?.providerReason || '') };
    return { ok: true, text, status: res.status };
  } catch (e: any) {
    // The browser could not get a usable reply: network down, 55 s wait ran out, or the reply was not JSON.
    return { ok: false, reason: 'unavailable', status: e?.name === 'TimeoutError' ? -1 : 0 };
  }
}
