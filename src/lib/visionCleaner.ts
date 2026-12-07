/**
 * Sanitizes visual descriptions for both on-screen display and spoken output:
 * - Strips robotic labels like "**Hazards:** None", "**Visible Text:** None", "**Scene Description:**"
 * - Drops Markdown images, Markdown link targets and generated-image URLs, so no image
 *   URL is ever shown, copied or spoken as a long line of percent-encoded prompt text
 * - Converts "Hazards: None" to "No hazards around you." / "مفيش أخطار حواليك."
 * - Strips markdown formatting (asterisks, bullet dashes, backticks)
 * - Removes spoken symbol words (asterisk, star, استريك, نجمة)
 * - Preserves math operators (+, -, =), numbers, currency symbols, and programming terms
 */
import { L } from './translations';
export function cleanVisionDescription(raw: string, lang: 'ar' | 'en' | 'fr' = 'en'): string {
  if (!raw) return '';
  return raw
    .replace(/\[Signs:.*?\]/g, '')
    // Never let a generated-image link reach the prose, the extracted-text panel,
    // the copied text or the spoken output: a Markdown image in a vision answer is
    // read out as a long line of percent-encoded pollinations prompt text instead of
    // being rendered, and it ends up pasted into whatever the user is writing.
    // A URL printed on the page itself (OCR of a poster, a label, a document) is
    // real content and is kept.
    .replace(/!\[[^\]]*\]\((?:[^()]|\([^()]*\))*\)/g, '')
    .replace(/\[([^\]]*)\]\(\s*https?:\/\/[^)]*\)/g, '$1')
    .replace(/https?:\/\/(?:image\.)?pollinations\.ai\/\S*/gi, '')
    .replace(/https?:\/\/\S+\.(?:png|jpe?g|gif|webp|svg)\b\S*/gi, '')
    // English robotic boilerplate
    .replace(/\*\*Hazards:\*\*\s*(None detected[^\n.]*|None[^\n.]*)[.]?/gi, 'No hazards around you.')
    .replace(/Hazards:\s*(None detected[^\n.]*|None[^\n.]*)[.]?/gi, 'No hazards around you.')
    .replace(/\*\*Visible Text:\*\*\s*(None[^\n.]*|N\/A[^\n.]*)[.]?/gi, '')
    .replace(/Visible Text:\s*(None[^\n.]*|N\/A[^\n.]*)[.]?/gi, '')
    .replace(/\*\*(Scene Description|Description):\*\*/gi, '')
    .replace(/(Scene Description|Description):/gi, '')
    .replace(/\*\*(Lecture Summary|Summary|Key Points):\*\*/gi, '')
    .replace(/(Lecture Summary|Summary|Key Points):/gi, '')
    // Arabic robotic boilerplate
    .replace(/\*\*المخاطر:\*\*\s*(لا توجد[^\n.]*|لا يوجد[^\n.]*)[.]?/gi, 'مفيش أخطار حواليك.')
    .replace(/المخاطر:\s*(لا توجد[^\n.]*|لا يوجد[^\n.]*)[.]?/gi, 'مفيش أخطار حواليك.')
    .replace(/\*\*النصوص( المكتوبة)?:\*\*\s*(لا توجد[^\n.]*|لا يوجد[^\n.]*)[.]?/gi, '')
    .replace(/النصوص( المكتوبة)?:\s*(لا توجد[^\n.]*|لا يوجد[^\n.]*)[.]?/gi, '')
    .replace(/\*\*(وصف المشهد|الوصف):\*\*/gi, '')
    .replace(/(وصف المشهد|الوصف):/gi, '')
    .replace(/\*\*(ملخص المحاضرة|الملخص|النقاط الرئيسية):\*\*/gi, '')
    .replace(/(ملخص المحاضرة|الملخص|النقاط الرئيسية):/gi, '')
    // French robotic boilerplate
    .replace(/\*\*Dangers?:\*\*\s*(Aucun[^\n.]*)[.]?/gi, 'Aucun danger autour de vous.')
    .replace(/Dangers?:\s*(Aucun[^\n.]*)[.]?/gi, 'Aucun danger autour de vous.')
    .replace(/\*\*Textes?( visibles?)?:\*\*\s*(Aucun[^\n.]*)[.]?/gi, '')
    .replace(/Textes?( visibles?)?:\s*(Aucun[^\n.]*)[.]?/gi, '')
    .replace(/\*\*(Description de la scène|Description):\*\*/gi, '')
    .replace(/(Description de la scène|Description):/gi, '')
    .replace(/\*\*(Résumé du cours|Résumé|Points clés):\*\*/gi, '')
    .replace(/(Résumé du cours|Résumé|Points clés):/gi, '')
    // Preserve programming languages with + or #
    .replace(/\bC\+\+/gi, lang === 'ar' ? 'سي بلس بلس' : L('C plus plus'))
    .replace(/\bC#/gi, lang === 'ar' ? 'سي شارب' : L('C sharp'))
    // Spoken symbol artifacts
    .replace(/(?:^|\s+)(asterisk|استريك|نجمة|بوليت)(?=\s+|$)/giu, ' ')
    // Technical HTTP status codes & error numbers (never utter status codes via TTS)
    .replace(/\(?رمز\s*401\)?/gi, '')
    .replace(/\(?(Status|Code):\s*401\)?/gi, '')
    // Markdown headers at start of line
    .replace(/^#+\s+/gm, '')
    // Bullet dashes and pluses at start of lines
    .replace(/^\s*[-•*+]\s+/gm, '')
    // Markdown formatting (*, _, `, ~) without stripping math plus (+), currency, or punctuation
    .replace(/[*_`~]/g, '')
    .replace(/\s+-\s+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
