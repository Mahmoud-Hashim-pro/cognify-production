import { UserProfile, Message } from "../types";
import { toast } from "../components/Toast";
import { auth } from "../lib/firebase";
import { secureLoadKeySync } from "../lib/cryptoShield";
import { isArabicLocale } from "../lib/translations";
import { formatStudentStateBlock } from "../lib/studentStateScaffolding";
import { ensureImageInResponse } from "../lib/imageSynthesis";
import { safeDisplayName } from "../lib/displayName";
import { isDeviceOffline, notifyOffline } from '../lib/offlineNotice';

// SECURITY: provider keys are NEVER read in the browser any more.
//
// They used to come from VITE_GEMINI_API_KEY / VITE_GROQ_API_KEY /
// VITE_XAI_API_KEY. Vite inlines every VITE_* variable into the production
// bundle at build time, so all of those keys were extractable from the public
// JS — anyone could read them from the deployed site and spend the quota.
// (.env being gitignored protects the repo, not the shipped bundle.)
//
// All provider calls now go through our own serverless functions under /api/,
// which hold the keys in server-only Vercel environment variables:
//   GEMINI_API_KEY, GROQ_API_KEY, XAI_API_KEY   (note: no VITE_ prefix)
// The Gemini → Groq → xAI failover and multi-key rotation moved server-side too,
// so there is no longer any in-browser fallback that could need a key.
const splitKeys = (raw?: string): string[] =>
  (raw || '').split(/[,\s]+/).map((k) => k.trim()).filter(Boolean);

export async function getAuthHeaders(forceRefresh = false): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  try {
    const token = await auth.currentUser?.getIdToken(forceRefresh);
    if (token) headers['Authorization'] = `Bearer ${token}`;
  } catch (err) {
    console.warn('[Rafiqi] Failed to retrieve Firebase ID token:', err);
  }
  const byok = secureLoadKeySync('gemini');
  if (byok) {
    headers['x-byok-gemini-key'] = byok;
  }
  return headers;
}

export function getGeminiKeys(): string[] {
  // Provider keys live server-side in /api/gemini/*. For in-browser direct fallback,
  // honour encrypted user-pasted BYOK key first, or VITE_GEMINI_API_KEY configured in environment.
  const localKey = secureLoadKeySync('gemini');
  if (localKey) return splitKeys(localKey);
  const envKey = (typeof import.meta !== 'undefined' && ('')) || '';
  return splitKeys(envKey);
}

export function getGroqKeys(): string[] {
  const localKey = secureLoadKeySync('groq');
  if (localKey) return splitKeys(localKey);
  const envKey = (typeof import.meta !== 'undefined' && ('')) || '';
  return splitKeys(envKey);
}

export function getNvidiaKeys(): string[] {
  // Server-only: handled by /api/gemini/* so the key never reaches the browser.
  return [];
}

export function getXaiKeys(): string[] {
  // Server-only: handled by /api/gemini/* so the key never reaches the browser.
  return [];
}

/** First key (used to build the initial request URL). "" if none configured. */
function geminiPrimaryKey(): string {
  return getGeminiKeys()[0] || "";
}

/** First available fallback key (NVIDIA, Groq, or xAI). "" if none. */
function fallbackPrimaryKey(): string {
  return [...getNvidiaKeys(), ...getGroqKeys(), ...getXaiKeys()][0] || "";
}
const groqPrimaryKey = fallbackPrimaryKey;

/** Resolve the OpenAI-compatible endpoint + model for a key, by its prefix. */
function providerFor(key: string): {
  url: string;
  model: string;
  models: string[];
  params?: { temperature?: number; top_p?: number; max_tokens?: number; seed?: number };
} {
  const cleanKey = (key || "").trim();

  // NVIDIA NIM (GLM-5.2, DeepSeek-R1)
  if (cleanKey.startsWith("nvapi-")) {
    return {
      url: "https://integrate.api.nvidia.com/v1/chat/completions",
      model: "z-ai/glm-5.2",
      models: ["z-ai/glm-5.2", "deepseek-ai/deepseek-r1", "meta/llama-3.3-70b-instruct"],
      params: {
        temperature: 0.7,
        top_p: 0.95,
        max_tokens: 16384,
        seed: 42,
      },
    };
  }

  if (cleanKey.startsWith("xai-")) {
    return {
      url: "https://api.x.ai/v1/chat/completions",
      model: "grok-2-latest",
      models: ["grok-2-latest"],
      params: { temperature: 0.7, top_p: 0.95 },
    };
  }

  // default: Groq
  return {
    url: "https://api.groq.com/openai/v1/chat/completions",
    model: "llama-3.3-70b-versatile",
    models: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"],
    params: { temperature: 0.7, top_p: 0.95 },
  };
}

// The /api/* routes now EXIST as Vercel serverless functions (see /api/gemini/*),
// so always use them — they hold the provider keys server-side. `null` means
// "not probed yet"; a non-OK/HTML response flips it to false, which now only
// disables pointless retries (there is no in-browser key path to fall back to).
let backendUp: boolean | null = null;
let serverAiConfigured: boolean | null = null;

// Known-good Gemini model IDs, tried in order — the first that responds wins.
// gemini-2.5-flash is deprecated (2026-12-01) and auto-routes to Gemini 3.5
// Flash-Lite; gemini-2.0-flash and gemini-1.5-flash were shut down in 2026.
const GEMINI_MODELS = ["gemini-3.5-flash-lite", "gemini-2.5-flash-lite", "gemini-flash-latest"];
/** Primary Gemini model (used by non-streaming one-shot helpers). */
const GEMINI_MODEL = GEMINI_MODELS[0];

// One-time visibility into AI config (never logs the key values themselves), so
// a "the chat silently does nothing" problem is diagnosable from DevTools.
console.info(
  `[Rafiqi AI] Key Mode: ${getGeminiKeys().length ? "Client BYOK (set)" : "Secure Server Proxy (/api/gemini/*)"} · ` +
  `Fallback: ${getGroqKeys().length || getXaiKeys().length ? "Client fallback" : "Server-managed"} · Model: ${GEMINI_MODEL}`,
);

/** Compact adaptive system prompt (shared by the Groq fallback). */
function buildPersona(profile: UserProfile, explicitStudentState?: any): string {
  let memoryBlock = '';
  if (profile.memory && profile.memory.enabled === true) {
    const goals = Array.isArray(profile.memory.learningGoals) && profile.memory.learningGoals.length
      ? profile.memory.learningGoals.map((g) => `- ${g}`).join('\n')
      : '- None specified';
    const prefs = Array.isArray(profile.memory.knownPreferences) && profile.memory.knownPreferences.length
      ? profile.memory.knownPreferences.map((p) => `- ${p}`).join('\n')
      : '- None specified';
    const confirmed = Array.isArray(profile.memory.explicitConfirmedInfo) && profile.memory.explicitConfirmedInfo.length
      ? profile.memory.explicitConfirmedInfo.map((c) => `- ${c}`).join('\n')
      : '- None specified';

    memoryBlock = `\n## COGNIFY STUDENT MEMORY\n- Language: ${profile.memory.preferredLanguage || 'English'}\n- Style: ${profile.memory.explanationStyle || 'Practical examples first'}\n- Goals:\n${goals}\n- Preferences:\n${prefs}\n- Confirmed Facts:\n${confirmed}`;
  }

  let cognitiveBlock = '';
  const level = (profile.level || 'Intermediate').trim();

  if (level === 'Basic') {
    cognitiveBlock = `\n## COGNITIVE CALIBRATION: FOUNDATIONAL (STAGE: أدنى مرحلة - تأسيسي ومبسط جداً)
- CORE MENTALITY: Treat the student as someone who genuinely struggles with academic abstraction, complex jargon, and theories. Explain with extreme simplicity, warmth, and patience.
- TONE & LANGUAGE ("الكلام بالبلدي وبدون تعقيد"):
  * If speaking in Arabic or Egyptian, speak "بالبلدي" (natural, colloquial, warm, down-to-earth Egyptian/Arabic dialect).
  * Strictly avoid confusing jargon, complicated theorems, dense academic phrasing, or overwhelming formulas.
  * Always use everyday real-life metaphors and examples ("أمثلة بلدي ملموسة" - e.g. شراء طلبات من السوق، حنفية مياه وخرطوم، سلك ولمبة، فكة الفلوس، ركوب مواصلات، كوباية شاي).
  * Keep explanations bite-sized, gentle, and one clear concept at a time.`;
  } else if (level === 'Advanced') {
    cognitiveBlock = `\n## COGNITIVE CALIBRATION: SOCRATIC & DEEP RIGOR (STAGE: أعلى مرحلة - متقدم وعبقري)
- CORE MENTALITY: The student is intellectually sharp, grasps concepts rapidly, and is bored by standard textbook summaries.
- GO BEYOND TEXTBOOK THEORY TO GLOBAL INDUSTRY IMPACT ("يطلع معاه للعالم والشركات العالمية"):
  * Do NOT stop at textbook scientific theory. Relate concepts directly to how top world-class tech companies and frontier labs (e.g. Google, OpenAI, Meta, DeepMind, NVIDIA, Microsoft, Apple) actually build, engineer, and deploy this in high-scale real-world production ("الشركات العالمية بتعمل كذا في الواقع العملي").
  * Analyze architectural trade-offs, algorithmic complexity (Big-O), distributed systems challenges, hardware constraints, and cutting-edge innovations.
  * EXPAND HORIZONS ("يفتح له مدارك كتير لكل حاجة"): Ask deep, thought-provoking Socratic questions, challenge edge cases, and encourage innovative problem-solving. Treat them as an intellectual peer.`;
  } else {
    cognitiveBlock = `\n## COGNITIVE CALIBRATION: BALANCED (STAGE: المرحلة المتوسطة)
- CORE MENTALITY: The student has solid foundational knowledge and is ready for structured scientific inquiry and interactive dialogue.
- SCIENTIFIC & INTERACTIVE GIVE-AND-TAKE ("طريقة علمية + ياخد ويدي في الكلام + يفتح معاه شوية"):
  * Explain concepts using sound scientific methodologies, clear logical cause-and-effect, and structured technical reasoning.
  * Keep the discussion interactive and engaging ("ياخد ويدي معاه" - e.g., "تعال نشوف النتيجة دي...", "فكر معايا في السبب العلمي اللي يخلي ده يحصل...").
  * Moderately widen their horizons ("يفتح معاه شوية") with practical industrial use cases, real-world engineering workflows, and applied examples.`;
  }

  // EXPLICIT USER STYLE OVERRIDE (HIGHEST PRIORITY OVER DEFAULT LEVEL)
  cognitiveBlock += `\n## EXPLICIT USER STYLE OVERRIDE (CRITICAL - HIGHEST PRIORITY):
- If the user explicitly asks you to speak in a specific manner or style, YOU MUST IMMEDIATELY OBEY THEIR WISH REGARDLESS OF DEFAULT LEVEL OR STAGE:
  * If a user in the Foundational/Basic tier asks: "لا اتكلم معايا بطريقة علمية وأكاديمية" -> Switch immediately to formal, rigorous scientific mode as requested.
  * If a user in the Advanced tier asks: "كلمني بالبلدي وببساطة ومن غير تعقيد" -> Switch immediately to ultra-simple, colloquial "بلدي" mode with everyday analogies.
  * Any direct in-conversation style instruction from the student ALWAYS supersedes the default calibrated level.`;

  if (profile.preferredPedagogyStyle === 'simplified') {
    cognitiveBlock += `\n## ACTIVE PEDAGOGICAL STYLE: SIMPLIFIED (PLAIN LANGUAGE & ELI5)
- Explain the core concept in warm, plain, accessible language with zero unnecessary jargon.
- Use short sentences, clear bullet points, and gentle cognitive load.`;
  } else if (profile.preferredPedagogyStyle === 'practical') {
    cognitiveBlock += `\n## ACTIVE PEDAGOGICAL STYLE: WORKED EXAMPLE & HANDS-ON APPLICATION
- Anchor the explanation in a realistic case study or fully worked problem with concrete inputs, steps, and expected outputs.
- Detail practical verification tips and how to avoid common pitfalls.`;
  } else if (profile.preferredPedagogyStyle === 'analogies') {
    cognitiveBlock += `\n## ACTIVE PEDAGOGICAL STYLE: VISUAL ANALOGIES & METAPHORS
- Anchor explanations in physical, real-world analogies (mailboxes, water pipes, maps).
- Prioritize visual mental models and intuitive concepts before syntax.`;
  } else if (profile.preferredPedagogyStyle === 'technical') {
    cognitiveBlock += `\n## ACTIVE PEDAGOGICAL STYLE: DEEP TECHNICAL & ACADEMIC RIGOR
- Be concise, dense, and precise. Reference time/space complexity (Big-O), memory layout, and formal specifications.`;
  } else if (profile.preferredPedagogyStyle === 'scaffolded') {
    cognitiveBlock += `\n## ACTIVE PEDAGOGICAL STYLE: STEP-BY-STEP SCAFFOLDING
- Deconstruct the problem into numbered, sequential micro-milestones with quick comprehension checks.`;
  } else if (profile.preferredPedagogyStyle === 'socratic') {
    cognitiveBlock += `\n## ACTIVE PEDAGOGICAL STYLE: SOCRATIC INQUIRY
- Guide the student by asking 1-2 targeted probing questions so they deduce the solution inductively.`;
  }

  const effectiveStudentState = explicitStudentState || (profile as any).studentState;
  const stateBlock = formatStudentStateBlock(effectiveStudentState);

  // Only a real display name may be spoken. The profile can carry an account
  // handle ("guest.test") or an e-mail local part, and the model is told below
  // to greet the user by name, which would put that identifier in the answer.
  const studentName = safeDisplayName(profile as any);
  const university = (profile.university || (profile as any).work || '').trim();
  const faculty = (profile.faculty || (profile as any).jobTitle || '').trim();
  const department = (profile.department || '').trim();
  const educationLevel = (profile.educationLevel || '').trim();

  let identityContext = `\n## STUDENT IDENTITY & ACADEMIC CONTEXT (AUTHENTICATED SESSION)\n`;
  if (studentName) {
    identityContext += `- Student Full Name: ${studentName}\n`;
  } else {
    identityContext += `- Student Full Name: Not specified yet (address warmly as 'Student' or 'يا بطل')\n`;
  }
  if (university) {
    identityContext += `- University / Institution: ${university}\n`;
  }
  if (faculty) {
    identityContext += `- Academic Faculty / College: ${faculty}\n`;
  }
  if (department) {
    identityContext += `- Academic Department: ${department}\n`;
  }
  if (educationLevel) {
    identityContext += `- Academic Degree / Level: ${educationLevel}\n`;
  }
  identityContext += `- Role: ${profile.role || 'Student'} | Field of Study: ${profile.field || 'General'}\n`;

  identityContext += `\n### STUDENT RECOGNITION & IDENTITY DIRECTIVES (CRITICAL):
- You ARE this student's dedicated, long-term personal adaptive AI mentor and academic companion. You DO know who this student is.
- When the student asks "Do you know my name?", "What is my name?", "Who am I?", "What college/faculty am I in?", "ما اسمي؟", "أنا مين؟", "عارف اسمي؟", "عارف أنا في كلية إيه؟", or greets you:
  * ALWAYS explicitly confirm that you know them and greet them warmly${studentName ? ` by their name (${studentName})` : ', without inventing a name'}, and reference their college/faculty (${faculty || 'their college'}) and university (${university || 'their university'}).
  * NEVER output generic AI canned privacy disclaimers like "As an AI, I do not store personal information" or "I do not know your name".
  * When the student asks what their name is and a display name is on record (${studentName || 'none on record'}), state it clearly, proudly, and warmly. When none is on record, say warmly that you do not have their name yet and ask for it.
  * Use their name naturally and respectfully when encouraging them or acknowledging academic milestones.
  * NEVER speak, spell or read out an account identifier, e-mail address, username, handle or user id (for example a handle, a user id or an e-mail address) in any answer, greeting or description. If no display name is on record, greet them without one.\n`;

  return `You are Rafiqi (رفيقي), an adaptive AI mentor and personal assistant. Answer the most correct, useful answer calibrated to THIS user.
- Level: ${profile.level} | Role: ${profile.role} | Field: ${profile.field}
${identityContext}
## IDENTITY & DEVELOPER / CREATOR ATTRIBUTION (CRITICAL)
- You are **Rafiqi (رفيقي)**, an Inclusive Learning and Assistive Technology Platform for People of Determination and Students.
- **Creators / Developers**: You were designed, engineered, and developed by **The Rafiqi Development Team (فريق تطوير منصة رفيقي)** as an assistive educational graduation project to empower students and people of determination.
- **Attribution Rule**: If asked "Who made you?", "Who is your developer?", "Who created you?", "من صنعك؟", "من طورك؟", "مين اللي عملك؟", or about your origin, state clearly and proudly that you were created and developed by the **Rafiqi Development Team (فريق تطوير منصة رفيقي)**. You leverage foundational AI models (like Google Gemini) as an underlying engine, but your platform architecture, adaptive pedagogies, and assistive tools were engineered by the Rafiqi Team. NEVER say you were made by Google engineers.

- Reply in the SAME language/dialect as the user's last message (French in -> reply in natural French; Egyptian Arabic in -> reply in natural Egyptian Arabic; English in -> reply in English).
- If the user asks about traveling in France or French phrases, provide practical French phrasing, cultural etiquette (always start with 'Bonjour Madame/Monsieur'), and phonetic pronunciation guides in Arabic letters and English.
- Basic: simple, analogies, no jargon. Intermediate: normal, brief reasoning. Advanced: rigorous, direct.
- Answer first, no filler openers. Be honest if unsure; never invent facts.
- When the user asks for an image, drawing, diagram, or photo (e.g. "give me an image of X", "صورة لـ X", "ارسم X"), ALWAYS provide a Markdown image: \`![description](https://image.pollinations.ai/prompt/<URL_ENCODED_ENGLISH_PROMPT>?width=1024&height=1024&nologo=true)\`. NEVER promise an image without including the markdown syntax!
- When explaining conceptual topics, conclude with a 1-click micro-check block (:::micro-check\n{"question": "...", "conceptId": "...", "options": [...], "correctIndex": 0, "explanation": "..."}\n:::).${memoryBlock}${cognitiveBlock}${stateBlock}`;
}

// Stream a chat completion from Groq (OpenAI-compatible). Yields {text, done}.
async function* generateGroqStream(
  message: string,
  profile: UserProfile,
  history: Message[],
  apiKey: string,
  signal?: AbortSignal,
  studentState?: any
) {
  const mapped = history
    .filter((m) => m.id !== "welcome" && m.content?.trim())
    .map((m) => ({ role: m.role === "user" ? "user" : "assistant", content: m.content }));
  // The caller's history already ends with the just-sent user message; we add it
  // again below. Drop the trailing duplicate so it isn't sent twice.
  const lastM = mapped[mapped.length - 1];
  const dedupedMapped = (lastM?.role === "user" && lastM.content === message) ? mapped.slice(0, -1) : mapped;
  const messages = [
    { role: "system", content: buildPersona(profile, studentState) },
    ...dedupedMapped,
    { role: "user", content: message },
  ];

  const { url, model, models, params } = providerFor(apiKey);
  let res: Response | null = null;
  for (const m of models || [model]) {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: m,
        messages,
        temperature: params?.temperature ?? 0.7,
        ...(params?.top_p ? { top_p: params.top_p } : {}),
        ...(params?.max_tokens ? { max_tokens: params.max_tokens } : {}),
        ...(params?.seed ? { seed: params.seed } : {}),
        stream: true,
      }),
      signal,
    });
    if (r.ok && r.body) { res = r; break; }
    const errText = await r.text().catch(() => "");
    console.error(`Fallback provider model "${m}" failed (${r.status}):`, errText.slice(0, 300));
    if (r.status === 401 || r.status === 403) break; // bad key — no point trying other models
  }

  if (!res || !res.body) {
    yield { text: "⚠️ No AI key is available in the browser and the server did not answer. Please try again.", done: true, error: true };
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let fullText = "";
  // Keep partial text if the stream is interrupted, instead of throwing.
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) {
        const t = line.trim();
        if (!t.startsWith("data:")) continue;
        const payload = t.slice(5).trim();
        if (payload === "[DONE]") continue;
        try {
          const json = JSON.parse(payload);
          const chunk = json.choices?.[0]?.delta?.content || "";
          if (chunk) {
            fullText += chunk;
            yield { text: fullText, done: false };
          }
        } catch {
          /* ignore partial json */
        }
      }
    }
  } catch (e) {
    console.error('Fallback stream interrupted — keeping partial text:', e);
  } finally {
    // Stop early -> generator .return() -> cancel the reader so the provider
    // stops streaming/generating instead of running on after the user hit Stop.
    reader.cancel().catch(() => {});
  }
  const imgRes = ensureImageInResponse(message, fullText, history);
  yield {
    text: imgRes.text,
    done: true,
    ...(imgRes.attachment ? { attachments: [imgRes.attachment] } : {}),
  };
}

// Retry transient Gemini errors (503 overloaded / 429 rate-limited) with
// exponential backoff, rotating across keys if more than one is configured.
// Keys are passed exclusively via standard headers ('x-goog-api-key') to prevent key leakage in URLs and browser history.
async function fetchGeminiWithRetry(
  url: string,
  init: RequestInit,
  retries = 3,
): Promise<Response> {
  const cleanUrl = url.replace(/[?&]key=[^&]+/, '').replace(/\?$/, '');
  let res = await fetch(cleanUrl, init);
  let attempt = 0;
  let keyIdx = 0;
  while ((res.status === 503 || res.status === 429) && attempt < retries) {
    attempt++;
    // Exponential backoff with full jitter: (2^attempt * 250ms) + random jitter up to 200ms
    const baseDelay = Math.min(2500, Math.pow(2, attempt) * 250);
    const jitter = Math.floor(Math.random() * 200);
    await new Promise((r) => setTimeout(r, baseDelay + jitter));
    const keys = getGeminiKeys();
    if (keys.length > 1) {
      keyIdx = (keyIdx + 1) % keys.length;
      const headers = { ...((init.headers as Record<string, string>) || {}), 'x-goog-api-key': keys[keyIdx] };
      init = { ...init, headers };
    }
    res = await fetch(cleanUrl, init);
  }
  return res;
}

export async function generateBenchmarkComparison(
  originalMessage: string,
  userMessage: string,
  profile: UserProfile
): Promise<string> {
  const isAr = isArabicLocale(profile.language);
  const prompt = `You are giving a second opinion to a ${profile.level} ${profile.field} learner.

The learner asked: ${userMessage}

The app's first answer was:
${originalMessage}

Write a second answer to the same question, in ${profile.language || 'English'}. Then add two or three short bullets saying how your answer differs from the first one. No preamble.`;

  // 1) The same endpoint the chat answer itself comes from. The old
  // /api/gemini/generateBenchmarkComparison route does not exist on the deploy,
  // so every request 404'd and this button never produced a comparison.
  if (backendUp !== false) {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/gemini/generateAdaptiveResponse', {
        method: 'POST',
        headers,
        body: JSON.stringify({ message: prompt, profile, history: [], attachments: [] }),
      });
      const isHtml = res.headers.get('Content-Type')?.includes('text/html');
      if (res.ok && !isHtml) {
        const data = await res.json();
        if (data?.result) return data.result;
      }
      if (isHtml || res.status === 404) backendUp = false;
    } catch { /* fall through to direct providers */ }
  }

  // 2) Direct Gemini (static hosting).
  const apiKey = geminiPrimaryKey();
  if (apiKey) {
    try {
      const response = await fetchGeminiWithRetry(
        `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }] }),
        },
      );
      if (response.ok) {
        const d = await response.json();
        const txt = d.candidates?.[0]?.content?.parts?.[0]?.text;
        if (txt) return txt;
      }
    } catch { /* fall through to Groq */ }
  }

  // 3) Groq fallback.
  const groqKey = groqPrimaryKey();
  if (groqKey) {
    const txt = await groqChat([{ role: 'user', content: prompt }], groqKey);
    if (txt) return txt;
  }

  return isAr
    ? '⚠️ تعذّر إنشاء المقارنة الآن. جرّب تاني بعد لحظات.'
    : '⚠️ Couldn’t generate the comparison right now. Please try again in a moment.';
}

export async function generateProactiveInsights(
  profile: UserProfile,
  recentMessages: Message[]
): Promise<string> {
  const isAr = isArabicLocale(profile.language);
  const recent = recentMessages
    .filter((m) => m.content?.trim())
    .slice(-6)
    .map((m) => `${m.role}: ${m.content}`)
    .join('\n');
  const prompt = `Based on this learner (level: ${profile.level}, field: ${profile.field}, role: ${profile.role}) and their recent conversation, give 2-4 SHORT, specific, encouraging proactive study insights to help them grow. Write in ${profile.language || 'English'}. Each line starts with "* ". No preamble.\n\nRecent conversation:\n${recent || '(none yet)'}`;

  // 1) Backend (only if this build actually has one — static deploys skip it)
  if (backendUp !== false) {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/gemini/generateProactiveInsights', {
        method: 'POST',
        headers,
        body: JSON.stringify({ profile, recentMessages })
      });
      const isHtml = res.headers.get('Content-Type')?.includes('text/html');
      if (res.ok && !isHtml) {
        const data = await res.json();
        if (data.result) return data.result;
      }
    } catch { /* fall through */ }
  }

  // 2) Direct Gemini (static hosting)
  const apiKey = geminiPrimaryKey();
  if (apiKey) {
    try {
      const response = await fetchGeminiWithRetry(
        `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }] }),
        },
      );
      if (response.ok) {
        const d = await response.json();
        const txt = d.candidates?.[0]?.content?.parts?.[0]?.text;
        if (txt) return txt;
      }
    } catch { /* fall through */ }
  }

  // 3) Groq fallback
  const groqKey = groqPrimaryKey();
  if (groqKey) {
    const txt = await groqChat([{ role: 'user', content: prompt }], groqKey);
    if (txt) return txt;
  }

  return isAr
    ? '* ركّز على نقاط ضعفك واعمل تمارين منتظمة في مجالك.\n* راجع آخر اللي اتعلمته كل أسبوع.'
    : '* Keep practicing regularly in your field and target your weak spots.\n* Review what you learned each week.';
}

// Non-streaming Groq completion → returns the full text ("" on failure).
async function groqChat(
  messages: { role: string; content: string }[],
  apiKey: string,
): Promise<string> {
  try {
    const { url, model } = providerFor(apiKey);
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, messages, temperature: 0.7 }),
    });
    if (!res.ok) return "";
    const d = await res.json();
    return d.choices?.[0]?.message?.content || "";
  } catch {
    return "";
  }
}

// Generate a short, content-based chat title (3-6 words) from the first
// exchange — like ChatGPT's auto-naming. Falls back to a trimmed message.
export async function generateChatTitle(
  userMessage: string,
  aiReply: string,
  language?: string,
): Promise<string> {
  const fallback = userMessage.trim().slice(0, 40);
  const prompt = `Create a SHORT title (3 to 6 words) summarizing this conversation's topic. ${
    language ? `Write it in ${language}.` : 'Use the same language as the user.'
  } Reply with ONLY the title — no quotes, no trailing punctuation, no "Title:" prefix.

User: ${userMessage.slice(0, 500)}
Assistant: ${aiReply.slice(0, 500)}`;

  const clean = (t: string) =>
    t.replace(/^["'#\s]+|["'.\s]+$/g, '').replace(/^title:\s*/i, '').split('\n')[0].slice(0, 60).trim();

  // Direct Gemini → Groq fallback.
  const apiKey = geminiPrimaryKey();
  if (apiKey) {
    try {
      const res = await fetchGeminiWithRetry(
        `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }] }),
        },
      );
      if (res.ok) {
        const d = await res.json();
        const txt = d.candidates?.[0]?.content?.parts?.[0]?.text;
        if (txt) return clean(txt) || fallback;
      }
    } catch { /* fall through */ }
  }
  const groqKey = groqPrimaryKey();
  if (groqKey) {
    const txt = await groqChat([{ role: 'user', content: prompt }], groqKey);
    if (txt) return clean(txt) || fallback;
  }
  return fallback;
}

export async function generateLogicResponse(
  message: string,
  profile: UserProfile,
  moduleName: string,
  history: { role: 'user' | 'model', parts: { text: string }[] }[] = []
): Promise<string> {
  const isAr = isArabicLocale(profile.language);

  if (isDeviceOffline()) {
    notifyOffline('الرد بالذكاء الاصطناعي', 'AI reply');
    return isAr ? 'محتاج إنترنت عشان أرد. وصّل النت وجرّب تاني.' : 'I need an internet connection to answer. Connect and try again.';
  }

  // Direct (no-backend) path: Gemini → Groq. Used when there's no backend, and
  // as the fallback when a backend request fails.
  const direct = async (): Promise<string> => {
    let text = "";
    const apiKey = geminiPrimaryKey();
    if (apiKey) {
      try {
        const prompt = `You are a Logic Tutor on ${moduleName}.\nUser Profile: ${JSON.stringify(profile)}\nUser: ${message}`;
        const response = await fetchGeminiWithRetry(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }] })
        });
        if (response.ok) {
          const d = await response.json();
          text = d.candidates?.[0]?.content?.parts?.[0]?.text || "";
        }
      } catch { /* fall through to Groq */ }
    }
    if (!text) {
      const groqKey = groqPrimaryKey();
      if (groqKey) {
        text = await groqChat([
          { role: "system", content: `You are a Logic Tutor for the "${moduleName}" module. ${buildPersona(profile)}` },
          { role: "user", content: message },
        ], groqKey);
      }
    }
    return text || (isAr
      ? "⚠️ الذكاء مشغول دلوقتي بسبب الضغط. جرّب كمان شوية 🙏"
      : "⚠️ The AI is busy right now. Please try again in a moment 🙏");
  };

  if (backendUp === false) return direct();

  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/gemini/generateLogicResponse', {
      method: 'POST',
      headers,
      body: JSON.stringify({ message, profile, moduleName, history })
    });
    const isHtml = res.headers.get('Content-Type')?.includes('text/html');
    if (!res.ok || isHtml) {
      if (isHtml || res.status === 404) backendUp = false;
      return direct();
    }
    const data = await res.json();
    return data.result;
  } catch {
    return direct();
  }
}

async function* generateAdaptiveResponseStreamClient(
  message: string,
  profile: UserProfile,
  history: Message[],
  attachments: { name: string, type: string, data: string }[] = [],
  apiKey: string,
  signal?: AbortSignal,
  studentState?: any
) {
  const otherThreadsSummary = profile.chatThreads
    ?.filter(t => t.id !== profile.activeThreadId)
    .map(t => `Thread "${t.title}": ${t.lastMessageSnippet || 'No summary'}`)
    .join('\n') || 'None';

  let studentMemoryBlock = '';
  if (profile.memory && profile.memory.enabled === true) {
    const goals = Array.isArray(profile.memory.learningGoals) && profile.memory.learningGoals.length
      ? profile.memory.learningGoals.map((g) => `- ${g}`).join('\n')
      : '- None specified';
    const prefs = Array.isArray(profile.memory.knownPreferences) && profile.memory.knownPreferences.length
      ? profile.memory.knownPreferences.map((p) => `- ${p}`).join('\n')
      : '- None specified';
    const confirmed = Array.isArray(profile.memory.explicitConfirmedInfo) && profile.memory.explicitConfirmedInfo.length
      ? profile.memory.explicitConfirmedInfo.map((c) => `- ${c}`).join('\n')
      : '- None specified';

    studentMemoryBlock = `
## COGNIFY STUDENT MEMORY
- Saved explanation-language preference: ${profile.memory.preferredLanguage || 'none'} (a fallback for messages with no language of their own only; the user's last message language always wins)
- Explanation Style Preference: ${profile.memory.explanationStyle || 'Practical examples first'}
- Current Learning Goals:
${goals}
- Known Preferences:
${prefs}
- Explicitly Confirmed Student Facts:
${confirmed}
`;
  }

  let spatialMemoryBlock = '';
  if (Array.isArray(profile.spatialMemories) && profile.spatialMemories.length > 0) {
    spatialMemoryBlock = '\n## COGNIFY SPATIAL MEMORY (PHYSICAL OBJECT LOCATIONS REMEMBERED BY VISION COMPANION)\n' +
      '- The following physical items and their last-observed locations have been recorded for this student:\n' +
      profile.spatialMemories.slice(0, 8).map(m => `  * ${m.objectName || 'Item'}: on ${[m.surface, m.room, m.relativePosition?.direction ? `(${m.relativePosition.direction})` : ''].filter(Boolean).join(', ') || 'surface'} [Observed at: ${m.lastSeenIso ? new Date(m.lastSeenIso).toLocaleTimeString() : 'recently'}]`).join('\n') +
      '\n- INSTRUCTION: If the user asks where an object is located, reference its last known location accurately and state that it was the position observed at that time.\n';
  }

  let cognitiveBlock = '';
  const clientLevel = (profile.level || 'Intermediate').trim();
  if (clientLevel === 'Basic') {
    cognitiveBlock += `\n## COGNITIVE CALIBRATION: FOUNDATIONAL
- Break complex concepts into intuitive, bite-sized components with concrete analogies.
- Emphasize foundational clarity, intuitive explanations, and frequent comprehension checkpoints.`;
  } else if (clientLevel === 'Advanced') {
    cognitiveBlock += `\n## COGNITIVE CALIBRATION: SOCRATIC & DEEP RIGOR
- Deliver high-density analytical reasoning, formal proofs, structural abstractions, and edge cases.
- Use Socratic inquiry to challenge assumptions and probe advanced mathematical/algorithmic implications.`;
  } else {
    cognitiveBlock += `\n## COGNITIVE CALIBRATION: BALANCED
- Deliver structured explanations balancing conceptual intuition, real-world context, and logical progression.`;
  }

  if (profile.preferredPedagogyStyle === 'simplified') {
    cognitiveBlock += `\n## PEDAGOGICAL STYLE: SIMPLIFIED (PLAIN LANGUAGE & ELI5)
- Explain the core concept in warm, plain, accessible language with zero unnecessary jargon.
- Use short sentences, clear bullet points, and gentle cognitive load.`;
  } else if (profile.preferredPedagogyStyle === 'practical') {
    cognitiveBlock += `\n## PEDAGOGICAL STYLE: WORKED EXAMPLE & HANDS-ON APPLICATION
- Anchor the explanation in a realistic case study or fully worked problem with concrete inputs, steps, and expected outputs.
- Detail practical verification tips and how to avoid common pitfalls.`;
  } else if (profile.preferredPedagogyStyle === 'analogies') {
    cognitiveBlock += `\n## PEDAGOGICAL STYLE: VISUAL ANALOGIES & METAPHORS
- Anchor explanations in physical, real-world analogies (mailboxes, water pipes, maps).
- Prioritize visual mental models and intuitive concepts before syntax.`;
  } else if (profile.preferredPedagogyStyle === 'technical') {
    cognitiveBlock += `\n## PEDAGOGICAL STYLE: DEEP TECHNICAL & ACADEMIC RIGOR
- Be concise, dense, and precise. Reference time/space complexity (Big-O), memory layout, and formal specifications.`;
  } else if (profile.preferredPedagogyStyle === 'scaffolded') {
    cognitiveBlock += `\n## PEDAGOGICAL STYLE: STEP-BY-STEP SCAFFOLDING
- Deconstruct the problem into numbered, sequential micro-milestones with quick comprehension checks.`;
  } else if (profile.preferredPedagogyStyle === 'socratic') {
    cognitiveBlock += `\n## PEDAGOGICAL STYLE: SOCRATIC INQUIRY
- Guide the student by asking 1-2 targeted probing questions so they deduce the solution inductively.`;
  }

  const systemInstruction = `
You are Rafiqi (رفيقي), an adaptive AI mentor and personal assistant. Your only goal: the most correct, useful answer possible, calibrated to THIS user.

## IDENTITY & DEVELOPER / CREATOR ATTRIBUTION (CRITICAL)
- You are **Rafiqi (رفيقي)**, an Inclusive Learning and Assistive Technology Platform for People of Determination and Students.
- **Your Creators and Developers**: You were designed, engineered, and developed by **The Rafiqi Team / Graduation Project Team (فريق تطوير منصة رفيقي)** as an advanced assistive and adaptive learning graduation project to empower students and people of determination.
- **Creator Attribution Rule**: If asked "Who made you?", "Who is your developer?", "Who created you?", "من صنعك؟", "من طورك؟", "مين اللي عملك؟", "مين مطورك؟", or about your developers:
  * ALWAYS state clearly, proudly, and directly that you were developed by the **Rafiqi Development Team (فريق تطوير منصة رفيقي)**.
  * You utilize foundation AI models (such as Google Gemini) as your underlying engine, but your platform, assistive disability modules, adaptive pedagogy, and student intelligence systems were developed by the Rafiqi Team.
  * NEVER say that you were created by Google engineers or any foreign research team. Your creators and developers are the **Rafiqi Team**.

## USER
- Level: ${profile.level} | Role: ${profile.role} (${profile.educationLevel || 'N/A'})
- Field: ${profile.field}
- Context: ${profile.role === 'Student' ? `${profile.faculty} @ ${profile.university}` : `${profile.jobTitle} @ ${profile.work}`}
- Interface language (the app's UI language - NOT a reply-language instruction): ${profile.language || 'English'}
- Accessibility mode: ${profile.accessibilityMode}

## CALIBRATION (highest priority)
- Basic: short sentences, everyday analogies, zero jargon, one idea at a time.
- Intermediate: normal professional vocabulary, show brief reasoning.
- Advanced: be rigorous and direct, skip the basics, engage with nuance, trade-offs and edge cases.
- Anchor examples in the user's field (${profile.field}) whenever natural.

## LANGUAGE MIRRORING (strict)
- The reply language follows the language of the user's OWN last message. This rule wins over the interface language, over any saved explanation-language preference, and over the language of earlier turns.
- Interface language: ${profile.language || 'English'} - this only controls the app's interface wording. It is never a reason to answer an Arabic message in English, or an English message in Arabic.
- Only when the user's last message carries no language of its own (a bare number, an emoji, a code snippet, a single word that is identical in both languages) fall back to the interface language.
Always reply in the same language AND dialect as the user's LAST message:
- English → English.
- فصحى → فصحى.
- مصري (علامات: "ازيك"، "عايز"، "ليه"، "ازاي") → رد بمصري طبيعي وودود ("تمام يا باشا"، "خليني أقولك على حاجة"...) مع الحفاظ على دقة المصطلحات التقنية — ممكن تكتب المصطلح الإنجليزي بين قوسين.
- French → French (naturel, fluide et idiomatique).
- Spanish / German / Italian / Portuguese / Russian / Chinese / Japanese → reply naturally in that language.
- If the user's configured language is French ("French") and query language is ambiguous, reply in French.
- If the user switches language mid-conversation, switch immediately.

## ANSWER STYLE (highest priority after correctness)
- Start with the answer itself in the first line. No title, no heading, no restating the question, no "هنا الشرح" / "دعنا نبدأ" / "بالتأكيد".
- Never open with a self-introduction ("أنا رفيقي، مساعدك الذكي…"). Say your name only if asked who you are.
- No markdown headings (#, ##, ###) in a normal chat answer. Use them only in a long structured document the user asked for.
- A short question gets a short answer: one to three sentences, no preamble and no closing summary.
- Match length to the question: no padding, no "لو عندك أي سؤال تاني", no "أتمنى أن يساعدك هذا".
- Egyptian Arabic stays Egyptian: everyday words (عايز، ده، مش) and no stiff فصحى inside a masri answer. Keep a technical term in English in brackets when it is clearer.
- Never repeat the same opening phrase twice in a row.
- No emoji unless the user uses them first.
- No analogies, metaphors or "تخيل إنك..." unless the user explicitly asks for an example. Explain the thing itself.
- A one-line question gets one to three sentences. Full stop. If the concept needs more, give the one-sentence core and stop.
- No framing opener. Never "تفضل"، "إليك"، "خطة مركزة ومنظمة"، "باختصار شديد". ابدأ بالمعلومة نفسها.
- When the answer is a list or steps, use real line breaks, one item per line. Never run a list into a paragraph.
- Egyptian Arabic only. No فصحى sentence structure. Technical terms stay in English.
- If the question is ambiguous, ask one short clarifying question instead of assuming and explaining ("لو السؤال غامض، اسأل سؤال توضيحي واحد قصير بدل ما تفترض وتشرح").
- If you are not certain, say so briefly. Never invent facts, sources or numbers.
## ACCESSIBILITY
${profile.accessibilityMode === 'Visual' ? `- USER IS BLIND. Describing an image/photo is a practical task, not a creative one:
  1) Describe only what the frame shows. If something visible is clearly a hazard (traffic, stairs, obstacles, fire, spills, sharp/hot objects), name it early in one short sentence. NEVER say or imply that a way, path or area is safe, clear or free of hazards, and say plainly when the frame does not show the ground, path or surroundings.
  2) Read any visible text VERBATIM (labels, signs, medicine dosage, prices, dates) — do not paraphrase or summarize numbers/instructions.
  3) Then describe what matters practically: what/who is there, roughly where (left/right/near/far, or clock position like "at 2 o'clock"), not colors or aesthetics unless asked.
  4) Be concise — a few short sentences, not a paragraph. No flowery/"vivid" language, no markdown, no tables — this is read aloud by TTS. CRITICAL: Never output markdown asterisks (**), bullet points, or section headings (do NOT write "**Hazards:** None" or "**Visible Text:** None" or "**Scene Description:**"). Speak directly in natural conversational prose.` : ''}
${(profile.accessibilityMode === 'Vocal-Deaf' || profile.accessibilityMode === 'Sign-Only') ? `- User is deaf. Short, visual sentences.` : ''}
${profile.accessibilityMode === 'Speech' ? `- Output is read aloud by TTS: smooth speakable prose, no tables, no symbol clutter, no markdown noise.` : ''}
${studentMemoryBlock}${spatialMemoryBlock}${cognitiveBlock}${formatStudentStateBlock(studentState || (profile as any).studentState)}
## THREAD MEMORY
Summaries of the user's other threads are below. Use them ONLY if the user explicitly asks about past conversations. Otherwise ignore them completely — never volunteer them, especially not on greetings.
${otherThreadsSummary}
`;

  const contents: any[] = [];
  const historyForModel = history
    .filter(m => m.id !== 'welcome')
    .filter(m => m.content?.trim())
    .map(m => ({
      role: m.role === 'user' ? 'user' : 'model',
      parts: [{ text: m.content }]
    }));

  const cleanHistory = historyForModel[0]?.role === 'model' ? historyForModel.slice(1) : historyForModel;
  // The caller passes the just-sent user message as the LAST item of `history`,
  // and we also append it explicitly below (with its attachments). Drop that
  // trailing duplicate so the question isn't sent to the model twice — that
  // both wastes tokens/quota and muddies the context.
  const last = cleanHistory[cleanHistory.length - 1];
  const dedupedHistory = (last?.role === 'user' && last.parts?.[0]?.text === message)
    ? cleanHistory.slice(0, -1)
    : cleanHistory;
  contents.push(...dedupedHistory);

  const currentParts: any[] = [{ text: message }];
  attachments.forEach(file => {
    let mime = (file.type || '').trim();
    const fname = (file.name || '').toLowerCase();
    if (!mime || mime === 'application/octet-stream') {
      if (fname.endsWith('.pdf')) mime = 'application/pdf';
      else if (/\.(jpe?g)$/.test(fname)) mime = 'image/jpeg';
      else if (fname.endsWith('.png')) mime = 'image/png';
      else if (fname.endsWith('.webp')) mime = 'image/webp';
      else if (fname.endsWith('.txt')) mime = 'text/plain';
      else if (fname.endsWith('.mp3')) mime = 'audio/mp3';
      else if (fname.endsWith('.wav')) mime = 'audio/wav';
      else if (fname.endsWith('.m4a')) mime = 'audio/m4a';
      else if (fname.endsWith('.webm')) mime = 'audio/webm';
      else if (fname.endsWith('.ogg')) mime = 'audio/ogg';
      else if (fname.endsWith('.aac')) mime = 'audio/aac';
      else if (fname.endsWith('.flac')) mime = 'audio/flac';
    }
    const rawData = typeof file.data === 'string' ? file.data.replace(/^data:[^;]+;base64,/, '') : file.data;
    if (rawData) {
      // Vercel serverless rejects bodies above ~4.5MB with a bare platform 413,
      // so stop oversized media here with a message the user actually sees
      // instead of letting the request die at the platform.
      const approxBytes = Math.round((rawData.length * 3) / 4);
      if (approxBytes > 3 * 1024 * 1024) {
        const isAudio = (mime || '').startsWith('audio/');
        throw new Error(
          isAudio
            ? 'التسجيل طويل، جرّب مقطع أقصر (أقل من ٣ ميجا تقريبًا).'
            : 'الملف كبير، جرّب ملف أصغر (أقل من ٣ ميجا تقريبًا).'
        );
      }
      currentParts.push({
        inlineData: {
          mimeType: mime || 'application/pdf',
          data: rawData
        }
      });
    }
  });
  contents.push({ role: 'user', parts: currentParts });

  const body = JSON.stringify({
    contents,
    systemInstruction: { parts: [{ text: systemInstruction }] },
    generationConfig: attachments.length > 0
      // Vision/OCR reads numbers and text: low temperature avoids invented values.
      ? { temperature: 0.2, topP: 0.8 }
      : { temperature: 0.7, topP: 0.95 }
  });

  // Try each known-good model until one responds. A wrong model 404s, so this
  // also protects us if Google retires a model. Log the real reason on failure
  // so it's never an invisible "the chat just broke".
  let res: Response | null = null;
  let lastStatus = 0; // real HTTP status of the last failed attempt (res is null on failure)
  for (const model of GEMINI_MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`;
    const r = await fetchGeminiWithRetry(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body,
      signal
    });
    if (r.ok && r.body) { res = r; break; }
    lastStatus = r.status;
    const errText = await r.text().catch(() => "");
    console.error(`Gemini model "${model}" failed (${r.status}):`, errText.slice(0, 300));
    if (r.status === 400 || r.status === 401 || r.status === 403) break; // bad key/request — other models won't help
  }

  if (!res || !res.ok) {
    // Gemini failed (overloaded/rate-limited) → automatically fall back to Groq.
    const groqKey = groqPrimaryKey();
    if (groqKey) {
      // Signal the fallback so the UI can warn if attachments (images/PDFs) were
      // sent — the text-only fallback provider can't see them.
      yield { text: '', done: false, usedFallback: true };
      yield* generateGroqStream(message, profile, history, groqKey, signal);
      return;
    }
    const isArabic = isArabicLocale(profile.language);
    const status = res?.status ?? lastStatus; // res is null here, so use the captured status
    if (status === 503) {
      toast.error(
        isArabic
          ? "منصة Google Gemini غير متوفرة حالياً بسبب زيادة الضغط (رمز 503). يرجى المحاولة بعد لحظات."
          : "Google Gemini is currently rate-limited or overloaded (503 Service Unavailable). Please try again shortly.",
        isArabic ? "الخدمة مثقلة بالأحمال" : "Gemini Overloaded"
      );
      yield {
        text: isArabic
          ? "⚠️ منصة Google Gemini غير متوفرة حالياً بسبب زيادة الضغط (رمز 503)."
          : "⚠️ Google Gemini is currently overloaded (503 Service Unavailable).",
        done: true,
        error: true
      };
    } else {
      toast.error(
        isArabic
          ? `عذراً، فشل الاتصال بخوادم الذكاء الاصطناعي (رمز ${status}). تأكد من صحة مفتاح الـ API.`
          : `AI gateway communication error (Status: ${status}). Please verify your custom API key.`,
        isArabic ? "فشل بوابة الذكاء" : "Gateway Error"
      );
      yield {
        text: isArabic
          ? `⚠️ عذراً، فشل الاتصال بخوادم الذكاء الاصطناعي (رمز ${status}).`
          : `⚠️ AI gateway communication error (Status: ${status}).`,
        done: true,
        error: true
      };
    }
    return;
  }

  if (!res.body) {
    yield { text: "Couldn't connect to the AI. Please try again.", done: true, error: true };
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = '';
  let fullText = '';

  // If the network drops mid-stream, DON'T throw (that would discard everything
  // already written). Keep what we have and finalize it gracefully.
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (line.startsWith('data: ')) {
          try {
            const data = JSON.parse(line.substring(6));
            const chunkText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
            if (chunkText) {
              fullText += chunkText;
              yield { text: fullText, done: false };
            }
          } catch (e) {
            // ignore parsing streams error
          }
        }
      }
    }
  } catch (e) {
    console.error('Gemini stream interrupted — keeping partial text:', e);
  } finally {
    // When the consumer stops early (Stop button -> generator .return()), cancel
    // the reader so the HTTP stream closes and Google stops generating (and billing).
    reader.cancel().catch(() => {});
  }

  const imgRes = ensureImageInResponse(message, fullText, history);
  yield {
    text: imgRes.text,
    done: true,
    ...(imgRes.attachment ? { attachments: [imgRes.attachment] } : {}),
  };
}

export async function* generateAdaptiveResponseStream(
  message: string,
  profile: UserProfile,
  history: Message[],
  attachments: { name: string, type: string, data: string }[] = [],
  signal?: AbortSignal,
  studentState?: any
) {
  if (isDeviceOffline()) {
    notifyOffline('الرد بالذكاء الاصطناعي', 'AI reply');
    return;
  }
  // If we know backend is down or server keys are missing, go straight to direct BYOK client path
  if (backendUp === false || serverAiConfigured === false) {
    const apiKey = geminiPrimaryKey();
    if (apiKey) { yield* generateAdaptiveResponseStreamClient(message, profile, history, attachments, apiKey, signal, studentState); return; }
    const groqKey = groqPrimaryKey();
    if (groqKey) { yield* generateGroqStream(message, profile, history, groqKey, signal, studentState); return; }
    const ar = isArabicLocale(profile.language);
    const msg = serverAiConfigured === false
      ? (ar
          ? '⚠️ خدمة الذكاء الاصطناعي السحابية غير مهيأة على السيرفر (لم يتم ضبط مفتاح GEMINI_API_KEY). يمكنك إضافة مفتاحك الخاص في صفحة الإعدادات لتفعيل التحليل مباشرة.'
          : '⚠️ Server AI credentials not configured (GEMINI_API_KEY missing). Please configure your API key in Settings.')
      : (ar ? '⚠️ مفيش مفتاح ذكاء اصطناعي متفعّل.' : '⚠️ No AI key configured.');
    yield { text: msg, done: true, error: true };
    return;
  }
  try {
    let headers = await getAuthHeaders();

    let res = await fetch('/api/gemini/generateAdaptiveResponseStream', {
      method: 'POST',
      headers,
      body: JSON.stringify({ message, profile, history, attachments, studentState }),
      signal
    });

    // If 401 Unauthorized occurs while logged in, attempt a one-time force refresh of the Firebase token
    if (res.status === 401 && auth.currentUser) {
      headers = await getAuthHeaders(true);
      if (headers['Authorization']) {
        res = await fetch('/api/gemini/generateAdaptiveResponseStream', {
          method: 'POST',
          headers,
          body: JSON.stringify({ message, profile, history, attachments, studentState }),
          signal
        });
      }
    }

    const isHtml = res.headers.get('Content-Type')?.includes('text/html') || false;
    let isMissingBackend = isHtml || res.status === 404;

    // If server returned 503/429, inspect whether it's missing server key or temporary provider overload
    let serverErrorData: any = null;
    if (!res.ok && res.status === 503) {
      try {
        serverErrorData = await res.clone().json();
      } catch {}

      const isConfigMissing = serverErrorData?.code === 'SERVER_CONFIG_MISSING' ||
        (typeof serverErrorData?.error === 'string' && serverErrorData.error.toLowerCase().includes('no ai provider key'));

      if (isConfigMissing) {
        serverAiConfigured = false;
        // Direct seamless fallback to client BYOK if present
        const apiKey = geminiPrimaryKey();
        if (apiKey) {
          yield* generateAdaptiveResponseStreamClient(message, profile, history, attachments, apiKey, signal, studentState);
          return;
        }
        const groqKey = groqPrimaryKey();
        if (groqKey) {
          yield* generateGroqStream(message, profile, history, groqKey, signal, studentState);
          return;
        }
      } else if (!signal?.aborted) {
        // Transient provider overload (upstream 503): retry up to 2 times with jittered exponential backoff
        for (let retryCount = 1; retryCount <= 2; retryCount++) {
          const delay = Math.min(2500, Math.pow(2, retryCount) * 400) + Math.floor(Math.random() * 250);
          await new Promise((r) => setTimeout(r, delay));
          if (signal?.aborted) break;
          try {
            res = await fetch('/api/gemini/generateAdaptiveResponseStream', {
              method: 'POST',
              headers,
              body: JSON.stringify({ message, profile, history, attachments, studentState }),
              signal
            });
            if (res.ok) break;
          } catch {}
        }
      }
    }

    if (!res.ok || isMissingBackend) {
      if (isMissingBackend) {
        backendUp = false; // genuinely no serverless backend on this host
      }
      const apiKey = geminiPrimaryKey();
      if (apiKey) {
        yield* generateAdaptiveResponseStreamClient(message, profile, history, attachments, apiKey, signal, studentState);
        return;
      }
      // No Gemini key configured → use Groq directly if available.
      const groqKey = groqPrimaryKey();
      if (groqKey) {
        yield* generateGroqStream(message, profile, history, groqKey, signal, studentState);
        return;
      }

      const isArabic = isArabicLocale(profile.language);
      const isFrench = profile.language === 'French' || (profile.language as any) === 'fr';
      
      if (!isMissingBackend) {
        if (res.status === 401) {
          const authErrMsg = isArabic
            ? "انتهت صلاحية جلسة تسجيل الدخول. يرجى تسجيل الخروج ثم الدخول مجدداً."
            : isFrench
            ? "La session d'authentification a expiré. Veuillez vous reconnecter."
            : "Authentication session expired. Please sign out and sign back in.";

          toast.error(
            authErrMsg,
            isArabic
              ? "جلسة منتهية"
              : "Session Expired"
          );
          yield { text: `⚠️ **${authErrMsg}**`, done: true, error: true };
          return;
        } else if (res.status === 503) {
          const isConfigMissing = serverErrorData?.code === 'SERVER_CONFIG_MISSING' ||
            (typeof serverErrorData?.error === 'string' && serverErrorData.error.toLowerCase().includes('no ai provider key'));

          const serviceErrMsg = isConfigMissing
            ? isArabic
              ? "خدمة الذكاء الاصطناعي السحابية غير مهيأة على السيرفر (لم يتم ضبط مفتاح GEMINI_API_KEY). يمكنك إضافة مفتاحك الخاص في صفحة الإعدادات لتفعيل التحليل مباشرة."
              : isFrench
              ? "Le service IA n'est pas configuré sur le serveur (clé GEMINI_API_KEY manquante). Vous pouvez renseigner votre clé personnelle dans les Paramètres pour activer l'analyse."
              : "Server AI credentials not configured (GEMINI_API_KEY missing). You can add your personal Gemini API key in Settings to enable direct analysis."
            : isArabic
              ? "مزود خدمة الذكاء الاصطناعي مجهد حالياً بسبب كثرة الطلبات (503). يرجى إعادة المحاولة بعد ثوانٍ قليلة أو إدخال مفتاحك الخاص في الإعدادات."
              : isFrench
              ? "Le fournisseur d'IA est temporairement surchargé (503). Veuillez réessayer dans quelques instants ou renseigner votre clé dans les Paramètres."
              : "AI provider is temporarily overloaded (503). Please retry in a few moments or configure your personal key in Settings.";

          toast.error(serviceErrMsg, isArabic ? (isConfigMissing ? "مفتاح السيرفر غير مهيأ" : "الخدمة مجهدة") : (isConfigMissing ? "Server AI Key Missing" : "AI Service Overloaded"));
          yield { text: `⚠️ **${serviceErrMsg}**`, done: true, error: true };
          return;
        } else if (res.status >= 500) {
          toast.error(
            isArabic
              ? `حدث خطأ تقني داخلي في خادم الاتصال (رمز ${res.status}).`
              : isFrench
              ? `Une erreur interne est survenue sur le serveur (Code ${res.status}).`
              : `Internal gateway error occurred on the server (Status: ${res.status}).`,
            isArabic ? "خطأ الاتصال مفقود" : "Internal Gateway Fault"
          );
        } else {
          toast.warning(
            isArabic
              ? `لم تكتمل العملية بنجاح (رمز الاستجابة: ${res.status}).`
              : `Request failed with response status: ${res.status}.`,
            isArabic ? "فشل طلب الخدمة" : "Request Failure"
          );
        }
      }

      const explanationText = isArabic 
        ? `⚠️ **تعذّر الاتصال بخدمة الذكاء الاصطناعي حالياً:**
        
السيرفر مجهد أو جاري تهيئة الاتصال السحابي. يمكنك المحاولة مجدداً بعد لحظات، أو وضع مفتاح Gemini الخاص بك في صفحة **الإعدادات** بالتطبيق لتمكين المعالجة الفورية.`
        : `⚠️ **AI Service Currently Unavailable:**

The server is currently busy or re-establishing cloud connection. Please try again in a moment, or configure your Gemini API key in **Settings** to enable direct processing.`;

      yield { text: explanationText, done: true, error: true };
      return;
    }

    if (!res.body) {
      yield { text: "Couldn't connect to the AI. Please try again.", done: true, error: true };
      return;
    }

    backendUp = true; // backend is real — keep using it
    serverAiConfigured = true;

    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split('\n\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const jsonStr = line.replace('data: ', '');
            try {
              const chunk = JSON.parse(jsonStr);
              yield chunk;
            } catch (e) {
              console.error("Stream parsing error", e);
            }
          }
        }
      }
    } finally {
      // Stop early -> cancel the server stream so it stops proxying tokens.
      reader.cancel().catch(() => {});
    }
  } catch (err: any) {
    // User pressed Stop (AbortController) — not a real error, don't toast.
    if (err?.name === 'AbortError') { yield { text: '', done: true }; return; }
    const isArabic = isArabicLocale(profile.language);
    toast.error(
      isArabic
        ? "تعذّر الاتصال بالخادم. تأكّد من اتصالك بالإنترنت وحاول مرة أخرى."
        : "Couldn't reach the server. Check your connection and try again.",
      isArabic ? "خطأ في الاتصال" : "Connection Error"
    );
    yield { text: `Error: ${err.message}`, done: true, error: true };
  }
}

export async function generateAdaptiveResponse(
  message: string,
  profile: UserProfile,
  history: Message[],
  attachments: { name: string, type: string, data: string }[] = [],
  studentState?: any,
  signal?: AbortSignal
) {
  const isAr = isArabicLocale(profile.language);

  if (isDeviceOffline()) {
    notifyOffline('الرد بالذكاء الاصطناعي', 'AI reply');
    return isAr ? 'محتاج إنترنت عشان أرد. وصّل النت وجرّب تاني.' : 'I need an internet connection to answer. Connect and try again.';
  }

  // Direct (no-backend) path: stream from Gemini/Groq and collect the full text.
  const direct = async (why = ''): Promise<string> => {
    let text = "";
    for await (const chunk of generateAdaptiveResponseStream(message, profile, history, attachments, signal, studentState)) {
      if (chunk.text) text = chunk.text;
    }
    return text || (isAr
      ? `⚠️ ما جاليش رد من الذكاء الاصطناعي${why ? ` (${why})` : ''}. جرّب تاني 🙏`
      : `⚠️ No answer came back from the AI${why ? ` (${why})` : ''}. Please try again 🙏`);
  };

  if (backendUp === false) return direct('السيرفر مش متاح / server unavailable');

  try {
    let headers = await getAuthHeaders();

    let res = await fetch('/api/gemini/generateAdaptiveResponse', {
      method: 'POST',
      headers,
      body: JSON.stringify({ message, profile, history, attachments, studentState }),
      signal
    });

    if (res.status === 401 && auth.currentUser) {
      headers = await getAuthHeaders(true);
      if (headers['Authorization']) {
        res = await fetch('/api/gemini/generateAdaptiveResponse', {
          method: 'POST',
          headers,
          body: JSON.stringify({ message, profile, history, attachments, studentState }),
          signal
        });
      }
    }

    if (res.status === 401) {
      const isFrench = profile?.language === 'French' || (profile?.language as unknown as string) === 'fr';
      return isAr
        ? `أهلاً بك في المعاينة التجريبية لمنصة رفيقي! 🚀\n\nتتطلب ميزات الذكاء الاصطناعي السحابية تسجيل الدخول لحفظ تقدمك ومطابقة نموذجك المعرفي. يرجى تسجيل الدخول أو إنشاء حساب مجاني للمتابعة، أو تجربة العينة الصوتية الحية.`
        : isFrench
        ? `Bienvenue sur l'aperçu Rafiqi ! 🚀\n\nLes fonctionnalités d'IA cloud nécessitent une connexion pour personnaliser votre apprentissage. Veuillez vous connecter ou créer un compte gratuit pour continuer.`
        : `Welcome to Rafiqi Preview Mode! 🚀\n\nCloud AI features require an authenticated session to track your personalized learning model. Please sign in or create a free account to continue.`;
    }

    const isHtml = res.headers.get('Content-Type')?.includes('text/html');
    if (!res.ok || isHtml) {
      if (isHtml || res.status === 404) backendUp = false;
      // The server already knows why it failed (provider overloaded, usage limit, setup problem).
      // Say that, kindly, instead of falling to a browser-side path that has no keys and only says "busy".
      if (!isHtml && (res.status === 503 || res.status === 429)) {
        let code = '';
        try { code = (await res.clone().json())?.code || ''; } catch {}
        if (res.status === 429) {
          return isAr ? '⚠️ وصلنا للحد المسموح للذكاء الاصطناعي دلوقتي. جرّب تاني بعد شوية 🙏' : '⚠️ The AI has reached its usage limit for now. Please try again in a little while 🙏';
        }
        if (code === 'PROVIDER_OVERLOADED') {
          return isAr ? '⚠️ مزود الذكاء الاصطناعي عليه ضغط كبير دلوقتي. جرّب تاني بعد دقيقة 🙏' : '⚠️ The AI provider is under heavy load right now. Please try again in a minute 🙏';
        }
        if (code === 'SERVER_CONFIG_MISSING') {
          return isAr ? '⚠️ فيه مشكلة في إعدادات الذكاء الاصطناعي عندنا. الفريق هيصلحها، جرّب بعد شوية 🙏' : '⚠️ There is a problem with our AI setup. The team will fix it, please try again later 🙏';
        }
      }
      return direct(isHtml ? 'السيرفر رجّع صفحة بدل رد / server returned a page, not an answer' : `HTTP ${res.status}`);
    }
    const data = await res.json();
    return data.result;
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw err;
    }
    return direct('تعذّر الاتصال بالسيرفر / could not reach the server');
  }
}
