const CACHE_NAME = "botnexa-shell-v26";
const APP_BASE = new URL("./", self.registration.scope);
const PRIVATE_ROUTE_PREFIXES = ["admin", "account"].map(route => new URL(route, APP_BASE).pathname.replace(/\/$/, ""));
const SHELL_URLS = [
  APP_BASE.href,
  new URL("manifest.webmanifest", APP_BASE).href,
  new URL("icon.svg", APP_BASE).href,
  new URL("welcome.html", APP_BASE).href,
  new URL("privacy.html", APP_BASE).href,
  new URL("workspace.html", APP_BASE).href,
  new URL("premium-ui.css?v=3", APP_BASE).href,
  new URL("premium-ui.css?v=16", APP_BASE).href,
  new URL("red-neon-workspace.css?v=5", APP_BASE).href,
  new URL("reference-redesign.css?v=11", APP_BASE).href,
  new URL("piper-urdu.js", APP_BASE).href,
  new URL("remsy-avatar.svg", APP_BASE).href
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(SHELL_URLS.map(url => new Request(url, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith("botnexa-shell-") && key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  // Leave all APIs and third-party services untouched.
  if (url.origin !== self.location.origin || url.pathname.includes("/api/")) return;

  // Never cache authenticated Admin or Account navigations, including offline fallbacks.
  if (PRIVATE_ROUTE_PREFIXES.some(prefix => url.pathname === prefix || url.pathname.startsWith(prefix + "/"))) {
    if (request.mode === "navigate") {
      event.respondWith(fetch(new Request(request, { cache: "no-store" })));
    }
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(new Request(request, {cache:"no-store"}))
        .then(response => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => (await caches.match(request)) || (await caches.match(APP_BASE.href)))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(cached => cached || fetch(request).then(response => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
      }
      return response;
    }))
  );
});
