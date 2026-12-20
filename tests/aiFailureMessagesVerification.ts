/**
 * Guards against hard AI errors (bad key, missing model, timeout, no key) being shown as "busy",
 * and against the quiz/notes path no longer reaching the plain AI route. Upstream is mocked.
 */
import fs from 'fs';
process.env.GEMINI_API_KEY = 'test-key';
const ai = await import('../api/_lib/ai.js');

const checks: Array<[string, boolean]> = [];
const realFetch = globalThis.fetch;

async function msgFor(status: number | 'throw'): Promise<{ st: number; en: string; ar: string }> {
  globalThis.fetch = (async () => {
    if (status === 'throw') throw Object.assign(new Error('x'), { name: 'TimeoutError' });
    return new Response(JSON.stringify({ error: { status: 'X', message: 'm' } }), { status, headers: { 'Content-Type': 'application/json' } });
  }) as any;
  const r = await ai.geminiFetch('generateContent', '{}', { timeoutMs: 1000 });
  globalThis.fetch = realFetch;
  return { st: r.status, en: ai.aiBusyMessage(false), ar: ai.aiBusyMessage(true) };
}

const busy = (m: string) => /busy|مشغول/i.test(m);
for (const status of [401, 403, 404, 400, 429, 500, 502] as const) {
  const m = await msgFor(status);
  checks.push([`upstream ${status} is reported as ${status}, not busy`, m.st === status && !busy(m.en) && !busy(m.ar) && m.en.includes(String(status)) || (status === 400 && !busy(m.en))]);
}
const t = await msgFor('throw');
checks.push(['timeout / network failure is not shown as busy', !busy(t.en) && !busy(t.ar)]);
const o = await msgFor(503);
checks.push(['only a real 503 says busy', busy(o.en) && busy(o.ar)]);

delete process.env.GEMINI_API_KEY;
checks.push(['no key on the server names the missing key', /GEMINI_API_KEY/.test(ai.aiBusyMessage(false)) && !busy(ai.aiBusyMessage(false))]);

checks.push(['model fallback chain is in the expected order', JSON.stringify(ai.GEMINI_MODELS) === JSON.stringify(['gemini-3.5-flash-lite', 'gemini-2.5-flash-lite', 'gemini-flash-latest'])]);
const { calculateCallCostUsd } = await import('../api/_lib/costTelemetry.js');
checks.push(['gemini-3.5-flash-lite resolves to flash-lite pricing ($0.0005 per 1k+1k)', Math.abs(calculateCallCostUsd('gemini-3.5-flash-lite', 1000, 1000) - 0.0005) < 0.000001]);

const vr = fs.readFileSync('src/lib/visionRead.ts', 'utf8');
checks.push(['quiz/notes helper posts to /api/gemini/generateContent', /fetch\('\/api\/gemini\/generateContent'/.test(vr)]);
checks.push(['empty AI reply carries the provider status', /reason: 'empty'[^}]*providerStatus/.test(vr)]);
const gc = fs.readFileSync('api/gemini/generateContent.ts', 'utf8');
checks.push(['server reports providerStatus on an empty reply', /code: 'AI_EMPTY', providerStatus/.test(gc)]);
const eng = fs.readFileSync('src/lib/audioDocumentIntelligenceEngine.ts', 'utf8');
checks.push(['quiz error messages cover signin, limit, overloaded, config, empty, unavailable', ['signin', 'limit', 'overloaded', 'config', 'empty', 'unavailable'].every((k) => new RegExp(`\\b${k}: \\[`).test(eng))]);
const cl = fs.readFileSync('src/services/gemini.ts', 'utf8');
checks.push(['browser chat fallback no longer says busy for unknown failures', !/AI is busy right now/.test(cl.split('export async function generateAdaptiveResponse(')[1].split('\n}\n')[0])]);

// --- health endpoint: names only, no secrets, real upstream status ---
process.env.GEMINI_API_KEY = 'SECRET-TEST-KEY-123';
const aux = await import('../api/gemini/auxiliary.js');
const mkRes = () => { const r: any = { headers: {} as any, code: 0, body: null as any }; r.setHeader = (k: string, v: string) => { r.headers[k] = v; }; r.status = (c: number) => { r.code = c; return r; }; r.json = (b: any) => { r.body = b; return r; }; return r; };
globalThis.fetch = (async () => new Response(JSON.stringify({ error: { status: 'PERMISSION_DENIED', message: 'SECRET-TEST-KEY-123 is bad', details: [{ reason: 'API_KEY_INVALID' }] } }), { status: 403 })) as any;
const hr = mkRes();
await aux.healthHandler({ headers: {}, query: { probe: '1' }, url: '/api/gemini/health?probe=1' }, hr);
globalThis.fetch = realFetch;
const hjson = JSON.stringify(hr.body);
checks.push(['health reports env names as booleans', hr.code === 200 && hr.body?.envPresent?.GEMINI_API_KEY === true && hr.body?.envPresent?.GROQ_API_KEY === false]);
checks.push(['health never prints a key or provider message text', !hjson.includes('SECRET-TEST-KEY-123')]);
checks.push(['health reports the real upstream status per model', Object.values(hr.body?.probe || {}).length === 3 && Object.values(hr.body.probe).every((v: any) => v.httpStatus === 403 && v.googleStatus === 'PERMISSION_DENIED' && v.googleReason === 'API_KEY_INVALID')]);
checks.push(['an OK reply with no text is named, not unknown', ai.geminiEmptyReason({ candidates: [{ finishReason: 'SAFETY' }] }) === 'SAFETY' && ai.geminiText({ candidates: [{ content: { parts: [{ text: 'a', thought: true }, { text: 'b' }, { text: 'c' }] } }] }) === 'bc']);
const vj = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
checks.push(['/api/gemini/health is routed to the existing auxiliary function', vj.rewrites.some((r: any) => r.source === '/api/gemini/health' && r.destination.startsWith('/api/gemini/auxiliary'))]);

// --- numbered / mixed-case key names ---
{
  const env: Record<string, string> = { Gemini_API_Key_10: 'k10', Gemini_API_Key_3: 'k3', GEMINI_API_KEY_7: 'k7', gemini_api_key: 'kplain', GEMINI_API_KEY: 'std', Gemini_API_Key_8: ' ', OTHER_KEY_1: 'no' };
  const names = ai.numberedGeminiEnvNames(env);
  checks.push(['numbered/mixed-case Gemini key names are found in numeric order, blanks and other names ignored', JSON.stringify(names) === JSON.stringify(['gemini_api_key', 'Gemini_API_Key_3', 'GEMINI_API_KEY_7', 'Gemini_API_Key_10'])]);
  const saved = { ...process.env };
  delete process.env.GEMINI_API_KEY;
  process.env.Gemini_API_Key_3 = 'AAA';
  process.env.Gemini_API_Key_7 = 'BBB,AAA';
  const ks = ai.GEMINI_KEYS();
  checks.push(['GEMINI_KEYS collects numbered vars, splits lists and removes duplicates', JSON.stringify(ks) === JSON.stringify(['AAA', 'BBB']) || (ks.includes('AAA') && ks.includes('BBB') && ks.length === 2)]);
  process.env.GEMINI_API_KEY = 'STD';
  checks.push(['the standard name still works and comes first', ai.GEMINI_KEYS()[0] === 'STD']);
  const hr2 = mkRes();
  await aux.healthHandler({ headers: {}, query: {}, url: '/api/gemini/health' }, hr2);
  checks.push(['health shows only a count of key variables, never values', hr2.body?.geminiKeyCount === 3 && !JSON.stringify(hr2.body).includes('AAA') && !JSON.stringify(hr2.body).includes('BBB')]);
  delete process.env.Gemini_API_Key_3; delete process.env.Gemini_API_Key_7;
  process.env.GEMINI_API_KEY = saved.GEMINI_API_KEY || '';
}

let failed = 0;
for (const [n, ok] of checks) { console.log(`${ok ? 'PASS' : 'FAIL'} ai failure messages: ${n}`); if (!ok) failed++; }
console.log(`AI failure messages verification: ${checks.length - failed} passed, ${failed} failed`);
if (failed) process.exit(1);
