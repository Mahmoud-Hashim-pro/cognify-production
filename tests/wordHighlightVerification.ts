import { wordAt, findWordRange, WordTracker, normalizeWsWithMap } from '../src/lib/wordHighlight.js';
import { splitTextForSpeech } from '../src/lib/tts.js';

export function runWordHighlightVerification(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const assert = (c: boolean, name: string) => {
    if (c) { console.log(`  ✓ PASS: ${name}`); passed++; } else { console.error(`  ✗ FAIL: ${name}`); failed++; }
  };

  assert(wordAt('hello brave world', 6) === 'brave', 'wordAt reads the word at the position');
  assert(wordAt('hello, world', 5) === 'world', 'wordAt skips punctuation to the next word');
  assert(wordAt('مرحبا بالعالم', 6) === 'بالعالم', 'wordAt works on Arabic');
  assert(wordAt('abc', 99) === '' && wordAt('', 0) === '' && wordAt('abc', -1) === '', 'wordAt returns nothing for bad positions');

  assert(findWordRange('one two three', 'two', 0)?.start === 4, 'findWordRange finds the word');
  assert(findWordRange('one two three', 'zzz', 0) === null, 'findWordRange returns null when absent (no highlight)');
  assert(findWordRange('a b a b', 'a', 2)?.start === 4, 'findWordRange respects the cursor for repeated words');
  assert(findWordRange('x ' + 'y '.repeat(300) + 'target', 'target', 0) === null, 'findWordRange never jumps far ahead');

  const t = new WordTracker('**Bold** text with text again');
  const spoken = 'Bold text with text again';
  const r1 = t.next(spoken, 0);
  const r2 = t.next(spoken, 5);
  const r3 = t.next(spoken, 15);
  assert(r1?.start === 2 && r2?.start === 9 && r3?.start === 19, 'tracker follows shown text even when spoken text is cleaned and words repeat');
  t.reset();
  assert(t.next(spoken, 0)?.start === 2, 'tracker reset starts over');
  assert(new WordTracker('').next('abc', 0) === null, 'empty text gives no highlight');

  // normalizeWsWithMap: the normalized copy matches splitTextForSpeech's own whitespace handling,
  // and the map sends every normalized index back to the real letter on screen.
  const src = '  First line.\n\nSecond   line with spaces.\tEnd ';
  const { norm, map } = normalizeWsWithMap(src);
  assert(norm === 'First line. Second line with spaces. End', 'normalizeWsWithMap collapses whitespace like the speech splitter');
  assert(map.length === norm.length, 'normalizeWsWithMap maps every normalized character');
  let mapOk = true;
  for (let i = 0; i < norm.length; i++) {
    const s = map[i];
    const expected = norm[i] === ' ' ? /\s/ : norm[i];
    const ok = typeof expected === 'string' ? src[s] === expected : expected.test(src[s]);
    if (!ok) { mapOk = false; break; }
  }
  assert(mapOk, 'normalizeWsWithMap indices point at the matching source characters');
  assert(normalizeWsWithMap('').norm === '' && normalizeWsWithMap('  \n ').norm === '', 'normalizeWsWithMap handles empty and blank text');

  // Piece ranges: every speech piece is found in the normalized copy, in order, and converts
  // back to the shown text (English PDF style text included).
  const page = 'Position title: Automation & Robotics Engineer\n\nJob Purpose:\nDesign, develop, and implement automated solutions and robotics processes to optimize IT systems and workflows. Job Description: Automation Development.';
  const { norm: pnorm, map: pmap } = normalizeWsWithMap(page);
  const pieces = splitTextForSpeech(pnorm);
  assert(pieces.length > 1, 'a real page splits into several speech pieces');
  let cursor = 0;
  let rangesOk = true;
  for (const pc of pieces) {
    const idx = pnorm.indexOf(pc, cursor);
    if (idx < 0) { rangesOk = false; break; }
    cursor = idx + pc.length;
    if (page.slice(pmap[idx], pmap[idx + pc.length - 1] + 1).replace(/\s+/g, ' ') !== pc) { rangesOk = false; break; }
  }
  assert(rangesOk, 'every piece maps back to the matching slice of the shown page');

  // Word tracking across piece boundaries in normalized space, converted to shown-text indices.
  const tracker = new WordTracker(pnorm);
  const first = pieces[0];
  const wr = tracker.next(first, 0);
  assert(wr !== null && page.slice(pmap[wr.start], pmap[wr.end - 1] + 1) === wordAt(first, 0), 'a word event on the first piece highlights the real word on the page');
  const last = pieces[pieces.length - 1];
  const wLast = wordAt(last, last.lastIndexOf(' ') + 1);
  const wr2 = tracker.next(last, last.lastIndexOf(' ') + 1);
  assert(wr2 !== null && page.slice(pmap[wr2.start], pmap[wr2.end - 1] + 1) === wLast, 'a word event on a later piece still lands on the right word');

  // Arabic page text folds and maps the same way.
  const arPage = 'صفحة واحد.\nهذا نص عربي   للاختبار.';
  const { norm: anorm, map: amap } = normalizeWsWithMap(arPage);
  const aPieces = splitTextForSpeech(anorm);
  const aTracker = new WordTracker(anorm);
  const aw = aTracker.next(aPieces[0], 0);
  assert(aw !== null && arPage.slice(amap[aw.start], amap[aw.end - 1] + 1) === 'صفحة', 'Arabic word tracking maps to the shown page too');

  return { passed, failed };
}
