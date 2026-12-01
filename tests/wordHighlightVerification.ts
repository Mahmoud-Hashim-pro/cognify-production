import { wordAt, findWordRange, WordTracker } from '../src/lib/wordHighlight.js';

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

  return { passed, failed };
}
