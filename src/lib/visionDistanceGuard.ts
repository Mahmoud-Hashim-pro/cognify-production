/**
 * Distance claims cannot come from a single photo.
 *
 * The vision tools used to answer with lines like «الكرسي على بعد متر واحد» and
 * «مسند الكرسي على بعد ٥٠ سم» from one frame. A blind user can reach for a chair
 * on the strength of that sentence, so the app must never state a measured
 * distance it did not measure.
 *
 * Two layers:
 *  1. The prompts no longer ask for a distance (see VisionCompanionView).
 *  2. Every model reply passes through `stripInventedDistances` before it is
 *     shown or spoken, so a distance cannot come back through the model.
 */

type Lang = 'ar' | 'en' | 'fr';

const NEAR: Record<Lang, string> = {
  ar: 'قريب منك',
  en: 'close to you',
  fr: 'près de vous',
};

/** Phrases that carry a number plus a length unit, in the three assistant languages. */
const DISTANCE_PATTERNS: RegExp[] = [
  // Arabic: «على بعد متر واحد», «على مسافة ٥٠ سم», «يبعد عنك حوالي ٢ متر»
  /(?:على\s+بعد|على\s+مسافة|بمسافة|يبعد\s+عنك|يبعد|المسافة\s+حوالي|مسافة)\s*(?:حوالي|حوالى|تقريباً|تقريبا|قرابة)?\s*[٠-٩\d]+(?:[.,][٠-٩\d]+)?\s*(?:سنتيمترات|سنتيمتر|سم|أمتار|مترين|متراً|مترا|متر|م|بوصة)?/g,
  // Arabic catch-all: a bare number plus a unit, e.g. «٤٠ سم»
  /[٠-٩\d]+(?:[.,][٠-٩\d]+)?\s*(?:سنتيمترات|سنتيمتر|سم|أمتار|مترين|متراً|مترا|متر)\b/g,
  // English: «about two meters away», «40 cm», «1.5 m away»
  /(?:about|around|approximately|approx\.?|roughly|nearly|some)?\s*\d+(?:\.\d+)?\s*(?:cm|centimet(?:er|re)s?|mm|millimet(?:er|re)s?|meters?|metres?|m|feet|foot|ft|inches|inch)\b(?:\s+(?:away|from you|in front of you))?/gi,
  // French: «à 40 cm», «à environ deux mètres»
  /\d+(?:[.,]\d+)?\s*(?:cm|mm|centimètres?|mètres?|m)\b(?:\s+de\s+vous)?/gi,
  // Spelled-out Arabic numbers that still name a unit: «متر واحد», «مترين»
  /(?:حوالي|حوالى|تقريباً|تقريبا)?\s*(?:متر\s+واحد|مترين|نصف\s+متر|ثلاثة\s+أمتار)/g,
];

/** True when the text states a measured distance. */
export function hasInventedDistance(text: string): boolean {
  if (!text) return false;
  return DISTANCE_PATTERNS.some((pattern) => {
    pattern.lastIndex = 0;
    const hit = pattern.test(text);
    pattern.lastIndex = 0;
    return hit;
  });
}

/**
 * Replaces every measured distance with a relative word the app can stand behind.
 * Everything else in the reply is left exactly as the model wrote it.
 */
export function stripInventedDistances(text: string, lang: Lang = 'ar'): string {
  if (!text) return '';
  let out = text;
  for (const pattern of DISTANCE_PATTERNS) {
    pattern.lastIndex = 0;
    out = out.replace(pattern, NEAR[lang]);
    pattern.lastIndex = 0;
  }
  // Collapse the doubled wording a replacement can leave behind: «قريب منك منك».
  out = out.replace(/\s{2,}/g, ' ').replace(/(قريب منك)(\s*منك)/g, '$1');
  return out.trim();
}

/**
 * Formats an observation time for display.
 *
 * The result card used to show «٠٥:٤٠ م» when the clock read 00:40. The stored
 * value can be seconds or milliseconds depending on where it was written, and a
 * twelve-hour string hides which one was used. This normalises the unit and
 * always prints a 24-hour clock, so the card shows the wall-clock time.
 */
export function formatObservationTime(timestamp: number | string | null | undefined, locale = 'ar-EG'): string {
  if (timestamp === null || timestamp === undefined || timestamp === '') return '';
  const raw = typeof timestamp === 'string' ? Number(timestamp) : timestamp;
  if (!Number.isFinite(raw) || raw <= 0) return '';
  // Anything below 1e12 is a seconds-based epoch, not milliseconds.
  const ms = raw < 1e12 ? raw * 1000 : raw;
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: false });
}
