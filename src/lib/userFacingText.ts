/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Rafiqi (رفيقي) — Labels that are safe to show a user
 *
 * Two screens used to print a machine value where a person expected a label:
 * the reply composer handed back a fill-in-the-blanks template as if it were a
 * drafted reply, and the tutor's quiz card printed its internal concept id when
 * the concept was not one of ours. Both rules live here so they can be checked
 * without rendering a screen (Esraa, Dec 2026).
 */

import { getConcept } from './conceptGraph';
import { L } from './translations';

/**
 * Square-bracket text in a drafted reply is scaffolding left over from the model,
 * not something the user wrote. Find it so the screen can name what is still blank
 * instead of passing a template off as a finished reply.
 */
export function findPlaceholderBlanks(text: string): string[] {
  if (!text) return [];
  const found = text.match(/\[[^\]\n]{0,60}\]/g) || [];
  return Array.from(new Set(found));
}

/**
 * The badge on the tutor's quiz card names the concept the check covers. When the
 * AI's concept is not one of ours, that id is an internal identifier (a slug, a
 * code, sometimes a bare number like "q1"), so there is no readable label to show:
 * return null and leave the badge off rather than printing the id at the student.
 */
export function conceptBadgeText(conceptId: string | undefined, isAr: boolean, isFr: boolean): string | null {
  if (!conceptId) return null;
  const node = getConcept(conceptId);
  if (!node) return null;
  return isAr ? node.nameAr : isFr ? node.nameEn : L(node.nameEn);
}

/**
 * The readable name of a concept we hold a node for, in the reader's language.
 * Anything else returns null: an internal id is not a label, so the caller leaves
 * it out rather than de-slugging it onto the screen.
 */
export function conceptDisplayName(conceptId: string | undefined, isAr: boolean, isFr: boolean): string | null {
  return conceptBadgeText(conceptId, isAr, isFr);
}

/**
 * The message the retention warm-up banner sends on the student's behalf when they
 * tap the 30-second refresher. It used to name the concept by its internal key, so
 * the student read "(asymptotic_complexity)" in their own message, a screen reader
 * announced the underscore, and the model received the key and could echo it back.
 * Name the concept only when we hold a readable name for it; otherwise ask for the
 * refresher without naming it at all.
 */
export function retentionRefresherPrompt(conceptName: string | null | undefined, isAr: boolean, isFr: boolean): string {
  const name = conceptName && conceptName.trim() ? conceptName.trim() : null;
  if (isAr) {
    return name
      ? `أريد اختبار استرجاع سريع مدته 30 ثانية لتثبيت مفهوم "${name}". اختبرني بسؤال مباشر.`
      : 'أريد اختبار استرجاع سريع مدته 30 ثانية لتثبيت هذا المفهوم. اختبرني بسؤال مباشر.';
  }
  if (isFr) {
    return name
      ? `Je souhaite faire une réactivation rapide de 30 secondes pour consolider le concept "${name}". Pose-moi une question.`
      : 'Je souhaite faire une réactivation rapide de 30 secondes pour consolider ce concept. Pose-moi une question.';
  }
  return name
    ? `I'd like a 30-second quick retrieval refresher to consolidate the concept "${name}". Give me a quick question.`
    : `I'd like a 30-second quick retrieval refresher to consolidate this concept. Give me a quick question.`;
}
