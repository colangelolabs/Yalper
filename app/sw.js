// The shell is cached on install. Same-origin GETs go to the network first and
// fall back to the cache, so a deploy reaches users without a version bump and
// the installed app still opens offline.
// The list is JSON on purpose: test/sw-precache.test.js parses it out of this file.
const PRECACHE = [
  "./",
  "css/styles.css",
  "icons/apple-touch-icon.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
  "icons/icon.svg",
  "index.html",
  "js/audio/clip.js",
  "js/audio/errors.js",
  "js/audio/index.js",
  "js/audio/player.js",
  "js/audio/recorder.js",
  "js/audio/reverse.js",
  "js/audio/session.js",
  "js/audio/trim.js",
  "js/game/flow.js",
  "js/ui/app.js",
  "manifest.webmanifest"
];

const CACHE = "yalper-shell";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;

  event.respondWith(
    fetch(request, { cache: "no-cache" })
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
        }
        return response;
      })
      .catch(() => caches.match(request, { ignoreSearch: true }).then((hit) => hit || Response.error())),
  );
});
