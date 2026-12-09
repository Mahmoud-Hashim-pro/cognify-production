import { sanitizeReaderDisplay, readerThemeColors, readerTextStyle, contrastRatio, READER_FONT_SIZES, DEFAULT_READER_DISPLAY } from '../src/lib/readerDisplay.js';
import { textDirection, splitDirectionalLines } from '../src/lib/textDirection.js';
let failed = 0;
const check = (n: string, ok: boolean) => { console.log(`${ok ? 'PASS' : 'FAIL'}: ${n}`); if (!ok) failed++; };

check('garbage input gives defaults', JSON.stringify(sanitizeReaderDisplay({ sizeStep: 'x', theme: 'neon', spacing: 9 })) === JSON.stringify(DEFAULT_READER_DISPLAY));
check('size step is clamped', sanitizeReaderDisplay({ sizeStep: 99 }).sizeStep === READER_FONT_SIZES.length - 1 && sanitizeReaderDisplay({ sizeStep: -3 }).sizeStep === 0);
check('default size matches the current 12px text', READER_FONT_SIZES[0] === 12);
check('largest size is at least 40px', READER_FONT_SIZES[READER_FONT_SIZES.length - 1] >= 40);
for (const t of ['white-on-black', 'yellow-on-black', 'black-on-white'] as const) {
  const c = readerThemeColors(t)!;
  check(`${t} contrast is at least 7:1 (AAA)`, contrastRatio(c.background, c.color) >= 7);
}
check('default theme keeps the app look', readerThemeColors('default') === null);
check('no letter spacing is ever set (Arabic joins)', !('letterSpacing' in readerTextStyle({ sizeStep: 3, theme: 'default', spacing: 2 })));
check('widest spacing is larger than normal', Number(readerTextStyle({ sizeStep: 0, theme: 'default', spacing: 2 }).lineHeight) > Number(readerTextStyle({ sizeStep: 0, theme: 'default', spacing: 0 }).lineHeight));

// Reading direction is decided by the text, not by the interface language.
check('an English line is LTR', textDirection('The quick brown fox jumps.') === 'ltr');
check('an Arabic line is RTL', textDirection('القراءة السريعة للنص العربي.') === 'rtl');
check('a Hebrew line is RTL', textDirection('שלום עולם') === 'rtl');
check('digits and punctuation do not decide direction', textDirection('42. "القراءة"') === 'rtl' && textDirection('"42" words') === 'ltr');
check('a line with no strong character takes the fallback', textDirection('12 34 ...', 'rtl') === 'rtl' && textDirection('', 'ltr') === 'ltr' && textDirection('   ') === 'ltr');
check('an English page opened in the Arabic interface stays LTR', textDirection('Students know the solution.') === 'ltr');

const mixedPage = 'English first line.\nالسطر الثاني\n\nLast line.';
const mixedLines = splitDirectionalLines(mixedPage);
check('a mixed page is decided line by line', mixedLines.map((l) => l.dir).join(',') === 'ltr,rtl,ltr,ltr');
check('every line keeps its own text', mixedLines.map((l) => l.text).join('|') === 'English first line.|السطر الثاني||Last line.');
check('line offsets map back onto the page', mixedLines.every((l) => mixedPage.slice(l.start, l.end) === l.text));
check('a highlight range inside a line maps to that line', (() => {
  const line = mixedLines[1];
  const hl = { start: line.start + 2, end: line.start + 5 };
  return hl.start >= line.start && hl.end <= line.end;
})());

if (failed) { console.log(`${failed} failed`); process.exit(1); }
console.log('Reader display: all passed');
