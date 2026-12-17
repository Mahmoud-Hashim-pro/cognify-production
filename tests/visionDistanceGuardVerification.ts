// Regression guard: the vision companion never states a distance it did not measure.
//
// The objects and scene tools used to answer «الكرسي على بعد متر واحد» and
// «مسند الكرسي على بعد ٥٠ سم» from a single photo. A blind user can reach for a
// chair on the strength of that sentence, so a measured distance must not reach
// the screen or the voice, whatever the model replies.
import { readFileSync } from 'node:fs';
import { stripInventedDistances, hasInventedDistance, formatObservationTime } from '../src/lib/visionDistanceGuard';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean) => {
  if (ok) { passed++; console.log(`PASS vision distance guard: ${name}`); }
  else { failed++; console.error(`FAIL vision distance guard: ${name}`); }
};
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

// 1. The real replies from the audit are caught and replaced.
const auditReplies = [
  'الكرسي عند الساعة ١٢ على بعد متر واحد.',
  'مسند الكرسي على بعد ٥٠ سم على يمينك.',
  'المفاتيح عند الساعة 2 على بعد حوالي 40 سم على الطاولة.',
  'A chair at 12 o\'clock, about 1 meter away.',
  'The keys are at 2 o\'clock, approximately 40 centimeters away on the table.',
  'Une chaise à midi, à environ un mètre.',
];
for (const reply of auditReplies) {
  check(`flags a distance: ${reply.slice(0, 40)}`, hasInventedDistance(reply));
  const cleaned = stripInventedDistances(reply, /^[A-Za-z]/.test(reply) ? 'en' : 'ar');
  check(`clears the distance: ${reply.slice(0, 40)}`, !hasInventedDistance(cleaned));
}

// 2. Nothing numeric with a length unit survives, in any of the three languages.
const units = ['١٠ سم', '20 سم', '50 cm', '2 m', '3 meters', '1.5 metres', '40 centimeters', '75 centimètres', 'متر واحد', 'مترين', 'ثلاثة أمتار'];
for (const unit of units) {
  const out = stripInventedDistances(`الغرض ${unit} منك`, 'ar');
  check(`no unit survives «${unit}»`, !hasInventedDistance(out) && !out.includes(unit));
}

// 3. A relative word the app can stand behind takes its place.
check('replaces with an Arabic relative word', stripInventedDistances('الكرسي على بعد متر واحد', 'ar').includes('قريب منك'));
check('replaces with an English relative word', stripInventedDistances('The chair is about 1 meter away', 'en').includes('close to you'));
check('replaces with a French relative word', stripInventedDistances('La chaise à environ un mètre', 'fr').includes('près de vous'));

// 4. Honest replies pass through untouched.
const honest = [
  'الكرسي قريب منك على الشمال، والمسار قدامك سالك.',
  'A chair is close to you on your left; the path ahead is clear.',
  'المفاتيح عند الساعة 2 على الطاولة.',
  '',
];
for (const reply of honest) {
  check(`leaves an honest reply alone: ${reply.slice(0, 40) || '(empty)'}`, stripInventedDistances(reply, 'ar') === reply);
}

// 5. No prompt asks the model for a distance any more.
const view = read('src/components/VisionCompanionView.tsx');
check('object prompt asks for clock direction only', view.includes('بنظام عقارب الساعة بس') && view.includes('clock-face direction only'));
check('face prompt forbids a measured distance', view.includes('ممنوع تقدير المسافة بالسنتيمتر') && view.includes('Never give a measured distance'));
check('follow-up prompt forbids a measured distance', view.includes('وممنوع أي مسافة رقمية'));
check('no prompt still asks for «المسافة التقريبية»', !view.includes('والمسافة التقريبية'));
check('demo samples carry no distance', !view.includes('40 سم على الطاولة') && !view.includes('على مسافة مترين'));

// 6. The guard is wired into what the user sees and hears.
check('answer text passes through the guard', view.includes('renderWithSpokenWord(stripInventedDistances(lastDescription'));
check('spoken answers pass through the guard', view.includes('confidenceSentence(deriveAnswerConfidence(cleaned)') && view.includes('stripInventedDistances(cleaned, companionLang)'));
check('remembered landmarks show no distance column', !view.includes('rec.relativePosition?.distance'));

// 7. The result timestamp is a 24-hour clock on a normalised epoch.
const noon = new Date(2026, 11, 15, 12, 40, 0).getTime();
check('milliseconds render the wall clock', formatObservationTime(noon, 'en-GB') === '12:40');
check('seconds render the same wall clock', formatObservationTime(Math.floor(noon / 1000), 'en-GB') === '12:40');
check('the 05:40 PM style is gone', !/PM|AM|م$/.test(formatObservationTime(noon, 'en-US')));
check('an empty value renders nothing', formatObservationTime(null) === '');
check('the card uses the helper', view.includes('formatObservationTime(observationTimestamp'));

console.log(`\nvision distance guard: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
