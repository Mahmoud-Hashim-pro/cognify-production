/**
 * Product Lookup Proxy
 * Route: GET /api/mobility?action=product&code=<barcode digits>
 *
 * Looks a barcode up on Open Food Facts. Coverage of Egyptian products is weak,
 * so "not found" is a normal answer. Authenticated + rate limited.
 */
import { applyCorsHeaders } from '../cors.js';
import { verifyRequestAuth } from '../authGuard.js';
import { checkDistributedRateLimit } from '../rateLimiter.js';

export default async function handler(req: any, res: any) {
  // applyCorsHeaders returns true when the request may proceed (it answers
  // preflight itself and writes the 403 for a rejected origin), so returning
  // on true answered every real request with no response at all.
  if (!applyCorsHeaders(req, res)) return;
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const auth = await verifyRequestAuth(req);
  if (!auth.authenticated) {
    res.status(401).json({ error: auth.error || 'Authentication required' });
    return;
  }

  const limit = await checkDistributedRateLimit(`product:${auth.uid}`, 20);
  if (!limit.allowed) {
    res.status(429).json({ error: 'Rate limit exceeded', resetMs: limit.resetMs });
    return;
  }

  const code = String(req.query?.code || '').trim();
  if (!/^\d{8,14}$/.test(code)) {
    res.status(400).json({ error: 'code must be 8 to 14 digits' });
    return;
  }

  try {
    const fields = 'product_name,product_name_ar,brands,quantity,ingredients_text,ingredients_text_ar,allergens_tags,countries';
    const upstream = await fetch(
      `https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=${fields}`,
      {
        headers: { 'User-Agent': 'rafiqi-accessibility-app/1.0 (barcode lookup)' },
        signal: AbortSignal.timeout(10000),
      }
    );
    if (!upstream.ok && upstream.status !== 404) {
      res.status(502).json({ error: 'Product database unavailable' });
      return;
    }
    const data: any = await upstream.json().catch(() => ({}));
    if (!data || data.status !== 1 || !data.product) {
      res.status(200).json({ found: false, code });
      return;
    }
    const p = data.product;
    const s = (v: any) => (typeof v === 'string' && v.trim() ? v.trim() : null);
    res.status(200).json({
      found: true,
      code,
      name: s(p.product_name_ar) || s(p.product_name),
      brand: s(p.brands),
      quantity: s(p.quantity),
      ingredients: s(p.ingredients_text_ar) || s(p.ingredients_text),
      allergens: Array.isArray(p.allergens_tags) ? p.allergens_tags.map((a: string) => String(a).replace(/^[a-z]{2}:/, '')) : [],
      source: 'Open Food Facts',
    });
  } catch (err) {
    console.error('[product] upstream failure', err);
    res.status(502).json({ error: 'Product database unavailable' });
  }
}
