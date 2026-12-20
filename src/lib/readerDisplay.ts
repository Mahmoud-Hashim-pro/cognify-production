/**
 * Reading display options for the document reader (low vision): text size,
 * colours with strong contrast, and spacing. A device-only preference saved in
 * localStorage. Letter spacing is not offered: it breaks the joined letters of
 * Arabic, so spacing means line height and word spacing only.
 */

export type ReaderTheme = 'default' | 'white-on-black' | 'yellow-on-black' | 'black-on-white';

export interface ReaderDisplay {
  /** Index into READER_FONT_SIZES. */
  sizeStep: number;
  theme: ReaderTheme;
  /** 0 normal, 1 wide, 2 widest. */
  spacing: 0 | 1 | 2;
}

export const READER_FONT_SIZES = [12, 14, 16, 18, 22, 26, 32, 40] as const;
export const DEFAULT_READER_DISPLAY: ReaderDisplay = { sizeStep: 0, theme: 'default', spacing: 0 };

const KEY = 'rafiqi_reader_display_v1';
const THEMES: ReaderTheme[] = ['default', 'white-on-black', 'yellow-on-black', 'black-on-white'];

export function sanitizeReaderDisplay(raw: any): ReaderDisplay {
  const sizeStep = Number.isInteger(raw?.sizeStep) ? Math.min(READER_FONT_SIZES.length - 1, Math.max(0, raw.sizeStep)) : 0;
  const theme: ReaderTheme = THEMES.includes(raw?.theme) ? raw.theme : 'default';
  const spacing = raw?.spacing === 1 || raw?.spacing === 2 ? raw.spacing : 0;
  return { sizeStep, theme, spacing };
}

export function loadReaderDisplay(): ReaderDisplay {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? sanitizeReaderDisplay(JSON.parse(raw)) : { ...DEFAULT_READER_DISPLAY };
  } catch {
    return { ...DEFAULT_READER_DISPLAY };
  }
}

export function saveReaderDisplay(d: ReaderDisplay): void {
  try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* storage full or blocked */ }
}

export function readerTextStyle(d: ReaderDisplay): Record<string, string | number> {
  const style: Record<string, string | number> = {
    fontSize: `${READER_FONT_SIZES[d.sizeStep]}px`,
    lineHeight: [1.7, 2.1, 2.5][d.spacing],
    wordSpacing: ['0em', '0.2em', '0.4em'][d.spacing],
  };
  return style;
}

/** Colours for the page box, or null to keep the app's normal look. */
export function readerThemeColors(theme: ReaderTheme): { background: string; color: string; border: string } | null {
  switch (theme) {
    case 'white-on-black': return { background: '#000000', color: '#FFFFFF', border: '#FFFFFF' };
    case 'yellow-on-black': return { background: '#000000', color: '#FFEB3B', border: '#FFEB3B' };
    case 'black-on-white': return { background: '#FFFFFF', color: '#000000', border: '#000000' };
    default: return null;
  }
}

/** WCAG relative-luminance contrast ratio between two #RRGGBB colours. */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const n = parseInt(hex.slice(1), 16);
    const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
