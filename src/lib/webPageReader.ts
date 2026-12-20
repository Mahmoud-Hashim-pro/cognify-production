/**
 * Read a web page aloud.
 *
 * Sends only the address to our own endpoint (/api/proxy?action=page), which
 * fetches the page server-side and returns plain text. Free: no third-party
 * reader service, no API key.
 */
import { getAuthHeaders } from '../services/gemini';

export interface WebPageResult {
  title: string;
  text: string;
  truncated: boolean;
  url: string;
}

export type WebPageError =
  | 'invalid_url'
  | 'blocked_host'
  | 'not_a_page'
  | 'no_readable_text'
  | 'timeout'
  | 'fetch_failed'
  | 'unauthorized'
  | 'network';

export type WebPageReadResult =
  | { ok: true; page: WebPageResult }
  | { ok: false; error: WebPageError };

export function normalizeUrl(input: string): string | null {
  const raw = (input || '').trim();
  if (!raw) return null;
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname.includes('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export async function readWebPage(input: string): Promise<WebPageReadResult> {
  const url = normalizeUrl(input);
  if (!url) return { ok: false, error: 'invalid_url' };

  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/proxy?action=page', {
      method: 'POST',
      headers,
      body: JSON.stringify({ url }),
    });

    if (res.status === 401) return { ok: false, error: 'unauthorized' };
    if (!res.ok) {
      let code = '';
      try {
        code = String((await res.json())?.error || '');
      } catch { /* body may be empty */ }
      const known: WebPageError[] = [
        'invalid_url',
        'blocked_host',
        'not_a_page',
        'no_readable_text',
        'timeout',
        'fetch_failed',
      ];
      const error = (known.includes(code as WebPageError) ? code : 'fetch_failed') as WebPageError;
      return { ok: false, error };
    }

    const data = await res.json();
    const text = typeof data?.text === 'string' ? data.text : '';
    if (text.trim().length < 40) return { ok: false, error: 'no_readable_text' };

    return {
      ok: true,
      page: {
        title: typeof data?.title === 'string' ? data.title : '',
        text,
        truncated: Boolean(data?.truncated),
        url: typeof data?.url === 'string' ? data.url : url,
      },
    };
  } catch {
    return { ok: false, error: 'network' };
  }
}
