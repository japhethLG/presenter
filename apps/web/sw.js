// The web version's offline copy of itself: every page and file of one build,
// kept together, so a closed tab, a reload or a newly opened output window
// still works without the internet. The build puts VERSION and FILES above
// this (vite.config.ts); the library itself is in IndexedDB, not here.
//
// A new build is fetched in the background and waits: it takes over when the
// operator chooses "Update ready" (the app posts "update"), or once no window
// of the old one is open. Never in the middle of a service.
//
// LibreOffice for the browser (office/<OFFICE>/soffice.*, about 60 MB to
// download) isn't part of a build: it is kept, in a cache of its own, the first
// time a Word or PowerPoint file is drawn as pages, and builds share it until
// its version changes (apps/web/office.json). The speech model for listening
// for verses isn't either: the listening frame keeps it (src/listen/worker.ts).
/* global VERSION, FILES, OFFICE */
const CACHE = `presenter-${VERSION}`;
const OFFICE_CACHE = `presenter-office-${OFFICE}`;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("presenter-") && k !== CACHE && k !== OFFICE_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (e) => {
  if (e.data === "update") self.skipWaiting();
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  // the sync server's answers are never kept here
  if (
    e.request.method !== "GET" ||
    url.origin !== location.origin ||
    url.pathname.includes("/api/")
  )
    return;
  // the speech model (about 350 MB) is kept by the listening frame's worker, in a cache of its own
  if (url.pathname.startsWith(new URL("listen/", self.registration.scope).pathname)) return;
  if (url.pathname.startsWith(new URL(`office/${OFFICE}/`, self.registration.scope).pathname)) {
    e.respondWith(
      caches.open(OFFICE_CACHE).then(async (cache) => {
        const kept = await cache.match(url.href, { ignoreVary: true });
        if (kept) return kept;
        const res = await fetch(url.href);
        // kept as it arrives, without holding the page up
        if (res.status === 200) e.waitUntil(cache.put(url.href, res.clone()));
        return res;
      }),
    );
    return;
  }
  // a page (the folder means index.html; /plan and /songs/… are pages too) or a file of this build:
  // from the copy, so they always match. By address alone: module scripts ask with an Origin header
  // the stored copy may vary on.
  const key = e.request.mode === "navigate" ? pageOf(url) : fileOf(url);
  e.respondWith(
    caches
      .open(CACHE)
      .then(
        async (cache) =>
          (await cache.match(key, {
            ignoreSearch: e.request.mode === "navigate",
            ignoreVary: true,
          })) ?? fetch(e.request),
      ),
  );
});

/** The page a navigation shows: /plan, /songs and /songs/<song> are pages of their own (deploy/Caddyfile). */
function pageOf(url) {
  const scope = new URL(self.registration.scope);
  const path = url.pathname.slice(scope.pathname.length);
  if (/^plan\/?$/.test(path)) return new URL("plan.html", scope).href;
  if (/^songs(\/.*)?$/.test(path)) return new URL("songs.html", scope).href;
  return url.pathname.endsWith("/") ? new URL("index.html", url).href : url.href;
}

/** A file of this build, also when asked for one folder down from a routed page (/songs/assets/… is /assets/…). */
function fileOf(url) {
  const scope = new URL(self.registration.scope);
  const nested = /^(?:songs|plan)\/((?:assets\/|icon|manifest\.webmanifest).*)$/.exec(
    url.pathname.slice(scope.pathname.length),
  );
  return nested ? new URL(nested[1], scope).href : url.href;
}
