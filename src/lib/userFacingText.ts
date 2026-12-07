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
