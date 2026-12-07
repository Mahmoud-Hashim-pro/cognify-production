/**
 * Verification: every consolidated proxy handler answers its requests.
 *
 * api/_lib/proxy/weather.ts and the four api/_lib/mobility handlers called the
 * CORS guard the wrong way round (api/_lib/proxy/page.ts had the same bug and
 * is fixed and covered in its own change):
 * `if (applyCorsHeaders(req, res)) return;`. applyCorsHeaders returns TRUE when
 * a request may proceed (it answers preflight itself and writes the 403 for a
 * rejected origin, returning false in those two cases), so each handler
 * returned before writing any response. The serverless function then never
 * answered, Vercel killed it at its 60s limit with FUNCTION_INVOCATION_TIMEOUT,
 * and the feature was dead: weather and the whole mobility group (directions,
 * geocode, nearby, product) never returned anything.
 *
 * These checks call the real handlers with a mocked req/res and assert that a
 * response is written. They fail on the inverted guard and pass on the fix.
 */

process.env.ALLOW_TEST_AUTH = 'true';

import weatherHandler from '../api/_lib/proxy/weather.js';
import directionsHandler from '../api/_lib/mobility/directions.js';
import geocodeHandler from '../api/_lib/mobility/geocode.js';
import nearbyHandler from '../api/_lib/mobility/nearby.js';
import productHandler from '../api/_lib/mobility/product.js';

interface Call { code: number; body: any; wrote: boolean }

function makeRes(): { res: any; read: () => Call } {
  let code = 0;
  let body: any = null;
  let wrote = false;
  const settle = (c: number) => {
    code = c;
    return {
      json: (b: any) => { body = b; wrote = true; return b; },
      end: () => { wrote = true; },
    };
  };
  const res: any = {
    setHeader: () => {},
    status: settle,
    json: (b: any) => { body = b; wrote = true; return b; },
    end: () => { wrote = true; },
  };
  return { res, read: () => ({ code, body, wrote }) };
}

async function call(handler: any, req: any): Promise<Call> {
  const r = makeRes();
  await handler(req, r.res);
  return r.read();
}

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) { console.log(`  [PASS] ${name}`); passed++; }
  else { console.error(`  [FAIL] ${name}${detail ? ` — ${detail}` : ''}`); failed++; }
}

const cases: { name: string; handler: any; req: any }[] = [
  { name: 'weather', handler: weatherHandler, req: { method: 'GET', headers: {}, query: { lat: '30.04', lon: '31.24' } } },
  { name: 'mobility directions', handler: directionsHandler, req: { method: 'GET', headers: {}, query: { from: '30.04,31.24', to: '30.05,31.25' } } },
  { name: 'mobility geocode', handler: geocodeHandler, req: { method: 'GET', headers: {}, query: { q: 'Cairo' } } },
  { name: 'mobility nearby', handler: nearbyHandler, req: { method: 'GET', headers: {}, query: { lat: '30.04', lon: '31.24' } } },
  { name: 'mobility product', handler: productHandler, req: { method: 'GET', headers: {}, query: { action: 'product', code: '6221031001234' } } },
];

async function main() {
  console.log('\n====================================================================');
  console.log('🛡️ PROXY CORS GUARD VERIFICATION (every handler must answer)');
  console.log('====================================================================');

  for (const c of cases) {
    const out = await call(c.handler, c.req);
    check(`${c.name} writes a response to an unauthenticated request`, out.wrote, `nothing was written (code ${out.code})`);
    check(`${c.name} answers 401 without a token`, out.code === 401, `got ${out.code}`);
  }

  for (const c of cases) {
    const out = await call(c.handler, { ...c.req, headers: { origin: 'https://attacker.example' } });
    check(`${c.name} rejects a foreign origin with 403`, out.code === 403, `got ${out.code}`);
  }

  for (const c of cases) {
    const out = await call(c.handler, { method: 'OPTIONS', headers: {}, query: c.req.query });
    check(`${c.name} answers a preflight with 204`, out.code === 204, `got ${out.code}`);
  }

  console.log(`\nProxy CORS guard: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

main();
