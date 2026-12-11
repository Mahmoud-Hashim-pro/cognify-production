/**
 * Sanitizes visual descriptions for both on-screen display and spoken output:
 * - Strips robotic labels like "**Hazards:** None", "**Visible Text:** None", "**Scene Description:**"
 * - Drops Markdown images, Markdown link targets and generated-image URLs, so no image
 *   URL is ever shown, copied or spoken as a long line of percent-encoded prompt text
 * - Drops "Hazards: None" boilerplate instead of rewriting it: the app never tells
 *   the user that an area is free of hazards (that is a safety claim it cannot make).
 * - Strips markdown formatting (asterisks, bullet dashes, backticks)
 * - Removes spoken symbol words (asterisk, star, استريك, نجمة)
 * - Preserves math operators (+, -, =), numbers, currency symbols, and programming terms
 */
import { L } from './translations';

/**
 * Removes generated-image links from any answer text: whole Markdown images, the
 * target of a Markdown link, pollinations prompt URLs and bare image-file links.
 *
 * The generated image is delivered as an attachment and rendered by the app, so
 * its URL is noise in text that a person reads, hears or copies. A URL printed on
 * the page itself (OCR of a poster, a label, a document) is real content and is
 * left alone, which is why this does not drop every http(s) token.
 *
 * Shared by the vision cleaner (display, extracted text, clipboard) and the chat
 * answer copy button, so there is one rule rather than two drifting copies.
 */
export function stripGeneratedImageLinks(text: string): string {
  return (text || '')
    // Markdown image. The alt text and the URL can both contain parentheses
    // (the pollinations prompt is percent-encoded but keeps them), so the
    // closing paren is matched with balanced nesting instead of the first ")".
    .replace(/!\[[^\]]*\]\((?:[^()]|\([^()]*\))*\)/g, '')
    // Markdown link: keep the words, drop the target.
    .replace(/\[([^\]]*)\]\(\s*https?:\/\/[^)]*\)/g, '$1')
    .replace(/https?:\/\/(?:image\.)?pollinations\.ai\/\S*/gi, '')
    .replace(/https?:\/\/\S+\.(?:png|jpe?g|gif|webp|svg)\b\S*/gi, '');
}

export function cleanVisionDescription(raw: string, lang: 'ar' | 'en' | 'fr' = 'en'): string {
  if (!raw) return '';
  return stripGeneratedImageLinks(raw)
    // The chat prompt asks the model to end with a :::micro-check directive for
    // the chat UI to render. A vision answer is spoken and printed as plain text,
    // so the raw block reached the user: a screen reader read the JSON out loud.
    .replace(/:::\s*micro-check[\s\S]*?:::/gi, '')
    .replace(/:::\s*[a-z-]+[\s\S]*?:::/gi, '')
    .replace(/\[Signs:.*?\]/g, '')
    // English robotic boilerplate
    .replace(/\*\*Hazards:\*\*\s*(None detected[^\n.]*|None[^\n.]*)[.]?/gi, '')
    .replace(/Hazards:\s*(None detected[^\n.]*|None[^\n.]*)[.]?/gi, '')
    .replace(/\*\*Visible Text:\*\*\s*(None[^\n.]*|N\/A[^\n.]*)[.]?/gi, '')
    .replace(/Visible Text:\s*(None[^\n.]*|N\/A[^\n.]*)[.]?/gi, '')
    .replace(/\*\*(Scene Description|Description):\*\*/gi, '')
    .replace(/(Scene Description|Description):/gi, '')
    .replace(/\*\*(Lecture Summary|Summary|Key Points):\*\*/gi, '')
    .replace(/(Lecture Summary|Summary|Key Points):/gi, '')
    // Arabic robotic boilerplate
    .replace(/\*\*المخاطر:\*\*\s*(لا توجد[^\n.]*|لا يوجد[^\n.]*)[.]?/gi, '')
    .replace(/المخاطر:\s*(لا توجد[^\n.]*|لا يوجد[^\n.]*)[.]?/gi, '')
    .replace(/\*\*النصوص( المكتوبة)?:\*\*\s*(لا توجد[^\n.]*|لا يوجد[^\n.]*)[.]?/gi, '')
    .replace(/النصوص( المكتوبة)?:\s*(لا توجد[^\n.]*|لا يوجد[^\n.]*)[.]?/gi, '')
    .replace(/\*\*(وصف المشهد|الوصف):\*\*/gi, '')
    .replace(/(وصف المشهد|الوصف):/gi, '')
    .replace(/\*\*(ملخص المحاضرة|الملخص|النقاط الرئيسية):\*\*/gi, '')
    .replace(/(ملخص المحاضرة|الملخص|النقاط الرئيسية):/gi, '')
    // French robotic boilerplate
    .replace(/\*\*Dangers?:\*\*\s*(Aucun[^\n.]*)[.]?/gi, '')
    .replace(/Dangers?:\s*(Aucun[^\n.]*)[.]?/gi, '')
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
