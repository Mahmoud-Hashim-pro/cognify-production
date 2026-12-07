/**
 * Nearby Places Proxy
 * Route: GET /api/mobility/nearby?lat=..&lon=..
 *
 * Returns the names of useful nearby places (pharmacies, shops, transport,
 * hospitals...) within ~300m via the Overpass API. Authenticated + rate limited.
 */
import { applyCorsHeaders } from '../cors.js';
import { verifyRequestAuth } from '../authGuard.js';
import { checkDistributedRateLimit } from '../rateLimiter.js';

const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';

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

  const limit = await checkDistributedRateLimit(`nearby:${auth.uid}`, 10);
  if (!limit.allowed) {
    res.status(429).json({ error: 'Rate limit exceeded', resetMs: limit.resetMs });
    return;
  }

  const lat = Number(req.query?.lat);
  const lon = Number(req.query?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    res.status(400).json({ error: 'lat & lon query params are required' });
    return;
  }

  const query = `[out:json][timeout:10];(
    node(around:300,${lat},${lon})[amenity][name];
    node(around:300,${lat},${lon})[shop][name];
    node(around:300,${lat},${lon})[public_transport][name];
    node(around:300,${lat},${lon})[tourism][name];
  );out center tags 12;`;

  try {
    const upstream = await fetch(OVERPASS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'rafiqi-accessibility-app/1.0 (nearby places proxy)',
      },
      body: `data=${encodeURIComponent(query)}`,
      signal: AbortSignal.timeout(12000),
    });
    if (!upstream.ok) {
      res.status(502).json({ error: 'Places provider unavailable' });
      return;
    }
    const data: any = await upstream.json();
    const seen = new Set<string>();
    const places: string[] = [];
    const items: Array<{
      name: string;
      wheelchair: string | null;
      lat: number | null;
      lon: number | null;
      osmUrl: string | null;
    }> = [];
    for (const el of data?.elements || []) {
      const name = el?.tags?.['name:ar'] || el?.tags?.name;
      if (name && !seen.has(name)) {
        seen.add(name);
        places.push(String(name));
        const lat = typeof el.lat === 'number' ? el.lat : el?.center?.lat ?? null;
        const lon = typeof el.lon === 'number' ? el.lon : el?.center?.lon ?? null;
        const osmType = el.type === 'node' ? 'node' : el.type === 'way' ? 'way' : el.type === 'relation' ? 'relation' : null;
        items.push({
          name: String(name),
          // Only the tag OSM actually carries; null means nobody recorded it.
          wheelchair: el?.tags?.wheelchair ? String(el.tags.wheelchair) : null,
          lat,
          lon,
          osmUrl: osmType && el.id ? `https://www.openstreetmap.org/${osmType}/${el.id}` : null,
        });
        if (places.length >= 8) break;
      }
    }
    res.status(200).json({ places, items });
  } catch (err) {
    console.error('[nearby] upstream failure', err);
    res.status(502).json({ error: 'Places provider unavailable' });
  }
}
