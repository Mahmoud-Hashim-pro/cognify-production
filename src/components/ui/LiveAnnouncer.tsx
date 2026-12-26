/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * One polite live region for changes that happen INSIDE a screen: a form swapped
 * for another form, a tab or panel swapped for another panel. Route changes
 * already announce themselves through RouteAnnouncer; everything that changes
 * without changing the route had nothing to say, so a screen-reader user was
 * left on content that no longer existed. This is the same mechanism
 * (role="status", aria-live="polite", aria-atomic) for those in-page changes.
 */
import React from 'react';

export const LIVE_REGION_ID = 'rafiqi-live-region';

/** The one polite live region that in-page announcements are written into. */
export const LiveAnnouncer: React.FC = () => (
  <div
    id={LIVE_REGION_ID}
    role="status"
    aria-live="polite"
    aria-atomic="true"
    className="sr-only pointer-events-none"
  />
);

/**
 * Says one sentence to the screen reader without moving the user.
 *
 * The region is cleared first: writing the same sentence twice in a row is
 * silence in every screen reader, and a second "Reset link sent" must be heard.
 */
export function announcePolite(message: string): void {
  if (typeof document === 'undefined' || !message) return;
  const region = document.getElementById(LIVE_REGION_ID);
  if (!region) return;
  region.textContent = '';
  const write = () => {
    region.textContent = message;
  };
  if (typeof window !== 'undefined' && typeof window.setTimeout === 'function') {
    window.setTimeout(write, 40);
  } else {
    write();
  }
}

/**
 * Moves focus to the region that just appeared (or to a field that is wrong), so
 * the screen reader starts reading the new content instead of leaving the user
 * where the old content used to be. Focus falling to <body> is the bug this
 * exists to prevent.
 */
export function focusRegionById(id: string): void {
  if (typeof document === 'undefined') return;
  const el = document.getElementById(id);
  if (!el) return;
  if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
  el.focus({ preventScroll: false });
}

export default LiveAnnouncer;
