const version = "foldtone-shell-v2";
const root = self.location.origin;
const pages = [
  "/", "/index.html", "/styles.css", "/workshop.css", "/manifest.webmanifest", "/icon.svg",
  "/src/fixtures/catalog.mjs", "/src/audio/levels.mjs", "/src/audio/mix.mjs", "/src/audio/monitor.mjs",
  "/src/audio/spectrum.mjs",
  "/src/consent/compare.mjs", "/src/consent/ranges.mjs", "/src/consent/survey.mjs",
  "/src/edit/bookmarks.mjs", "/src/edit/cuts.mjs", "/src/edit/selection.mjs",
  "/src/playback/cue-time.mjs", "/src/playback/monitor.mjs", "/src/playback/player.mjs",
  "/src/playback/timeline.mjs",
  "/src/release/listening-sheet.mjs", "/src/release/read-wav.mjs", "/src/release/volumes.mjs", "/src/release/wav.mjs",
  "/src/workspace/bookmark-desk.mjs", "/src/workspace/copies-desk.mjs", "/src/workspace/cue-desk.mjs",
  "/src/workspace/drafts.mjs", "/src/workspace/levels-desk.mjs", "/src/workspace/library.mjs", "/src/workspace/main.mjs",
  "/src/workspace/monitor-desk.mjs", "/src/workspace/offline.mjs", "/src/workspace/release-desk.mjs",
  "/src/workspace/spectrum-desk.mjs", "/src/workspace/timeline-desk.mjs",
  "/src/workspace/volumes-desk.mjs", "/src/workspace/wav-desk.mjs", "/src/workspace/wave-desk.mjs", "/src/workspace/widgets.mjs",
];
const assets = new Set(pages);

async function prepare() {
  const cache = await caches.open(version);
  await cache.addAll(pages.map(path => new Request(new URL(path, root), { cache: "reload" })));
}

async function enable() {
  const existing = await caches.keys();
  await Promise.all(existing.filter(key => key.startsWith("foldtone-shell-") && key !== version)
    .map(key => caches.delete(key)));
  await self.clients.claim();
}

async function serve(request, address) {
  const cache = await caches.open(version);
  const page = request.mode === "navigate" && (address.pathname === "/" || address.pathname === "/index.html");
  const key = page ? "/" : address.pathname;
  return (await cache.match(key)) ?? fetch(request);
}

self.addEventListener("install", event => event.waitUntil(prepare()));
self.addEventListener("activate", event => event.waitUntil(enable()));
self.addEventListener("message", event => {
  if (event.data?.apply === "foldtone-shell") self.skipWaiting();
});
self.addEventListener("fetch", event => {
  const request = event.request;
  const address = new URL(request.url);
  if (request.method === "GET" && address.origin === root && assets.has(address.pathname)) {
    event.respondWith(serve(request, address));
  }
});
