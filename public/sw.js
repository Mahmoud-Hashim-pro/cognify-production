// v20: every Vercel build now runs scripts/stamp-sw-version.mjs (see vercel.json
// buildCommand), which appends a unique -build-<timestamp> to this name on every
// deploy, so browsers always detect a new service worker and activate it.
const CACHE_NAME = 'rafiqi-v20';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/assets/icon.svg'
];

// Blind-first offline support: the shell above loads offline; last-read texts,
// emergency contacts and the SOS outbox live in localStorage on the client
// (see emergencyDispatcher.ts), so the most critical info survives with no network.

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      for (const path of STATIC_ASSETS) {
        try {
          const response = await fetch(path, { cache: 'no-store' });
          // Never store a redirected or off-origin answer (for example a
          // hosting-provider sign-in page) as the app shell: the offline
          // fallback would then serve that page instead of the app.
          const sameOrigin = response.url && new URL(response.url).origin === self.location.origin;
          if (response.ok && sameOrigin) await cache.put(path, response);
        } catch {
          // Offline at install time: the navigation handler fills the cache later.
        }
      }
    }).then(async () => {
      // Auto-update: activate immediately, never wait for a user to confirm a
      // toast. The old flow stranded users on stale builds whenever they missed
      // or dismissed the update prompt. index.html reloads open pages once on
      // controllerchange, so everyone lands on the new build automatically.
      await self.skipWaiting();
    })
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

// ── Share target ─────────────────────────────────────────────────────────────
// Apps (WhatsApp, Files, etc.) POST the shared files to /share. Static hosting
// cannot answer a POST, so the service worker keeps the files in the Cache API
// and redirects to the app, which hands them to the document reader or the
// vision reader after the login gate.
const SHARE_CACHE = 'rafiqi-shared-files';
const SHARE_MAX_FILES = 5;

async function handleSharedPost(request) {
  try {
    const form = await request.formData();
    const files = form.getAll('files').filter((f) => f && typeof f === 'object' && typeof f.arrayBuffer === 'function');
    const cache = await caches.open(SHARE_CACHE);
    for (const key of await cache.keys()) await cache.delete(key);
    let stored = 0;
    for (const file of files.slice(0, SHARE_MAX_FILES)) {
      await cache.put(
        new Request(`/__shared__/${stored}`),
        new Response(file, {
          headers: {
            'x-file-name': encodeURIComponent(file.name || `shared-${stored}`),
            'x-file-type': file.type || 'application/octet-stream',
          },
        })
      );
      stored += 1;
    }
    return Response.redirect(`/?shared=${stored > 0 ? '1' : '0'}`, 303);
  } catch {
    return Response.redirect('/?shared=0', 303);
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Share target: the share sheet POSTs here.
  if (request.method === 'POST' && url.origin === self.location.origin && url.pathname === '/share') {
    event.respondWith(handleSharedPost(request));
    return;
  }

  // 1. Strictly ignore all non-GET and cross-origin requests (fonts, analytics, CDN, APIs).
  // Letting the browser handle these natively avoids Service Worker Fetch CSP conflicts.
  if (request.method !== 'GET' || url.origin !== self.location.origin) {
    return;
  }

  // 2. Skip internal backend endpoints
  if (url.pathname.startsWith('/api/')) {
    return;
  }

  // 3. Network-first for navigation requests with offline fallback to cached index.html
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          // Only a same-origin page is the app shell. Anything else (a redirect
          // to the hosting provider's sign-in, an error page) is passed straight
          // through: caching it as the shell, or hiding it behind a stale cached
          // shell, strands users on frozen old builds and masks the sign-in wall.
          const sameOriginPage = response && response.status === 200 && response.url && new URL(response.url).origin === self.location.origin;
          if (sameOriginPage) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', clone));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match('/index.html');
          return cached || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
        })
    );
    return;
  }

  // 4. Cache-first for static immutable assets with strict HTML MIME guard
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then(async (cached) => {
        // Self-heal: If cached asset was corrupted with an HTML response, purge it immediately
        if (cached) {
          const contentType = cached.headers.get('content-type') || '';
          if (!contentType.includes('text/html')) {
            return cached;
          }
          const cache = await caches.open(CACHE_NAME);
          await cache.delete(request);
        }

        return fetch(request).then((response) => {
          if (response && response.status === 200) {
            const contentType = response.headers.get('content-type') || '';
            // Only cache valid assets, NEVER cache HTML fallback under /assets/
            if (!contentType.includes('text/html')) {
              const clone = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
            }
          }
          return response;
        }).catch(async () => {
          const fallback = await caches.match(request);
          return fallback || new Response('Asset unavailable', { status: 404, headers: { 'Content-Type': 'text/plain' } });
        });
      })
    );
    return;
  }

  // 4b. On-device OCR engine and language data: large, versioned by the app, and
  // needed with no network. Cache-first, stored the first time they load.
  if (url.pathname.startsWith('/tesseract/')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.status === 200) {
            const contentType = response.headers.get('content-type') || '';
            if (!contentType.includes('text/html')) {
              const clone = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
            }
          }
          return response;
        });
      })
    );
    return;
  }

  // 5. Default network-falling-back-to-cache with guaranteed Response object
  event.respondWith(
    fetch(request).catch(async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      return new Response('Network unavailable', {
        status: 503,
        headers: { 'Content-Type': 'text/plain' },
      });
    })
  );
});