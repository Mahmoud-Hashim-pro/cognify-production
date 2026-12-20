/**
 * CORS Security Guard for Rafiqi 2.0 (Point 1 Hardening)
 * Strictly restricts allowed origins, supports dynamic Vercel / environment origins,
 * and handles preflight OPTIONS requests cleanly.
 */
import { logSecurityEvent } from './securityLog.js';

/**
 * Checks whether the specified origin is permitted.
 */
export function isAllowedOrigin(origin?: string): boolean {
  if (!origin || typeof origin !== 'string') {
    return false;
  }

  const cleanOrigin = origin.trim().replace(/\/$/, '');
  if (!cleanOrigin) {
    return false;
  }

  const allowedOrigins: string[] = [];

  // Primary production domain from environment
  if (process.env.PRODUCTION_ORIGIN) {
    allowedOrigins.push(process.env.PRODUCTION_ORIGIN.trim().replace(/\/$/, ''));
  }

  // 1. Configured custom origins (comma-separated). Disallow wildcard in production.
  if (process.env.ALLOWED_ORIGINS) {
    const custom = process.env.ALLOWED_ORIGINS.split(',')
      .map((o) => o.trim().replace(/\/$/, ''))
      .filter((o) => Boolean(o) && (process.env.NODE_ENV !== 'production' || o !== '*'));
    allowedOrigins.push(...custom);
  }

  // 2. Vercel deployment URL (preview/development only; production uses PRODUCTION_ORIGIN)
  if (process.env.VERCEL_URL && process.env.VERCEL_ENV !== 'production') {
    const rawVercel = process.env.VERCEL_URL.trim();
    const vercelOrigin = rawVercel.startsWith('http://') || rawVercel.startsWith('https://')
      ? rawVercel
      : `https://${rawVercel}`;
    allowedOrigins.push(vercelOrigin.replace(/\/$/, ''));
  }

  // 3. Local development origins allowed only in non-production
  if (process.env.NODE_ENV !== 'production') {
    allowedOrigins.push(
      'http://localhost:5173',
      'http://localhost:3000',
      'http://127.0.0.1:5173'
    );
  }

  const lowerTarget = cleanOrigin.toLowerCase();
  if (
    allowedOrigins.some(
      (allowed) => (process.env.NODE_ENV !== 'production' && allowed === '*') || allowed.toLowerCase() === lowerTarget
    )
  ) {
    return true;
  }

  // 4. Strict project-scoped Vercel pattern: preview/production URLs of THIS
  // project's deployments always end with the team slug, which other Vercel
  // users cannot spoof (their deployments carry their own team slug).
  // Override the project/team via env if the project is renamed or transferred.
  const project = (process.env.VERCEL_PROJECT_NAME || 'cognify').trim().toLowerCase();
  const teamSlug = (process.env.VERCEL_TEAM_SLUG || 'mahmoud-hashim-pros-projects').trim().toLowerCase();
  const projectPattern = new RegExp(
    `^https://${project}(?:-[a-z0-9-]*)?-${teamSlug}\\.vercel\\.app$`
  );
  return projectPattern.test(lowerTarget);
}

/**
 * Applies strict CORS headers to the response based on the request origin.
 * Handles preflight OPTIONS requests cleanly.
 *
 * @returns true if the request is permitted to proceed; false if rejected or handled as OPTIONS preflight.
 */
export function applyCorsHeaders(req: any, res: any): boolean {
  const origin = req.headers?.origin || req.headers?.Origin;

  res.setHeader?.('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader?.('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, x-byok-gemini-key, x-goog-api-key');
  res.setHeader?.('Access-Control-Max-Age', '86400');

  if (origin) {
    const reqHost = String(req.headers?.['x-forwarded-host'] || req.headers?.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const cleanOriginLower = String(origin).trim().replace(/\/$/, '').toLowerCase();
    const isSameHostOrigin = Boolean(
      reqHost &&
        (cleanOriginLower === `https://${reqHost}` ||
          (process.env.NODE_ENV !== 'production' && cleanOriginLower === `http://${reqHost}`))
    );

    if (!isAllowedOrigin(origin) && !isSameHostOrigin) {
      logSecurityEvent('bad_cors_origin', req, `origin=${origin}`);
      if (typeof res.status === 'function') {
        const s = res.status(403);
        if (s && typeof s.json === 'function') {
          s.json({ error: 'CORS: Origin not allowed' });
        } else if (typeof res.json === 'function') {
          res.json({ error: 'CORS: Origin not allowed' });
        }
      } else if (typeof res.writeHead === 'function') {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'CORS: Origin not allowed' }));
      }
      return false;
    }
    res.setHeader?.('Access-Control-Allow-Origin', origin);
    res.setHeader?.('Vary', 'Origin');
  } else {
    // Non-browser / same-origin / internal test requests without Origin header
    // When credentials (Authorization or Cookie) are present, never use wildcard '*'
    const hasCredentials = Boolean(req.headers?.authorization || req.headers?.Authorization || req.headers?.cookie);
    if (process.env.NODE_ENV !== 'production' && !hasCredentials) {
      res.setHeader?.('Access-Control-Allow-Origin', '*');
    } else if (process.env.PRODUCTION_ORIGIN) {
      res.setHeader?.('Access-Control-Allow-Origin', process.env.PRODUCTION_ORIGIN.trim().replace(/\/$/, ''));
      res.setHeader?.('Vary', 'Origin');
    }
  }

  // Preflight OPTIONS handling
  if (req.method === 'OPTIONS') {
    if (typeof res.status === 'function') {
      const s = res.status(204);
      if (s && typeof s.end === 'function') {
        s.end();
      } else if (typeof res.end === 'function') {
        res.end();
      }
    } else if (typeof res.writeHead === 'function') {
      res.writeHead(204);
      res.end();
    }
    return false;
  }

  return true;
}
