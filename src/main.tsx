import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import AppGate from './AppGate.tsx';
import ErrorBoundary from './components/ErrorBoundary.tsx';
import {toast} from './components/Toast';
import SplashScreen from './components/SplashScreen';
import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/react';
import './index.css';
import {migrateCognifyStorageKeys} from './lib/storageKeyMigration';
import {isArabicActive} from './lib/translations';

// Rename legacy cognify_* storage keys to rafiqi_* before anything reads them.
migrateCognifyStorageKeys();

// ── DOM Mutation Safety Net for Translation & Screen Readers (TalkBack/VoiceOver) ──
// Prevents React from crashing with NotFoundError when external tools (Google Translate,
// TalkBack, accessibility extensions) reparent or wrap text nodes in the DOM.
if (typeof Node === 'function' && Node.prototype) {
  const originalRemoveChild = Node.prototype.removeChild;
  Node.prototype.removeChild = function <T extends Node>(child: T): T {
    if (child.parentNode !== this) {
      console.warn('[A11y/DOM] Suppressed invalid removeChild (parent mismatch caused by translation/screen-reader):', child, this);
      return child;
    }
    return originalRemoveChild.apply(this, arguments as any) as T;
  };

  const originalInsertBefore = Node.prototype.insertBefore;
  Node.prototype.insertBefore = function <T extends Node>(newNode: T, referenceNode: Node | null): T {
    if (referenceNode && referenceNode.parentNode !== this) {
      console.warn('[A11y/DOM] Suppressed invalid insertBefore (reference mismatch caused by translation/screen-reader):', referenceNode, this);
      return newNode;
    }
    return originalInsertBefore.apply(this, arguments as any) as T;
  };
}

// Real error tracking — lazy-loaded so it never bloats the initial bundle, and
// only active if VITE_SENTRY_DSN is configured. The DSN is a public client key.
const SENTRY_DSN = (import.meta as any).env?.VITE_SENTRY_DSN as string | undefined;
if (SENTRY_DSN) {
  import('@sentry/react')
    .then((Sentry) => {
      Sentry.init({
        dsn: SENTRY_DSN,
        environment: (import.meta as any).env?.MODE || 'production',
        tracesSampleRate: 0.1,
        sendDefaultPii: false, // don't attach user PII to events
      });
    })
    .catch(() => { /* tracking optional */ });
}

// ── Global safety net ───────────────────────────────────────────────────────
// Catches any uncaught async error (failed fetches, rejected promises) that an
// individual try/catch might miss, and shows ONE friendly toast instead of
// letting a raw/technical error surface or fail silently.
let lastErrorToast = 0;
function notifyGenericError() {
  const now = Date.now();
  if (now - lastErrorToast < 5000) return; // throttle to avoid spam
  lastErrorToast = now;
  try {
    toast.error('Something went wrong. Please try again.', isArabicActive() ? 'خطأ' : 'Error');
  } catch {
    /* ignore */
  }
}

const BENIGN = /AbortError|aborted|ResizeObserver|Load failed|NetworkError when attempting|cancell?ed|startTime|reportAllChanges|vercel\.live|Cross-Origin-Opener-Policy|window\.closed|optout|Blocked a frame|play\(\) request was interrupted|The request is not allowed by the user agent|NotAllowedError|NotFoundError: Requested device not found|OverconstrainedError|WebChannelConnection.*transport errored|Missing or insufficient permissions|FIRESTORE.*INTERNAL ASSERTION FAILED|client is offline|A data sync error occurred/i;

// Auto-recover from dynamic chunk import failures / stale deployments
window.addEventListener('vite:preloadError', (event) => {
  console.warn('Vite chunk preload error detected, purging cache and reloading...', event);
  event.preventDefault();
  const lastReload = Number(sessionStorage.getItem('rafiqi_chunk_reload') || '0');
  const now = Date.now();
  if (now - lastReload > 10000) {
    sessionStorage.setItem('rafiqi_chunk_reload', String(now));
    if (typeof caches !== 'undefined') {
      caches.keys().then((names) => Promise.all(names.map((n) => caches.delete(n)))).catch(() => {}).finally(() => {
        window.location.reload();
      });
    } else {
      window.location.reload();
    }
  }
});

window.addEventListener('unhandledrejection', (e) => {
  const reason: any = e?.reason;
  const msg = String(reason?.message ?? reason ?? '');
  if (BENIGN.test(msg)) return; // ignore benign/expected rejections
  console.error('Unhandled promise rejection:', reason);
  notifyGenericError();
});

window.addEventListener('error', (e) => {
  const msg = String(e?.message ?? '');
  // React render errors are handled by ErrorBoundary; just hush benign noise.
  if (BENIGN.test(msg)) e.preventDefault?.();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SplashScreen />
    <ErrorBoundary>
      <AppGate />
    </ErrorBoundary>
    <Analytics />
    <SpeedInsights />
  </StrictMode>,
);

// Remove the inline pre-React splash from index.html once the app has mounted.
requestAnimationFrame(() => {
  requestAnimationFrame(() => {
    document.getElementById('rafiqi-inline-splash')?.remove();
  });
});

// JetBrains Mono is only needed by code/notes surfaces deep in the app, so it
// is kept out of the critical path and loaded once the page is idle.
window.addEventListener('load', () => {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = '/fonts/fonts-deferred.css';
  document.head.appendChild(link);
});
