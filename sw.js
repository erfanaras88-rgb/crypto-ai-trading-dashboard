const CACHE = "nemoda-static-v2";
const STATIC_ASSETS = ["./manifest.webmanifest", "./icon.svg"];
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(STATIC_ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key !== CACHE).map(key => caches.delete(key))
  )).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate" || url.pathname.endsWith(".html")) {
    event.respondWith(fetch(request, { cache: "no-store" }).catch(() =>
      new Response("برای مشاهده سایت به اتصال اینترنت نیاز است.", {
        status: 503, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }
      })
    ));
    return;
  }
  if (!STATIC_ASSETS.some(asset => url.pathname.endsWith(asset.replace("./", "/")))) return;
  event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => {
    if (response.ok && response.type === "basic") {
      const copy = response.clone();
      event.waitUntil(caches.open(CACHE).then(cache => cache.put(request, copy)));
    }
    return response;
  })));
});
