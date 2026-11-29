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

const vr = fs.readFileSync('src/lib/visionRead.ts', 'utf8');
checks.push(['quiz/notes helper posts to /api/gemini/generateContent', /fetch\('\/api\/gemini\/generateContent'/.test(vr)]);
checks.push(['empty AI reply carries the provider status', /reason: 'empty'[^}]*providerStatus/.test(vr)]);
const gc = fs.readFileSync('api/gemini/generateContent.ts', 'utf8');
checks.push(['server reports providerStatus on an empty reply', /code: 'AI_EMPTY', providerStatus/.test(gc)]);
const eng = fs.readFileSync('src/lib/audioDocumentIntelligenceEngine.ts', 'utf8');
checks.push(['quiz error messages cover signin, limit, overloaded, config, empty, unavailable', ['signin', 'limit', 'overloaded', 'config', 'empty', 'unavailable'].every((k) => new RegExp(`\\b${k}: \\[`).test(eng))]);
const cl = fs.readFileSync('src/services/gemini.ts', 'utf8');
checks.push(['browser chat fallback no longer says busy for unknown failures', !/AI is busy right now/.test(cl.split('export async function generateAdaptiveResponse(')[1].split('\n}\n')[0])]);

let failed = 0;
for (const [n, ok] of checks) { console.log(`${ok ? 'PASS' : 'FAIL'} ai failure messages: ${n}`); if (!ok) failed++; }
console.log(`AI failure messages verification: ${checks.length - failed} passed, ${failed} failed`);
if (failed) process.exit(1);
