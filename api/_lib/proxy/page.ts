/**
 * Read a web page aloud (text only)
 * Route: POST /api/proxy?action=page  { url }
 *
 * Turns a public web page into plain text so the reader can speak it. Free: no
 * third-party reader service, just one server fetch and a tag strip.
 *
 * Safety: only http/https, only public hosts (no localhost, no private or
 * link-local addresses), a size cap, a hard timeout, and no cookies or auth
 * forwarded. Nothing about the user is sent upstream.
 */
import { applyCorsHeaders } from '../cors.js';
import { verifyRequestAuth } from '../authGuard.js';
import { checkDistributedRateLimit } from '../rateLimiter.js';

const MAX_BYTES = 2_000_000;
const MAX_CHARS = 60_000;
const FETCH_TIMEOUT_MS = 12_000;

/** Reject hosts that point inside the network the function runs in. */
export function isBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (host.endsWith('.internal') || host.endsWith('.local')) return true;
  if (host === 'metadata.google.internal') return true;

  // IPv4 literals
  const v4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }

  // IPv6 literals: loopback, unique-local, link-local
  if (host.includes(':')) {
    if (host === '::1' || host === '::') return true;
    if (host.startsWith('fc') || host.startsWith('fd')) return true;
    if (host.startsWith('fe80')) return true;
    return false;
  }

  return false;
}

function decodeEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

/** Strip everything that is not readable prose. */
export function htmlToText(html: string): string {
  let text = html
    .replace(/<head[\s\S]*?<\/head>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|iframe|template)[\s\S]*?<\/\1>/gi, ' ')
    // Site chrome is not the page. A screen-reader user used to hear the whole
    // menu, the site header and the footer read aloud before the article began.
    .replace(/<(nav|header|footer|aside|form|menu)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(br|hr)\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|section|article|li|h[1-6]|tr|blockquote)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<[^>]+>/g, ' ');

  text = decodeEntities(text)
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/\n\s*\n\s*\n+/g, '\n\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join('\n');

  return text.trim();
}

function extractTitle(html: string): string {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return match ? decodeEntities(match[1]).replace(/\s+/g, ' ').trim() : '';
}

export default async function handler(req: any, res: any) {
  if (!applyCorsHeaders(req, res)) return;
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const auth = await verifyRequestAuth(req);
  if (!auth.authenticated) {
    res.status(401).json({ error: auth.error || 'Authentication required' });
    return;
  }

  const limit = await checkDistributedRateLimit(`page-read:${auth.uid}`, 20);
  if (!limit.allowed) {
    res.status(429).json({ error: 'Rate limit exceeded', resetMs: limit.resetMs });
    return;
  }

  const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    res.status(400).json({ error: 'invalid_url' });
    return;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    res.status(400).json({ error: 'invalid_url' });
    return;
  }
  if (isBlockedHost(parsed.hostname)) {
    res.status(400).json({ error: 'blocked_host' });
    return;
  }

  try {
    const upstream = await fetch(parsed.toString(), {
      redirect: 'follow',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        // Identify honestly; send nothing about the user.
        'User-Agent': 'Rafiqi/1.0 (accessible reader; +https://rafiqi.app)',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'ar,en;q=0.8',
      },
    });

    if (!upstream.ok) {
      res.status(502).json({ error: 'upstream_error', status: upstream.status });
      return;
    }

    const contentType = String(upstream.headers.get('content-type') || '');
    if (!/text\/html|application\/xhtml|text\/plain/i.test(contentType)) {
      res.status(415).json({ error: 'not_a_page', contentType });
      return;
    }

    const reader = upstream.body?.getReader();
    let received = 0;
    const chunks: Uint8Array[] = [];
    if (reader) {
      // Read only up to the cap: a huge page must not hold the function open.
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          received += value.byteLength;
          chunks.push(value);
          if (received >= MAX_BYTES) {
            try { await reader.cancel(); } catch { /* ignore */ }
            break;
          }
        }
      }
    }
    const html = new TextDecoder('utf-8').decode(
      chunks.length === 1 ? chunks[0] : Buffer.concat(chunks.map((c) => Buffer.from(c))),
    );

    const title = extractTitle(html);
    let text = htmlToText(html);
    if (text.length > MAX_CHARS) text = text.slice(0, MAX_CHARS);

    if (text.length < 40) {
      res.status(422).json({ error: 'no_readable_text', title });
      return;
    }

    res.status(200).json({ url: parsed.toString(), title, text, truncated: received >= MAX_BYTES });
  } catch (err: any) {
    const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    console.error('[page-read] upstream failure', err?.name || err);
    res.status(timedOut ? 504 : 502).json({ error: timedOut ? 'timeout' : 'fetch_failed' });
  }
}
