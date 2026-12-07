/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Rafiqi (رفيقي) — User-facing labels verification
 *
 * Guards the two UI defects fixed in Dec 2026:
 * - the reply composer handed back a fill-in-the-blanks template instead of a
 *   drafted reply,
 * - the tutor's quiz card printed an internal concept id where a label belongs.
 * It also holds the same rule for the document block badge in the work section,
 * and for the retention warm-up banner, which sent the concept key inside the
 * student's own message.
 */

import { readFileSync } from 'fs';
import { resolve } from 'path';
import { findPlaceholderBlanks, conceptBadgeText, conceptDisplayName, retentionRefresherPrompt } from '../src/lib/userFacingText';

let passed = 0;
let failed = 0;

function assert(condition: boolean, name: string) {
  if (condition) {
    passed++;
    console.log(`  \u2713 ${name}`);
  } else {
    failed++;
    console.error(`  \u2717 ${name}`);
  }
}

export function runUserFacingTextVerification(): { passed: number; failed: number } {
  console.log('\n=== User-facing text: labels, never internal ids ===\n');

  const read = (p: string) => readFileSync(resolve(p), 'utf8');
  const communicate = read('src/components/AccessibleCommunicateWorkspaceView.tsx');
  const microCheck = read('src/components/chat/MicroCheckWidget.tsx');
  const productivity = read('src/components/AccessibleProductivityWorkspaceView.tsx');

  // 1. The reply composer asks for a reply, not a template to fill in.
  assert(!communicate.includes('put [..] where the user must fill something in'), 'reply prompt no longer orders [..] blanks (English)');
  assert(!communicate.includes('\u0648\u0627\u062a\u0631\u0643 [..]'), 'reply prompt no longer orders [..] blanks (Arabic)');
  assert(communicate.includes('ready to send as it stands'), 'reply prompt asks for a complete reply that can be sent');
  assert(communicate.includes('word the sentence so it does not need it'), 'reply prompt writes around a missing detail instead of blanking it');
  assert(communicate.includes('findPlaceholderBlanks(replyText)'), 'a bracket the model still returns is surfaced, not passed off as finished');

  // 2. Blank detection.
  assert(findPlaceholderBlanks('').length === 0, 'an empty draft has no blanks');
  assert(findPlaceholderBlanks('\u062a\u0645\u0627\u0645\u060c \u0647\u062d\u0636\u0631 \u0628\u0643\u0631\u0629 \u0627\u0644\u0633\u0627\u0639\u0629 \u0665.').length === 0, 'a real reply has no blanks');
  const blanks = findPlaceholderBlanks('\u062a\u062d\u064a\u0629 \u0637\u064a\u0628\u0629\u060c \u0628\u062e\u0635\u0648\u0635 [\u0627\u0644\u0645\u0648\u0636\u0648\u0639] \u0633\u0623\u0631\u062f [\u0627\u0644\u062a\u0627\u0631\u064a\u062e].');
  assert(blanks.length === 2 && blanks[0] === '[\u0627\u0644\u0645\u0648\u0636\u0648\u0639]', 'each placeholder in a template is found and named');
  assert(findPlaceholderBlanks('a [x] b [x]').length === 1, 'a repeated placeholder is counted once');

  // 3. The quiz card badge: a real name, or no badge at all.
  assert(conceptBadgeText('pointers', false, false) === 'Pointers & Dereferencing', 'a known concept shows its readable English name');
  assert(conceptBadgeText('pointers', true, false) === '\u0627\u0644\u0645\u0624\u0634\u0631\u0627\u062a \u0648\u0627\u0644\u0648\u0635\u0648\u0644 \u0627\u0644\u0645\u0628\u0627\u0634\u0631 (Dereferencing)', 'a known concept shows its readable Arabic name');
  assert(conceptBadgeText('arabic_document_comprehension', false, false) === null, 'an unknown concept shows no badge rather than its id');
  assert(conceptBadgeText('q1', true, false) === null, 'a bare question id shows no badge');
  assert(conceptBadgeText('', false, false) === null, 'an empty concept id shows no badge');
  assert(conceptBadgeText(undefined, false, false) === null, 'a missing concept id shows no badge instead of throwing');
  assert(!microCheck.includes("replace(/_/g, ' ')"), 'the quiz card no longer turns a concept id into a de-slugged label');

  // 4. The document block badge in the work section.
  assert(!/\{block\.type\}/.test(productivity), 'document block badge no longer prints the stored type key');
  assert(productivity.includes('BLOCK_TYPE_LABELS[block.type]'), 'document block badge maps the type to a readable label');

  // 5. The retention warm-up banner names the concept, never the key it is stored under.
  const chat = read('src/components/ChatInterface.tsx');
  const warmup = read('src/components/chat/RetentionWarmupBanner.tsx');
  assert(!chat.includes('(${conceptId})'), 'the refresher message no longer interpolates the concept key');
  assert(chat.includes('retentionRefresherPrompt('), 'the refresher message is built by the shared helper');
  assert(!warmup.includes("replace(/_/g, ' ')"), 'the warm-up banner no longer de-slugs a concept key into a label');
  assert(warmup.includes('conceptDisplayName('), 'the warm-up banner uses the concept name helper');
  const named = retentionRefresherPrompt(conceptDisplayName('pointers', false, false), false, false);
  assert(named.includes('Pointers & Dereferencing') && !named.includes('pointers'), 'a known concept is named in the refresher message');
  const unknown = retentionRefresherPrompt(conceptDisplayName('arabic_document_comprehension', false, false), false, false);
  assert(!unknown.includes('arabic') && !unknown.includes('_') && unknown.includes('this concept'), 'an unknown concept leaves the key out of the refresher message');
  const unknownAr = retentionRefresherPrompt(null, true, false);
  assert(unknownAr.includes('\u0647\u0630\u0627 \u0627\u0644\u0645\u0641\u0647\u0648\u0645') && !unknownAr.includes('('), 'the Arabic refresher message drops the id too');
  const unknownFr = retentionRefresherPrompt(null, false, true);
  assert(unknownFr.includes('ce concept') && !unknownFr.includes('('), 'the French refresher message drops the id too');

  console.log(`\n  ${passed} passed, ${failed} failed\n`);
  return { passed, failed };
}

if (process.argv[1]?.includes('userFacingTextVerification')) {
  const { failed } = runUserFacingTextVerification();
  process.exit(failed > 0 ? 1 : 0);
}
