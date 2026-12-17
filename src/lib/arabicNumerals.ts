/**
 * Arabic-Indic digits for the home page (Esraa, Dec 2026).
 *
 * Her rule: every number on the home page is written ٠١٢٣٤٥٦٧٨٩ — counts, dates
 * and clock times included — so a page read in Arabic never flips between two
 * digit sets. Dates and times are formatted from explicit tables rather than
 * from Intl so the output cannot drift with the browser's ICU build.
 */

const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

/** 37 -> "٣٧". Leaves non-digit characters alone. */
export function toArabicIndic(value: string | number): string {
  return String(value).replace(/[0-9]/g, (d) => AR_DIGITS[Number(d)]);
}

const AR_WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

const AR_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

/**
 * The user's own day, in Cairo, whatever timezone the device is set to.
 *
 * Esraa, 17 Dec: the home header read «الخميس ١٧ ديسمبر · New York City» on a
 * machine sitting in another timezone. The app is hers, in Cairo: the header
 * names the Cairo day and no city at all.
 */
export function cairoDay(now: Date = new Date()): Date {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    const y = get('year');
    const m = get('month');
    const d = get('day');
    if (y && m && d) return new Date(y, m - 1, d, 12, 0, 0);
  } catch {}
  return now;
}

/** "الثلاثاء ١٥ ديسمبر" */
export function arabicDateLabel(date: Date): string {
  return `${AR_WEEKDAYS[date.getDay()]} ${toArabicIndic(date.getDate())} ${AR_MONTHS[date.getMonth()]}`;
}

/** "٩:٤٠ م" */
export function arabicClockLabel(date: Date): string {
  const hour24 = date.getHours();
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${toArabicIndic(hour12)}:${toArabicIndic(minutes)} ${hour24 < 12 ? 'ص' : 'م'}`;
}

/** "اليوم ٩:٤٠ م" / "أمس ٩:٤٠ م" / "الاثنين ١٤ ديسمبر" */
export function arabicRecentLabel(date: Date, now: Date = new Date()): string {
  const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((dayStart(now) - dayStart(date)) / 86_400_000);
  if (days <= 0) return `اليوم ${arabicClockLabel(date)}`;
  if (days === 1) return `أمس ${arabicClockLabel(date)}`;
  return arabicDateLabel(date);
}
