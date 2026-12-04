/**
 * Unified Arabic Braille mapping regression test (Esraa, Dec 2026).
 *
 * Locks convertTextToBrailleUnicode letter-by-letter against the Unified Arabic
 * Braille standard (the table liblouis uses, published by Mada Qatar:
 * https://braille.mada.org.qa/braille-module-1-reference/ - matches World
 * Braille Usage, 3rd ed., "Unified Arabic").
 *
 * The previous table mapped ح, ذ, و, أ, إ to wrong cells, had no hamza
 * carriers, no harakat, and emitted digits without the number sign, so blind
 * users read wrong words. These assertions make that class of error fail CI.
 */

import { convertTextToBrailleUnicode } from '../src/lib/audioDocumentIntelligenceEngine.js';

let passed = 0;
let failed = 0;

function assert(condition: boolean, message: string): void {
  if (condition) {
    passed++;
    console.log(`  [PASS] ${message}`);
  } else {
    failed++;
    console.error(`  [FAIL] ${message}`);
  }
}

// The Unified Arabic Braille alphabet, letter -> expected single cell.
const ARABIC_ALPHABET: Array<[string, string, string]> = [
  ['ا', '\u2801', 'alef'], ['ب', '\u2803', 'baa'], ['ت', '\u281E', 'taa'],
  ['ث', '\u2839', 'thaa'], ['ج', '\u281A', 'jeem'], ['ح', '\u2831', '7aa'],
  ['خ', '\u282D', 'khaa'], ['د', '\u2819', 'dal'], ['ذ', '\u282E', 'thal'],
  ['ر', '\u2817', 'raa'], ['ز', '\u2835', 'zay'], ['س', '\u280E', 'seen'],
  ['ش', '\u2829', 'sheen'], ['ص', '\u282F', 'saad'], ['ض', '\u282B', 'daad'],
  ['ط', '\u283E', 'ttaa'], ['ظ', '\u283F', 'zhaa'], ['ع', '\u2837', '3ain'],
  ['غ', '\u2823', 'ghain'], ['ف', '\u280B', 'faa'], ['ق', '\u281F', 'qaaf'],
  ['ك', '\u2805', 'kaf'], ['ل', '\u2807', 'lam'], ['م', '\u280D', 'meem'],
  ['ن', '\u281D', 'noon'], ['ه', '\u2813', 'haa'], ['و', '\u283A', 'waw'],
  ['ي', '\u280A', 'yaa'],
];

const HAMZA_FORMS: Array<[string, string, string]> = [
  ['ء', '\u2804', 'hamza'], ['آ', '\u281C', 'alef madda'], ['أ', '\u280C', 'alef hamza above'],
  ['ؤ', '\u2833', 'waw hamza'], ['إ', '\u2828', 'alef hamza below'], ['ئ', '\u283D', 'yaa hamza'],
  ['ى', '\u2815', 'alef maqsoura'], ['ة', '\u2821', 'taa marbouta'],
];

const HARAKAT: Array<[string, string, string]> = [
  ['َ', '\u2802', 'fatha'], ['ً', '\u2806', 'tanween fath'],
  ['ِ', '\u2811', 'kasra'], ['ٍ', '\u2814', 'tanween kasr'],
  ['ُ', '\u2825', 'damma'], ['ٌ', '\u2822', 'tanween damm'],
  ['ْ', '\u2812', 'sukoun'],
];

export async function runBrailleUnifiedArabicMappingVerification(): Promise<{ passed: number; failed: number }> {
  passed = 0;
  failed = 0;
  console.log('\n[Unified Arabic Braille Mapping Regression]');

  for (const [letter, cell, name] of ARABIC_ALPHABET) {
    assert(
      convertTextToBrailleUnicode(letter) === cell,
      `Arabic letter ${letter} (${name}) -> ${cell}`
    );
  }

  for (const [letter, cell, name] of HAMZA_FORMS) {
    assert(
      convertTextToBrailleUnicode(letter) === cell,
      `Hamza form ${letter} (${name}) -> ${cell}`
    );
  }

  for (const [mark, cell, name] of HARAKAT) {
    assert(
      convertTextToBrailleUnicode(mark) === cell,
      `Harka ${name} -> ${cell}`
    );
  }

  // Shadda is written BEFORE the consonant it doubles.
  assert(
    convertTextToBrailleUnicode('مّ') === '\u2820\u280D',
    'Shadda precedes its consonant (مّ -> shadda + meem)'
  );

  // Lam-alef ligature is a single cell.
  assert(
    convertTextToBrailleUnicode('لا') === '\u2827',
    'Lam-alef ligature -> single cell U+2827'
  );

  // Digits: number sign once per run, then a-j cells (French convention).
  assert(
    convertTextToBrailleUnicode('123') === '\u283C\u2801\u2803\u2809',
    'Western digits get the number sign (123 -> ⠼⠁⠃⠉)'
  );
  assert(
    convertTextToBrailleUnicode('٤٢') === '\u283C\u2819\u2803',
    'Arabic-Indic digits get the number sign (٤٢ -> ⠼⠙⠃)'
  );

  // Words a blind user actually reads.
  assert(
    convertTextToBrailleUnicode('حب') === '\u2831\u2803',
    'Word حب converts to ⠱⠃'
  );
  assert(
    convertTextToBrailleUnicode('ولد') === '\u283A\u2807\u2819',
    'Word ولد converts to ⠺⠇⠙'
  );
  assert(
    convertTextToBrailleUnicode('قراءة') === '\u281F\u2817\u2801\u2804\u2821',
    'Word قراءة converts to ⠟⠗⠁⠄⠡'
  );

  console.log(`Braille mapping: ${passed} passed, ${failed} failed`);
  return { passed, failed };
}
