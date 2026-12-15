/**
 * Rafiqi — Nocturne design system verification
 *
 * The app ships one dark palette: near-black field, one champagne accent,
 * warm ink. This test fails if a legacy blue token creeps back in.
 */

import { RAFIQI_COLORS } from '../src/config/theme';

export function runUnifiedBlueThemeVerification(): { passed: number; failed: number } {
let passed = 0;
let failed = 0;

function assert(condition: boolean, message: string): void {
  if (condition) {
    console.log(`  PASS: ${message}`);
    passed++;
  } else {
    console.error(`  FAIL: ${message}`);
    failed++;
  }
}

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function luminance(hex: string): number {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function ratio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return Number(((hi + 0.05) / (lo + 0.05)).toFixed(2));
}

const FIELD = '#08080A';

// 1. Nocturne tokens
assert(RAFIQI_COLORS.primary === '#C9A227', 'Primary accent is champagne #C9A227');
assert(RAFIQI_COLORS.primaryDark === '#B08F1F', 'Primary hover is #B08F1F');
assert(RAFIQI_COLORS.primaryMuted === '#E4C766', 'Accent ink on dark is #E4C766');
assert(RAFIQI_COLORS.error === '#C43D4D', 'Danger stays red #C43D4D');

// 2. No legacy blue left anywhere in the token object
const legacy = ['#1769AA', '#0D4778', '#4B9FE1', '#38BDF8', '#0A2342', '#24476F', '#0F172A'];
const flat = Object.values(RAFIQI_COLORS).join(' ').toUpperCase();
for (const hex of legacy) {
  assert(!flat.includes(hex), `No legacy blue token ${hex}`);
}

// 3. Contrast floors on the Nocturne field (4.5:1 for text, 3:1 for UI edges)
assert(ratio(RAFIQI_COLORS.primary, FIELD) >= 4.5, `Champagne on field is ${ratio(RAFIQI_COLORS.primary, FIELD)}:1 (>= 4.5)`);
assert(ratio('#F4F1EA', FIELD) >= 4.5, `Primary ink on field is ${ratio('#F4F1EA', FIELD)}:1 (>= 4.5)`);
assert(ratio('#A7A7AD', FIELD) >= 4.5, `Secondary ink on field is ${ratio('#A7A7AD', FIELD)}:1 (>= 4.5)`);
assert(ratio('#B08F1F', FIELD) >= 3, `Hover accent edge on field is ${ratio('#B08F1F', FIELD)}:1 (>= 3)`);

// 4. Danger text stays legible
assert(ratio('#E58F99', FIELD) >= 4.5, `Danger ink on field is ${ratio('#E58F99', FIELD)}:1 (>= 4.5)`);

console.log(`\n${passed} passed, ${failed} failed`);
return { passed, failed };
}

runUnifiedBlueThemeVerification();
