/**
 * The full stop at the end of an English line inside an Arabic PDF.
 *
 * The fixture is a real one-page PDF exported from LibreOffice with the
 * paragraph direction set to right-to-left: an Arabic line, then the English
 * line "TCP is reliable and UDP is faster." In that layout the stop is a
 * direction-neutral character at the end of a left-to-right run inside a
 * right-to-left paragraph, so the producer draws it at the left edge of the
 * English words. pdftotext -bbox on the same file puts the stop's box at
 * xMin 56.7, left of "TCP" at 59.8, and pdftotext -raw reads the page as the
 * stop, then the English sentence. The file is laid out the way a sound
 * right-to-left document is laid out; what was wrong is the reader's
 * reconstruction, which read the page back in visual order and showed
 * ".TCP is reliable and UDP is faster".
 */
import fs from 'fs';
import path from 'path';
import { pdfItemsToPageText } from '../src/lib/documentExtractor.js';

let failed = 0;
const check = (n: string, ok: boolean) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${n}`);
  if (!ok) failed++;
};

const fixture = path.join(process.cwd(), 'tests', 'fixtures', 'pdf-rtl-latin-line.pdf');
const pdfjs: any = await import('pdfjs-dist/legacy/build/pdf.mjs');
const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(fixture)), isEvalSupported: false }).promise;
const page = await doc.getPage(1);
const content = await page.getTextContent();
const items = (content.items as any[]).filter((item) => typeof item.str === 'string' && item.str.length > 0);
const lines = pdfItemsToPageText(items).split('\n').filter(Boolean);

const stopRun = items.find((item) => item.str === '.');
const englishRun = items.find((item) => item.str.startsWith('TCP'));
check('the fixture carries the stop and the English line as separate runs', Boolean(stopRun && englishRun));
check(
  'the file itself draws the stop to the left of the English words',
  Boolean(stopRun && englishRun && stopRun.transform[4] < englishRun.transform[4])
);

check('the page reads as two lines', lines.length === 2);
check('the English line keeps its full stop at the end', lines[1] === 'TCP is reliable and UDP is faster.');
check('the English line does not start with the stop', !lines[1]?.startsWith('.'));
check('the Arabic line keeps its own full stop at the end', lines[0] === 'القراءة السريعة للنص العربي.');

// A left-to-right line whose stop is already last, on a page that also holds
// right-to-left text, must come through untouched: this is the guard that keeps
// an English document from being read backwards.
const alreadyRight = [
  { str: 'TCP is reliable and UDP is faster.', transform: [12, 0, 0, 12, 60, 758], width: 158, height: 12, hasEOL: false },
  { str: 'الشبكات تنقل البيانات', transform: [12, 0, 0, 12, 60, 742], width: 140, height: 12, hasEOL: true },
];
const rightLines = pdfItemsToPageText(alreadyRight).split('\n').filter(Boolean);
check('an English line that already ends with its stop is left alone', rightLines[0] === 'TCP is reliable and UDP is faster.');

if (failed) {
  console.log(`${failed} failed`);
  process.exit(1);
}
console.log('PDF right-to-left line: all passed');
