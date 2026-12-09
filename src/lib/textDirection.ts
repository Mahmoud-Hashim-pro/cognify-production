/**
 * Base text direction for a run of text.
 *
 * The reader used to take its direction from the app language, so an English
 * document opened in the Arabic interface was laid out right to left: lines
 * broke mid-word and the full stop jumped to the start of the line. Direction
 * belongs to the text, not to the interface, and a page can hold both
 * languages, so it is decided per line here instead.
 *
 * The rule is the one the Unicode Bidirectional Algorithm uses for the base
 * direction of a paragraph (UAX #9, P2/P3): the first strong character that is
 * not a digit or punctuation decides, and a line with no strong character
 * falls back to the caller's choice.
 */

export type TextDirection = 'rtl' | 'ltr';

/** Hebrew, Arabic, Syriac, Thaana, N'Ko, Samaritan, Arabic presentation forms, historic RTL scripts. */
const RTL_CHAR = /[\u0591-\u08FF\uFB1D-\uFDFD\uFE70-\uFEFC\u{10800}-\u{10FFF}\u{1E800}-\u{1EFFF}]/u;
/** Any letter (not a digit: digits are direction-neutral in the bidi algorithm). */
const STRONG_LETTER = /\p{L}/u;

/** Direction of the first strong character in the text, or null when it has none. */
export function firstStrongDirection(text: string): TextDirection | null {
  for (const char of text) {
    if (RTL_CHAR.test(char)) return 'rtl';
    if (STRONG_LETTER.test(char)) return 'ltr';
  }
  return null;
}

/** Direction for one run of text, falling back when the run has no strong character. */
export function textDirection(text: string, fallback: TextDirection = 'ltr'): TextDirection {
  return firstStrongDirection(text) ?? fallback;
}

export interface DirectionalLine {
  /** The line without its newline. */
  text: string;
  dir: TextDirection;
  /** Offset of the line's first character in the whole text. */
  start: number;
  /** Offset just past the line's last character in the whole text. */
  end: number;
}

/**
 * Split text into its lines, each with the direction its own characters call
 * for, keeping offsets so a caller can still map a highlight range onto them.
 */
export function splitDirectionalLines(text: string, fallback: TextDirection = 'ltr'): DirectionalLine[] {
  const lines: DirectionalLine[] = [];
  let start = 0;
  for (;;) {
    const newline = text.indexOf('\n', start);
    const end = newline === -1 ? text.length : newline;
    const line = text.slice(start, end);
    lines.push({ text: line, dir: textDirection(line, fallback), start, end });
    if (newline === -1) break;
    start = newline + 1;
  }
  return lines;
}
