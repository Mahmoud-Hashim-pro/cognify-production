/**
 * Rafiqi — Move & Explore must not sound surer than it is.
 *
 * Dec 15 audit (https://files.instinct.com/xvdiy6h90csc) found four defects in
 * the mobility section, each one a sentence a blind user could move on:
 *  1. Navigation said «أنت في: ميدان التحرير، قصر الدوباره، القاهرة» while the
 *     fix was three kilometres wide, and never mentioned the accuracy.
 *  2. The door guide answered «حوالي خطوتين» to a dark photo. A single photo
 *     cannot measure distance.
 *  3. The noise check stayed on «جاري الفحص...» for good when the microphone
 *     was refused: no error, no cancel, no way out.
 *  4. The section card promised seven tools with haptic obstacle detection and
 *     an ambient sound radar. Neither exists anywhere in the app.
 */
import fs from 'fs';
import {
  classifyPlaceNameConfidence,
  findUnmeasuredDistanceClaims,
  hasUnmeasuredDistanceClaim,
  PLACE_NAME_ACCURACY_LIMITS,
} from '../src/lib/mobilityEngine.js';

let failed = 0;
function check(name: string, ok: boolean) {
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}`);
  if (!ok) failed++;
}

const read = (p: string) => fs.readFileSync(p, 'utf8');
const view = read('src/components/AccessibleMobilityWorkspaceView.tsx');
const camera = read('src/components/MobilityCameraTool.tsx');
const environment = read('src/components/AdaptiveEnvironmentPanel.tsx');
const sections = read('src/lib/sections.ts');
const landing = read('src/components/SectionLandingView.tsx');

// ── 1. A place name is only as good as the fix behind it ─────────────────────
check('a 3 km fix can never name a street or a square', classifyPlaceNameConfidence(3000) === 'too_coarse');
check('a 150 m fix is too coarse to name a place', classifyPlaceNameConfidence(150) === 'too_coarse');
check('a 60 m fix is offered only as the nearest name', classifyPlaceNameConfidence(60) === 'approximate');
check('a 30 m fix is precise enough for a name', classifyPlaceNameConfidence(PLACE_NAME_ACCURACY_LIMITS.preciseMaxMeters) === 'precise');
check('a missing or broken accuracy is never treated as precise', classifyPlaceNameConfidence(null) === 'too_coarse' && classifyPlaceNameConfidence(Number.NaN) === 'too_coarse' && classifyPlaceNameConfidence(0) === 'too_coarse');

check('the navigation tab asks for the place-name confidence', view.includes('classifyPlaceNameConfidence(accuracy)'));
check('a coarse fix shows no place name at all', view.includes("setGpsPlaceStatus('too_coarse')"));
check('the accuracy figure is always on the card', view.includes('دقة الموقع: ±'));
check('the place name is spoken only from the confirm button', view.includes("'Hear the place name', 'اسمع اسم المكان'"));
check('the reverse geocoder no longer speaks the name by itself', !view.includes('speakText(isAr ? `أنت في ${name}`'));
check('the place announcement always carries the accuracy', view.includes('دقة الموقع ±${rounded} متر.') && view.includes('Location accuracy is ±${rounded} metres.'));
check('an approximate name is announced as approximate', view.includes('الاسم ده تقريبي'));

// ── 2. No distance it cannot measure ────────────────────────────────────────
check('the audited door answer «حوالي خطوتين» is caught', hasUnmeasuredDistanceClaim('قدامك باب كبير مقوس، حوالي خطوتين.'));
check('an Arabic metre distance is caught', hasUnmeasuredDistanceClaim('الباب على بعد ٣ أمتار منك.'));
check('an English distance is caught', hasUnmeasuredDistanceClaim('The door is about 2 metres ahead.'));
check('«خطوة واحدة» is caught', hasUnmeasuredDistanceClaim('خطوة واحدة وتوصل للباب.'));
check('a metro sign is not a distance', !hasUnmeasuredDistanceClaim('لافتة المترو على اليمين.'));
check('a description with no distance is left alone', findUnmeasuredDistanceClaims('الباب على شمالك، زجاج، والمقبض على اليمين.').length === 0);
check('the door prompt forbids invented distances', camera.includes('ماتديش أي مسافة بالخطوات أو الأمتار') && camera.includes('Never give a distance in steps, metres, feet or centimetres'));
check('both photo tools carry the distance rule', camera.split('ماتديش أي مسافة بالخطوات أو الأمتار').length - 1 >= 2);
check('a description that still carries a distance is disclosed first', camera.includes('withDistanceNotice(res.text, isAr)') && camera.includes('UNMEASURED_DISTANCE_NOTICE_AR'));

// ── 3. The noise check can never hang on «جاري الفحص...» ────────────────────
check('the microphone request has a deadline', environment.includes('DEVICE_PERMISSION_TIMEOUT_MS'));
check('a silent microphone ends in a stated state, not a spinner', environment.includes("setNoiseState('no-reading')"));
check('a refused microphone is named as refused', environment.includes('mediaFailureState(err)') && environment.includes("return 'denied';"));
check('the user can cancel a check in flight', environment.includes('onClick={cancelNoise}'));
check('a failed check offers a retry', environment.includes("'جرّب تاني' : L('Try again')"));
check('every problem state explains itself', environment.includes('no-answer') && environment.includes('no-mic') && environment.includes('no-reading'));

// ── 4. The card describes only what ships ──────────────────────────────────
const moveSection = sections.slice(sections.indexOf("id: 'move_explore'"), sections.indexOf("id: 'communicate'"));
check('the section card no longer promises haptic obstacle detection', !moveSection.includes('بنبضات الاهتزاز'));
check('the section card no longer promises a sound radar', !moveSection.includes('رادار'));
check('the section card names the tools that exist', moveSection.includes('مرشد الأبواب') && moveSection.includes('دليل الأماكن الميسرة') && moveSection.includes('فحص إضاءة المكان'));
check('the hazard/radar landing group is gone', !landing.includes('grp_hazard_radar') && !landing.includes('رادار الأصوات المحيطة'));
check('the umbrella door card is not counted as a tool', !moveSection.includes('feat_mobility_workspace'));
check('the section lists exactly the six tools that ship', (moveSection.match(/id: 'feat_/g) || []).length === 6);
check('the landing group no longer points at the removed card', landing.includes("'feat_place_description', 'feat_entrance_door_assistant'"));

if (failed > 0) {
  console.error(`\n${failed} check(s) failed.`);
  process.exit(1);
}
console.log('\nAll mobility honesty checks passed.');
