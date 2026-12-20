import { sanitizeReaderDisplay, readerThemeColors, readerTextStyle, contrastRatio, READER_FONT_SIZES, DEFAULT_READER_DISPLAY } from '../src/lib/readerDisplay.js';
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
if (failed) { console.log(`${failed} failed`); process.exit(1); }
console.log('Reader display: all passed');
