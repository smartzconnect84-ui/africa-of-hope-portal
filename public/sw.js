/* AFRICA OF HOPE — PWA service worker.
 * Live push is VAPID (RFC 8291): this worker's own `push` handler below draws
 * every notification, and the VAPID sender only needs it registered at scope
 * "/". The OneSignal SDK worker is deliberately NOT imported any more — the
 * OneSignal web SDK is disabled (src/aoh/lib/onesignal.ts) because a browser
 * allows one push subscription per worker, and a second handler would compete
 * for the same push events.
 */

/* AFRICA OF HOPE — PWA service worker (continued).
 *
 * One worker, three caches:
 *   shell  — the app shell + offline page (network-first navigations)
 *   assets — hashed build files (immutable, cache-first)
 *   images — brand logo and public imagery (stale-while-revalidate, capped)
 *
 * Anything authenticated or dynamic (Supabase REST/Auth/Storage, API calls) is
 * never touched by this worker, so private student and admin data can never be
 * served from a cache.
 */
const VERSION = "v14-live-sync";
const BRAND_CACHE = 'aoh-public-brand-v2';
const SHELL_CACHE = `aoh-shell-${VERSION}`;
const ASSET_CACHE = `aoh-assets-${VERSION}`;
const IMAGE_CACHE = `aoh-images-${VERSION}`;
const CURRENT_CACHES = [SHELL_CACHE, ASSET_CACHE, IMAGE_CACHE, BRAND_CACHE];

const OFFLINE_URL = "/offline.html";
// Keep the install pre-cache small. Big logos and PWA icons are cached only
// when a page actually uses them, so first load keeps its bandwidth for the app.
const SHELL = ["/", OFFLINE_URL, "/manifest.webmanifest", "/favicon.png", "/favicon.ico"];
const NAV_TIMEOUT = 1500;
const IMAGE_CACHE_LIMIT = 60;

/* The official brand mark (same transparent logo used by the site header). */
const BRAND_ICON =
  "/icons/icon-192.png";

const IMAGE_EXT = /\.(png|jpe?g|webp|avif|svg|gif|ico)$/i;
const ASSET_FOLDER = /^\/assets(?:-[a-z0-9]+)?\//i;
let activeAssetFolder = null;

/** Requests that must always go straight to the network. */
function isPrivateRequest(url) {
  return (
    /\/(auth|rest|storage|realtime|functions)\/v1\//.test(url.pathname) ||
    /supabase\.(co|in)$/.test(url.hostname) ||
    /googleapis\.com$/.test(url.hostname) ||
    url.pathname.startsWith("/api/") ||
    url.searchParams.has("token") ||
    url.searchParams.has("access_token")
  );
}

function isRemoteImage(url) {
  return url.hostname === "files.monstarx.app" || IMAGE_EXT.test(url.pathname);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      // Cache each shell file on its own so one missing file cannot abort the rest.
      .then((cache) => Promise.all(SHELL.map((path) => cache.add(path).catch(() => undefined)))),
  );
  // A waiting worker stays idle until the page asks to update (see `message`).
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("aoh-") && !CURRENT_CACHES.includes(key))
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === 'PUBLIC_MANIFEST') {
    // Accept only public, bounded identity metadata from this application's pages.
    const source = event.source;
    const manifest = event.data.manifest;
    const valid = source?.url && new URL(source.url).origin === self.location.origin &&
      manifest?.id === '/' && manifest.start_url === '/' && manifest.scope === '/' &&
      typeof manifest.name === 'string' && manifest.name.trim().length > 0 && manifest.name.length <= 120 &&
      typeof manifest.short_name === 'string' && manifest.short_name.trim().length > 0 && manifest.short_name.length <= 40 &&
      typeof manifest.description === 'string' && manifest.description.length <= 1000 &&
      Array.isArray(manifest.icons) && manifest.icons.length === 3 &&
      manifest.icons.every(icon => { try { const url = new URL(icon.src); return url.protocol === 'https:' || url.origin === self.location.origin; } catch { return false; } });
    if (!valid) { event.ports[0]?.postMessage({ ok: false }); return; }
    const color = (value, fallback) => typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
    const displays = ['standalone', 'minimal-ui', 'browser', 'fullscreen'];
    const orientations = ['any', 'portrait', 'landscape'];
    const identity = {
      id: '/', name: manifest.name, short_name: manifest.short_name, description: manifest.description,
      start_url: '/', scope: '/',
      display: displays.includes(manifest.display) ? manifest.display : 'standalone',
      orientation: orientations.includes(manifest.orientation) ? manifest.orientation : 'any',
      lang: 'en',
      prefer_related_applications: false,
      related_applications: [{ platform: 'webapp', url: '/manifest.webmanifest', id: new URL('/', self.location.origin).href }],
      background_color: color(manifest.background_color, '#FFFFFF'),
      theme_color: color(manifest.theme_color, '#16803C'),
      icons: manifest.icons.map((icon, i) => ({ src: icon.src, sizes: i === 0 ? '192x192' : '512x512', type: 'image/png', purpose: i === 2 ? 'maskable' : 'any' })),
      shortcuts: [['Programmes', 'programmes'], ['Admissions', 'admissions'], ['Get involved', 'support'], ['Blog', 'blog']].map(([name, hash]) => ({ name, url: '/#' + hash })),
    };
    event.waitUntil(caches.open(BRAND_CACHE).then(cache => cache.put('/manifest.webmanifest', new Response(JSON.stringify(identity), { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-cache' } }))).then(() => event.ports[0]?.postMessage({ ok: true })).catch(() => event.ports[0]?.postMessage({ ok: false })));
    return;
  }
  if (event.data === "SKIP_WAITING" || event.data?.type === "SKIP_WAITING") {
    // waitUntil keeps this worker alive until activation finishes. Called bare,
    // the browser could reclaim the worker while it was still waiting, so the
    // update prompt survived the Refresh click and reappeared on every load.
    event.waitUntil(self.skipWaiting());
  }
});

/* ------------------------------------------------------------ push (f65) */

/**
 * Deadline reminders. The payload is JSON: { title, body, url, tag }.
 * Shown with the brand mark so an alert is recognisable on the lock screen.
 */
self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : "" };
  }
  // Also accept the nested shapes other senders use (Knock, OneSignal, FCM),
  // so a message never shows up with the generic fallback text.
  const inner = payload.notification && typeof payload.notification === "object" ? payload.notification : payload;
  const title = String(inner.title || inner.heading || "AFRICA OF HOPE").slice(0, 120);
  const body = String(
    inner.body || inner.message || inner.content || "You have a new message in the student portal.",
  ).slice(0, 500);
  const url = String(inner.url || inner.click_action || "/");
  // A fresh tag per message: a repeated tag replaces the old notification in
  // place, and Android then shows no heads-up banner for the new one.
  const tag = String(inner.tag || inner.notificationId || payload.tag || ("aoh-" + Date.now()));
  const base = {
    body,
    tag,
    // The owner asked for a banner that pops up, on screen or off, like the
    // OneSignal alerts did. These four options are what make Android and
    // desktop Chrome raise and keep an alert instead of a quiet shade entry.
    renotify: true,
    requireInteraction: true,
    silent: false,
    vibrate: [180, 80, 180],
    timestamp: Date.now(),
    data: { url, notificationId: inner.notificationId || payload.notificationId || null },
  };
  event.waitUntil((async () => {
    let icon = BRAND_ICON;
    try {
      const cached = await (await caches.open(BRAND_CACHE)).match('/manifest.webmanifest');
      const identity = cached && await cached.json();
      if (identity?.icons?.[0]?.src) icon = identity.icons[0].src;
    } catch { /* Static icon remains usable offline. */ }
    try {
      await self.registration.showNotification(title, { ...base, icon, badge: BRAND_ICON });
    } catch {
      // Chrome rejects the whole call when an icon cannot be fetched, which
      // showed nothing at all. Retry without icons instead.
      await self.registration.showNotification(title, base);
    }
  })());
});

/** Mobile OSes rotate or drop a push subscription; take it again at once. */
self.addEventListener("pushsubscriptionchange", (event) => {
  const subscribe = async () => {
    const old = event.oldSubscription;
    if (!old?.options?.applicationServerKey) return;
    const fresh = await self.registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: old.options.applicationServerKey,
    });
    // Let any open page store the new endpoint for this member.
    const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of clients) {
      client.postMessage({ type: "PUSH_SUBSCRIPTION_CHANGED", subscription: fresh.toJSON() });
    }
  };
  event.waitUntil(subscribe().catch(() => undefined));
});

/** Tapping a reminder focuses the open app, or opens the reminder's page. */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  let target = self.location.origin + "/";
  try {
    const requested = new URL(event.notification.data?.url || "/", self.location.origin);
    if (requested.origin === self.location.origin) target = requested.href;
  } catch { /* invalid payload: open home */ }
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (new URL(client.url).origin === self.location.origin && "focus" in client) {
          client.navigate?.(target).catch(() => undefined);
          return client.focus();
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});

/** Keeps the image cache from growing without bound on low-storage phones. */
async function trimImageCache() {
  const cache = await caches.open(IMAGE_CACHE);
  const keys = await cache.keys();
  if (keys.length <= IMAGE_CACHE_LIMIT) return;
  await Promise.all(keys.slice(0, keys.length - IMAGE_CACHE_LIMIT).map((key) => cache.delete(key)));
}

async function fromCache(request) {
  return (await caches.match(request)) || (await caches.match(request, { ignoreSearch: true }));
}

function assetFolderFromPath(pathname) {
  const match = pathname.match(ASSET_FOLDER);
  return match ? match[0] : null;
}

/** Removes cached files from older builds so the asset cache does not grow forever. */
async function pruneOldAssetFolders(activeFolder) {
  if (!activeFolder) return;
  try {
    const cache = await caches.open(ASSET_CACHE);
    const keys = await cache.keys();
    await Promise.all(
      keys.map(async (request) => {
        let folder = null;
        try {
          folder = assetFolderFromPath(new URL(request.url).pathname);
        } catch { /* not a valid cached URL */ }
        if (folder && folder !== activeFolder) await cache.delete(request);
      }),
    );
  } catch {
    /* A full or blocked cache must never block the live page. */
  }
}

/** Keeps the cached app shell in step with the newest live page. */
async function saveShell(response) {
  if (!response || !response.ok) return;
  try {
    // Read the live HTML for its build asset folder, then drop files from old folders.
    const html = await response.clone().text();
    const folderMatch = html.match(/(?:src|href)="(\/assets(?:-[a-z0-9]+)?\/)/i);
    const folder = folderMatch ? folderMatch[1] : null;
    if (folder && folder !== activeAssetFolder) {
      activeAssetFolder = folder;
      await pruneOldAssetFolders(folder);
    }
    const cache = await caches.open(SHELL_CACHE);
    await Promise.all([
      cache.put("/index.html", response.clone()),
      cache.put("/", response.clone()),
    ]);
  } catch {
    /* A full or blocked cache must never block the live page. */
  }
}

/** Network-first with a timeout so a flaky connection still renders offline. */
async function networkFirstNavigation(request) {
  // A refresh must ask the network for a fresh page, never the HTTP cache.
  const network = fetch(request, { cache: "no-store" });
  // Offline right now: skip the network wait and open the saved shell at once.
  if (self.navigator && self.navigator.onLine === false) {
    network.then((response) => saveShell(response)).catch(() => undefined);
    return (
      (await caches.match("/index.html")) ||
      (await caches.match("/")) ||
      (await caches.match(OFFLINE_URL)) ||
      new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } })
    );
  }
  let timer;
  try {
    const response = await Promise.race([
      network,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), NAV_TIMEOUT);
      }),
    ]);
    clearTimeout(timer);
    void saveShell(response);
    return response;
  } catch {
    clearTimeout(timer);
    // A slow page that arrives after the timeout still refreshes the cache,
    // so the next reload opens the newest version instead of an old copy.
    network.then((response) => saveShell(response)).catch(() => undefined);
    // Any SPA route is served from the cached shell, then the offline page.
    return (
      (await caches.match("/index.html")) ||
      (await caches.match("/")) ||
      (await caches.match(OFFLINE_URL)) ||
      new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } })
    );
  }
}

async function cacheFirstAsset(request) {
  const cache = await caches.open(ASSET_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok) {
    const copy = response.clone();
    cache.put(request, copy).catch(() => undefined);
  }
  return response;
}

async function staleWhileRevalidateImage(request) {
  const cached = await caches.match(request);
  const network = fetch(request, { mode: "no-cors" })
    .then((response) => {
      if (response && (response.ok || response.type === "opaque")) {
        const copy = response.clone();
        caches
          .open(IMAGE_CACHE)
          .then((cache) => cache.put(request, copy))
          .then(trimImageCache)
          .catch(() => undefined);
      }
      return response;
    })
    .catch(() => undefined);
  return cached || (await network) || Response.error();
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  if (url.origin === self.location.origin && url.pathname === '/manifest.webmanifest') {
    event.respondWith(caches.open(BRAND_CACHE).then(async cache => (await cache.match('/manifest.webmanifest')) || fetch(request)));
    return;
  }

  if (isPrivateRequest(url)) return; // never cached, never intercepted

  if (url.origin !== self.location.origin) {
    if (!isRemoteImage(url)) return;
    event.respondWith(staleWhileRevalidateImage(request));
    return;
  }

  if (request.mode === "navigate" || request.destination === "document") {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/assets-")) {
    // Vite emits content-hashed filenames, so these are safe to keep forever.
    event.respondWith(cacheFirstAsset(request));
    return;
  }

  if (IMAGE_EXT.test(url.pathname) || request.destination === "image") {
    event.respondWith(staleWhileRevalidateImage(request));
    return;
  }

  // Fonts, manifest and other static files: cache-first, refreshed in the background.
  if (/\.(woff2?|ttf)$/i.test(url.pathname)) {
    event.respondWith(cacheFirstAsset(request));
  }
  // Worker, manifest, JSON and non-hashed scripts must remain network-fresh.
});
