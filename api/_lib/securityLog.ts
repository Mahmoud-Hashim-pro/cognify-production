/**
 * Server-side security event logging (interim, log-only).
 *
 * Emits one structured JSON line per security-relevant rejection
 * (invalid token, bad CORS origin, rate-limit hit) to the function log,
 * so events are queryable in Vercel logs. No database writes: Firestore
 * persistence waits for the owner's decision on a service-account
 * credential, so this has zero Firebase cost either way.
 *
 * Spam control: identical (type, ip, path) events within one minute are
 * deduplicated per instance and reported as a `suppressed` count, so an
 * attacker cannot flood the log stream. Never throws: logging must never
 * break a user-facing request.
 */

export type SecurityEventType =
  | 'invalid_token'
  | 'bad_cors_origin'
  | 'rate_limited'
  | 'blocked_request';

const DEDUPE_MS = 60_000;
const MAX_TRACKED_KEYS = 500;

const seen = new Map<string, { suppressed: number; last: number }>();

function clientIp(req: any): string {
  try {
    const forwarded = req?.headers?.['x-forwarded-for'];
    const realIp = req?.headers?.['x-real-ip'];
    let ip = '';
    if (typeof forwarded === 'string') ip = forwarded.split(',')[0].trim();
    else if (Array.isArray(forwarded) && forwarded.length > 0) ip = forwarded[0].trim();
    else if (typeof realIp === 'string') ip = realIp.trim();
    else ip = req?.socket?.remoteAddress || req?.connection?.remoteAddress || '';
    if (ip.startsWith('::ffff:')) ip = ip.replace('::ffff:', '');
    return ip || 'unknown';
  } catch {
    return 'unknown';
  }
}

export function logSecurityEvent(type: SecurityEventType, req: any, detail?: string): void {
  try {
    const ip = clientIp(req);
    const path = String(req?.url || '').split('?')[0].slice(0, 80);
    const key = `${type}|${ip}|${path}`;
    const now = Date.now();

    const prev = seen.get(key);
    if (prev && now - prev.last < DEDUPE_MS) {
      prev.suppressed += 1;
      prev.last = now;
      return;
    }
    const suppressed = prev ? prev.suppressed : 0;
    seen.set(key, { suppressed: 0, last: now });

    // Bound the dedupe map so a spoofed-IP flood cannot grow memory.
    if (seen.size > MAX_TRACKED_KEYS) {
      for (const [k, v] of seen) {
        if (now - v.last > 10 * DEDUPE_MS) seen.delete(k);
      }
    }

    console.log(JSON.stringify({
      tag: 'security-event',
      ts: new Date(now).toISOString(),
      type,
      ip,
      method: req?.method || undefined,
      path,
      suppressed,
      detail: detail ? String(detail).slice(0, 160) : undefined,
    }));
  } catch {
    // Logging must never break a request.
  }
}
