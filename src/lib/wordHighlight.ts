/**
 * Word highlight that follows read-aloud. It only ever uses real word-position events from the
 * phone's voice. With no events (many Android voices send none) nothing is highlighted and the
 * speech is untouched. The spoken text can differ slightly from the shown text (cleaned
 * markdown, pauses added), so the spoken word is looked up forward in the shown text.
 */

export interface WordRange { start: number; end: number }

/** The word that starts at (or right after) charIndex in the text the voice was given. */
export function wordAt(spokenText: string, charIndex: number): string {
  if (!spokenText || !Number.isFinite(charIndex) || charIndex < 0 || charIndex >= spokenText.length) return "";
  const m = /[\p{L}\p{N}]+/u.exec(spokenText.slice(charIndex));
  return m ? m[0] : "";
}

/** Find `word` in `display` at or after `cursor`. Returns null when it is not there (no highlight). */
export function findWordRange(display: string, word: string, cursor: number): WordRange | null {
  if (!display || !word) return null;
  const from = Math.max(0, Math.min(cursor, display.length));
  const re = /[\p{L}\p{N}]+/gu;
  re.lastIndex = from;
  let m: RegExpExecArray | null;
  // Only look a short way ahead so a stray match far away is never highlighted.
  const limit = from + 400;
  while ((m = re.exec(display)) !== null) {
    if (m.index > limit) return null;
    if (m[0] === word) return { start: m.index, end: m.index + word.length };
  }
  return null;
}

/**
 * Collapses whitespace the same way splitTextForSpeech does (runs become one space, edges
 * trimmed) and keeps, for every character of the normalized copy, its index in the source.
 * Speech pieces are located in the normalized copy; the map converts their ranges back to the
 * text shown on screen, so highlighting lands on the real letters.
 */
export function normalizeWsWithMap(src: string): { norm: string; map: number[] } {
  let norm = '';
  const map: number[] = [];
  let pendingSpace = -1;
  for (let i = 0; i < src.length; i++) {
    if (/\s/.test(src[i])) {
      if (norm.length > 0 && pendingSpace < 0) pendingSpace = i;
      continue;
    }
    if (pendingSpace >= 0) {
      norm += ' ';
      map.push(pendingSpace);
      pendingSpace = -1;
    }
    norm += src[i];
    map.push(i);
  }
  return { norm, map };
}

/** Keeps the moving cursor for one text. */
export class WordTracker {
  private cursor = 0;
  constructor(private display: string) {}
  setText(display: string): void { this.display = display; this.cursor = 0; }
  reset(): void { this.cursor = 0; }
  next(spokenText: string, charIndex: number): WordRange | null {
    const r = findWordRange(this.display, wordAt(spokenText, charIndex), this.cursor);
    if (r) this.cursor = r.end;
    return r;
  }
}
