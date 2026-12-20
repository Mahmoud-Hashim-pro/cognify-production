/**
 * Cleans text that came out of OCR on a scanned book, before it is read aloud.
 *
 * Rules only, on the device, no AI and no network. It never invents words: it
 * removes page numbers, headers and footers that repeat on most pages, drops
 * lines that are only scanner noise, and joins lines that belong to the same
 * sentence so the voice does not stop at every line break. The original OCR
 * text is kept by the caller; this only produces the text that is read.
 */

export interface CleanedPage {
  page: number;
  text: string;
}

export interface CleanStats {
  pageNumbersRemoved: number;
  repeatedLinesRemoved: number;
  noiseLinesRemoved: number;
}

const ARABIC_INDIC = '٠-٩۰-۹';
const PAGE_NUMBER_LINE = new RegExp(`^[\\s\\-–—.()\\[\\]|]*[0-9${ARABIC_INDIC}]{1,4}[\\s\\-–—.()\\[\\]|]*$`);
const HAS_LETTER_OR_DIGIT = new RegExp(`[A-Za-z\\u0621-\\u064A0-9${ARABIC_INDIC}]`);
const SENTENCE_END = /[.!?؟؛:…»"”)]\s*$/;
const TATWEEL = /\u0640/g;

function normalizeLine(line: string): string {
  return line.replace(TATWEEL, '').replace(/[ \t\u00a0]+/g, ' ').trim();
}

/** Key used to compare header/footer lines across pages (digits ignored). */
function repeatKey(line: string): string {
  return line.replace(new RegExp(`[0-9${ARABIC_INDIC}]+`, 'g'), '#').replace(/\s+/g, ' ').trim();
}

/** Joins the lines of one cleaned page into readable paragraphs. */
function joinLines(lines: string[]): string {
  const paragraphs: string[] = [];
  let current = '';
  const flush = () => {
    if (current.trim()) paragraphs.push(current.trim());
    current = '';
  };
  for (const raw of lines) {
    if (raw === '') {
      flush();
      continue;
    }
    if (!current) {
      current = raw;
    } else if (/[A-Za-z]-$/.test(current) && /^[a-z]/.test(raw)) {
      current = current.slice(0, -1) + raw; // hyphenated English word split across lines
    } else if (SENTENCE_END.test(current)) {
      current += '\n' + raw; // a sentence ended: keep the line break as a pause
    } else {
      current += ' ' + raw;
    }
  }
  flush();
  return paragraphs.join('\n\n');
}

export function cleanScannedBook(pages: Array<{ page: number; text: string }>): { pages: CleanedPage[]; stats: CleanStats } {
  const stats: CleanStats = { pageNumbersRemoved: 0, repeatedLinesRemoved: 0, noiseLinesRemoved: 0 };

  const split = pages.map((p) => ({
    page: p.page,
    lines: (p.text || '').split(/\r?\n/).map(normalizeLine),
  }));

  // Lines that sit at the top or bottom of at least 40% of pages (min 4 pages)
  // are running headers or footers.
  const repeatedKeys = new Set<string>();
  if (split.length >= 4) {
    const counts = new Map<string, number>();
    for (const p of split) {
      const nonEmpty = p.lines.filter((l) => l !== '');
      const edge = new Set<string>([...nonEmpty.slice(0, 2), ...nonEmpty.slice(-2)]);
      for (const line of edge) {
        if (line.length === 0 || line.length > 60) continue;
        const key = repeatKey(line);
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    }
    for (const [key, count] of counts) {
      if (count >= Math.max(4, Math.ceil(split.length * 0.4)) && HAS_LETTER_OR_DIGIT.test(key.replace(/#/g, ''))) {
        repeatedKeys.add(key);
      }
    }
  }

  const cleaned = split.map((p) => {
    const kept: string[] = [];
    const nonEmptyIdx = p.lines.map((l, i) => (l !== '' ? i : -1)).filter((i) => i >= 0);
    const edgeIdx = new Set<number>([...nonEmptyIdx.slice(0, 2), ...nonEmptyIdx.slice(-2)]);
    p.lines.forEach((line, i) => {
      if (line === '') {
        kept.push('');
        return;
      }
      if (edgeIdx.has(i) && PAGE_NUMBER_LINE.test(line)) {
        stats.pageNumbersRemoved++;
        return;
      }
      if (!HAS_LETTER_OR_DIGIT.test(line)) {
        stats.noiseLinesRemoved++;
        return;
      }
      if (edgeIdx.has(i) && repeatedKeys.has(repeatKey(line))) {
        stats.repeatedLinesRemoved++;
        return;
      }
      kept.push(line);
    });
    return { page: p.page, text: joinLines(kept) };
  });

  return { pages: cleaned, stats };
}
