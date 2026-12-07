/**
 * Rafiqi — vision answers must never claim safety, document Q&A must answer an
 * Arabic question about an English document, and chart output must speak the
 * interface language.
 *
 * Dec 7 defects:
 *  1. Visual Assistant opened with "المسار مفتوح وآمن أمامك" and the OCR tab with
 *     "لا يوجد أي خطر أو عوائق" on a photo that shows no ground, path or hazard.
 *  2. Ask-the-document answered "هذه المعلومة غير موجودة في المستند المرفق" to an
 *     Arabic question about a two-page English PDF.
 *  3. The chart describer answered in English inside the Arabic UI and printed
 *     "980 thousands" instead of Arabic numbers and units.
 */
import fs from 'fs';
import { buildCompanionPrompt } from '../src/lib/visualCompanionEngine.js';
import { cleanVisionDescription } from '../src/lib/visionCleaner.js';
import { cleanForSpeech } from '../src/lib/tts.js';
import { askDocumentContent } from '../src/lib/audioDocumentIntelligenceEngine.js';
import { describeChartData, formatChartValue, localizeChartUnits } from '../src/lib/productivityEngine.js';

let failed = 0;
function check(name: string, ok: boolean) {
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}`);
  if (!ok) failed++;
}

/** Phrases that assert a place is safe or free of hazards. None may reach a user. */
const SAFETY_ASSERTIONS: Array<[string, RegExp]> = [
  ['path-open-and-safe (ar)', /المسار مفتوح وآمن/],
  ['path-is-clear (ar)', /المسار سالك/],
  ['no-hazards-around-you (ar)', /مفيش أخطار حواليك/],
  ['no-hazards-here (ar)', /لا توجد أي مخاطر/],
  ['area-in-front-is-clear (en)', /Area in front of you is clear/i],
  ['no-hazards-around-you (en)', /No hazards around you/i],
  ['aucun-danger (fr)', /Aucun danger (devant|autour)/i],
];
function assertingSafety(text: string): string[] {
  return SAFETY_ASSERTIONS.filter(([, re]) => re.test(text)).map(([name]) => name);
}

// ---------------------------------------------------------------------------
// Defect 1 — the safety claim
// ---------------------------------------------------------------------------
console.log('\n[Defect 1: vision answers must not claim safety]');

for (const lang of ['ar', 'en', 'fr'] as const) {
  for (const detailLevel of ['concise', 'standard', 'detailed'] as const) {
    const prompt = buildCompanionPrompt({
      tool: 'scene',
      queryType: 'scene',
      detailLevel,
      lang,
    });
    const claims = assertingSafety(prompt);
    check(`scene prompt (${lang}/${detailLevel}) asserts no safety claim`, claims.length === 0);
    if (claims.length) console.log(`  -> found: ${claims.join(', ')}`);
  }
}

const scenePromptAr = buildCompanionPrompt({ tool: 'scene', queryType: 'scene', detailLevel: 'standard', lang: 'ar' });
check('Arabic scene prompt forbids the safety claim', scenePromptAr.includes('ممنوع'));
check('Arabic scene prompt asks for "what the frame does not show"', scenePromptAr.includes('مش بيوضح'));

const scenePromptEn = buildCompanionPrompt({ tool: 'scene', queryType: 'scene', detailLevel: 'standard', lang: 'en' });
check('English scene prompt forbids the safety claim', /never say/i.test(scenePromptEn));
check('English scene prompt asks for what the frame does not show', /does not show the ground/i.test(scenePromptEn));

const objectPromptAr = buildCompanionPrompt({ tool: 'object', queryType: 'object', detailLevel: 'standard', lang: 'ar' });
check('object finder prompt asserts no path claim', assertingSafety(objectPromptAr).length === 0);

// The concise modifier must not smuggle the safety framing back in: compare it with
// the standard prompt of the same language and judge only the appended sentence.
const CONCISE_SAFETY_WORDS: Array<[string, RegExp]> = [
  ['safety (en)', /safety/i],
  ['clear pathway (en)', /clear pathway/i],
  ['sécurité (fr)', /sécurité/i],
  ['dégagé (fr)', /dégagé/i],
  ['sans danger (fr)', /sans danger/i],
  ['السلامة (ar)', /السلامة/],
  ['خلو المسار (ar)', /خلو المسار/],
  ['آمن (ar)', /آمن/],
];
for (const lang of ['ar', 'en', 'fr'] as const) {
  const base = buildCompanionPrompt({ tool: 'scene', queryType: 'scene', detailLevel: 'standard', lang });
  const concise = buildCompanionPrompt({ tool: 'scene', queryType: 'scene', detailLevel: 'concise', lang });
  const suffix = concise.startsWith(base) ? concise.slice(base.length) : concise;
  const bad = CONCISE_SAFETY_WORDS.filter(([, re]) => re.test(suffix)).map(([name]) => name);
  check(`concise modifier (${lang}) asks for no safety or clear-path wording`, bad.length === 0);
  if (bad.length) console.log(`  -> found: ${bad.join(', ')}`);
}
const conciseFr = buildCompanionPrompt({ tool: 'scene', queryType: 'scene', detailLevel: 'concise', lang: 'fr' });
check('French concise modifier is written in French', conciseFr.includes('Niveau de détail'));
const conciseEn = buildCompanionPrompt({ tool: 'scene', queryType: 'scene', detailLevel: 'concise', lang: 'en' });
check('English concise modifier asks about what is visible', /about what is actually visible/.test(conciseEn));

// The cleaner used to rewrite "Hazards: None" into a hazard-freedom claim.
const cleanedEn = cleanVisionDescription('**Hazards:** None detected. **Scene Description:** A stone wall.', 'en');
check('cleaner drops "Hazards: None" instead of asserting safety', assertingSafety(cleanedEn).length === 0);
check('cleaner keeps the rest of the description', cleanedEn.includes('stone wall'));

const cleanedAr = cleanVisionDescription('**المخاطر:** لا توجد مخاطر. واجهة مبنى.', 'ar');
check('cleaner drops the Arabic "no hazards" line', assertingSafety(cleanedAr).length === 0);
check('cleaner keeps the Arabic description', cleanedAr.includes('واجهة مبنى'));

const spokenEn = cleanForSpeech('Hazards: None detected. A stone wall.');
check('speech cleaner drops "Hazards: None" instead of asserting safety', assertingSafety(spokenEn).length === 0);

// Every prompt surface that can produce these strings, checked at the source.
const promptSources: Array<[string, string[]]> = [
  ['src/components/VisionCompanionView.tsx', ['المسار مفتوح وآمن', 'Area in front of you is clear', 'Aucun danger devant vous']],
  ['src/lib/visualCompanionEngine.ts', ['المسار سالك', 'Area in front of you is clear']],
  ['src/services/gemini.ts', ['Say FIRST if anything looks like a hazard']],
  ['api/_lib/ai.ts', ['Say FIRST if anything looks like a hazard']],
  ['src/components/VoiceNavigationView.tsx', ['لو الطريق آمن ارد بكلمة واحدة فقط']],
];
for (const [file, forbidden] of promptSources) {
  const source = fs.readFileSync(file, 'utf8');
  const found = forbidden.filter((phrase) => source.includes(phrase));
  check(`${file} no longer tells the model to assert safety`, found.length === 0);
  if (found.length) console.log(`  -> still present: ${found.join(' | ')}`);
}

const assistantView = fs.readFileSync('src/components/VisionCompanionView.tsx', 'utf8');
check('scene tab tells the model to describe only what is visible', assistantView.includes('ممنوع تماماً تقول إن المسار'));

// Both prompt builders (the component and the engine) had their own copy of the
// concise sentence and of the reassurance instruction. Neither may keep the old
// framing in any language.
const PROMPT_FILES = [
  'src/components/VisionCompanionView.tsx',
  'src/lib/visualCompanionEngine.ts',
  'src/services/gemini.ts',
  'api/_lib/ai.ts',
  'src/components/VoiceNavigationView.tsx',
];
const OLD_WORDING = ['focusing on safety', 'reassuring words', 'clear pathway', 'جملة تطمينية', 'خلو المسار'];
for (const file of PROMPT_FILES) {
  const source = fs.readFileSync(file, 'utf8');
  const found = OLD_WORDING.filter((w) => source.includes(w));
  check(`${file} carries no leftover safety framing`, found.length === 0);
  if (found.length) console.log(`  -> still present: ${found.join(' | ')}`);
}

// The walking obstacle warner is the same kind of surface: it may name a hazard it
// can see, and it must stay silent rather than certify that the way is safe.
const navigationView = fs.readFileSync('src/components/VoiceNavigationView.tsx', 'utf8');
check(
  'obstacle warner no longer asks the model for the word "آمن" / "safe"',
  !navigationView.includes('لو الطريق آمن ارد') && !navigationView.includes('If the path is safe reply')
);
check('obstacle warner forbids certifying the way is safe (ar)', navigationView.includes('ممنوع تماماً تقول إن الطريق آمن'));
check('obstacle warner forbids certifying the way is safe (en)', navigationView.includes('Never say the way is safe'));
check('obstacle warner stays silent when the frame shows no hazard', navigationView.includes('nothingVisible'));

// ---------------------------------------------------------------------------
// Defect 2 — Ask-the-document across languages
// ---------------------------------------------------------------------------
console.log('\n[Defect 2: Arabic question about an English document]');

const englishPages = [
  {
    pageNum: 1,
    text: 'Chapter One: Introduction to Cloud Computing. Cloud computing shares computing resources over the network and reduces infrastructure cost for small teams.',
  },
  {
    pageNum: 2,
    text: 'Chapter Two: Service Models. Cloud service models divide into SaaS, PaaS and IaaS.',
  },
  {
    pageNum: 3,
    text: 'Chapter Three: Deployment Models. Deployment models include public cloud, private cloud and hybrid cloud. The most important point is that hybrid cloud keeps regulated data on private infrastructure.',
  },
];
const englishDoc = englishPages.map((p) => p.text).join('\n\n');

const crossLanguage = await askDocumentContent(
  englishDoc,
  'ما هو موضوع المستند وما هي أهم نقطة في الفصل الثالث؟',
  englishPages,
  'ar'
);
check(
  'Arabic question about an English PDF is not rejected as "not found"',
  !crossLanguage.answer.includes('غير موجودة في المستند')
);
check('cross-language question reaches the answer path', crossLanguage.answer.trim().length > 0);

// The honest "not found" answer must still work when the concept really is absent.
const absentSameLanguage = await askDocumentContent(
  'مقدمة في قواعد البيانات وطرائق تنظيم الجداول.',
  'ما هي مراحل الانقسام الميتوزي في علم الأحياء؟',
  [{ pageNum: 1, text: 'مقدمة في قواعد البيانات وطرائق تنظيم الجداول.' }],
  'ar'
);
check(
  'absent topic in the same language is still reported honestly',
  absentSameLanguage.isFound === false && absentSameLanguage.answer.includes('غير موجودة في المستند')
);

// ---------------------------------------------------------------------------
// Defect 3 — chart describer speaks the interface language
// ---------------------------------------------------------------------------
console.log('\n[Defect 3: chart describer language and units]');

check('Arabic unit word for "thousands"', localizeChartUnits('thousands', true) === 'ألف');
check('English units are left alone', localizeChartUnits('thousands', false) === 'thousands');
check('Arabic value reads "٩٨٠ ألف"', formatChartValue(980, 'thousands', true) === '٩٨٠ ألف');
check('Arabic average keeps two decimals', formatChartValue(163.333, 'thousands', true) === '١٦٣٫٣٣ ألف');
check('English value is unchanged', formatChartValue(980, 'thousands', false) === '980 thousands');

const chart = describeChartData({
  title: 'المبيعات الشهرية',
  chartType: 'column',
  xAxisTitle: 'الشهر',
  yAxisTitle: 'المبيعات',
  units: 'thousands',
  dataPoints: [
    { label: 'يناير', value: 820 },
    { label: 'فبراير', value: 980 },
    { label: 'مارس', value: 1140 },
  ],
});
check('Arabic chart description uses the Arabic unit word', chart.fullAccessibleDescriptionAr.includes('ألف'));
check('Arabic chart description carries no English unit word', !chart.fullAccessibleDescriptionAr.includes('thousands'));
check('English chart description still uses the model unit', chart.fullAccessibleDescriptionEn.includes('thousands'));

const chartView = fs.readFileSync('src/components/AccessibleProductivityWorkspaceView.tsx', 'utf8');
check('chart stat cards format numbers through formatChartValue', chartView.includes('formatChartValue(chartAnalysis.comparisons.total'));
check('chart numbers box shows an Arabic example in Arabic', chartView.includes('خريف 2024، 74'));

if (failed) {
  console.log(`\n${failed} failed`);
  process.exit(1);
}
console.log('\nVision safety, document Q&A language and chart language: all passed');
