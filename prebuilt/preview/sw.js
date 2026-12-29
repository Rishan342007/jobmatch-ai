/*
 * Offline shell for the installed app.
 *
 * The app ships as one HTML file plus postings.json, so a phone that has opened it once can open it
 * again with no signal. Network first for the postings file, so a regenerated file is picked up when
 * there is a connection; cache first for everything else, so the shell never waits on the network.
 */
const CACHE = "jobmatch-v2";
const SHELL = ["./", "./index.html", "./postings.json", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // employer boards and other origins are never cached here
  // Network first for the two files that change when the app is rebuilt or a run lands: the shell
  // itself and the postings file. Cache first only for the icons and the manifest, which never do.
  // Without this, a published build never reached anyone who had opened the app before, because
  // sw.js itself was byte-identical between builds and the old index.html stayed in the cache.
  const isShell = req.mode === "navigate" || url.pathname.endsWith("/index.html") || url.pathname.endsWith("/");
  if (url.pathname.endsWith("/postings.json") || isShell) {
    e.respondWith(fetch(req).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); return res; })
      .catch(() => caches.match(req).then((hit) => hit || caches.match("./index.html"))));
    return;
  }
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); return res; }).catch(() => caches.match("./index.html"))));
});
