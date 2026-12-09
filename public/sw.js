// v2 : l'ancien cache (v1) gardait toutes les versions passées ; il est effacé à l'activation.
const CACHE_NAME = "ipaim-app-v2";
// Version du site dont viennent les pages gardées (envoyée par la page, voir lib/app-version.ts).
const BUILD_KEY = "/__ipaim-build";

// Logo imprimé sur les reçus et certificats : il doit être disponible sans réseau,
// même sur un poste qui n'a encore jamais édité de document.
const LOGO = "/WhatsApp%20Image%202026-07-17%20at%2018.26.50.jpeg";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all([cache.add("/").catch(() => undefined), cache.add(LOGO).catch(() => undefined)]),
    ),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key.startsWith("ipaim-app-") && key !== CACHE_NAME).map((key) => caches.delete(key))),
    ),
  );
  self.clients.claim();
});

// Une page gardée est-elle une page HTML (et pas un fichier de l'application) ?
const isPage = (url) => !url.pathname.startsWith("/_next/") && !/\.[a-z0-9]+$/i.test(url.pathname) && url.pathname !== BUILD_KEY;

self.addEventListener("message", (event) => {
  // Fichiers déjà chargés par la page avant que le service worker ne la contrôle.
  if (event.data?.type === "cache-urls" && Array.isArray(event.data.urls)) {
    event.waitUntil(
      caches.open(CACHE_NAME).then((cache) =>
        Promise.all(
          event.data.urls
            .filter((url) => typeof url === "string" && url.startsWith(`${self.location.origin}/_next/static/`))
            .map(async (url) => {
              if (!(await cache.match(url))) await cache.add(url).catch(() => undefined);
            }),
        ),
      ),
    );
  }
  // Nouvelle version du site : les pages gardées des versions précédentes sont
  // retirées (sauf celle qui vient d'être chargée), pour ne jamais rouvrir hors
  // ligne une ancienne interface.
  if (event.data?.type === "build" && typeof event.data.id === "string" && event.data.id) {
    event.waitUntil(
      caches.open(CACHE_NAME).then(async (cache) => {
        const known = await cache.match(BUILD_KEY).then((response) => (response ? response.text() : ""));
        if (known === event.data.id) return;
        const keep = typeof event.data.path === "string" ? event.data.path : "/";
        const keys = await cache.keys();
        await Promise.all(
          keys
            .map((request) => new URL(request.url))
            .filter((url) => isPage(url) && url.pathname + url.search !== keep)
            .map((url) => cache.delete(url.href)),
        );
        // L'accueil (ouverture de l'application installée) reste disponible hors ligne :
        // toutes les pages de gestion partagent la même application, la page à jour le remplace.
        if (keep !== "/") {
          const current = await cache.match(new URL(keep, self.location.origin).href);
          if (current) await cache.put("/", current.clone());
        }
        await cache.put(BUILD_KEY, new Response(event.data.id));
      }),
    );
  }
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  // Pages : toujours le réseau d'abord ; la copie gardée ne sert que sans réseau.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            // Copie prise tout de suite : plus tard, le corps aura déjà été lu par la page.
            const copy = response.clone();
            const root = url.pathname === "/" ? null : response.clone();
            void caches.open(CACHE_NAME).then((cache) => {
              void cache.put(request, copy);
              // Le tableau de bord sert de repli à toute page jamais ouverte sans réseau :
              // on n'écrase la racine que par une page de la même version (voir « build »).
              if (root) void cache.match("/").then((existing) => (existing ? undefined : cache.put("/", root)));
            });
          }
          return response;
        })
        .catch(async () => (await caches.match(request)) ?? (await caches.match("/")) ?? Response.error()),
    );
    return;
  }

  // Fichiers de l'application (noms uniques par version) et images : la copie gardée
  // tout de suite, rafraîchie derrière.
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname === "/_next/image" ||
    /\.(?:jpe?g|png|webp)$/i.test(url.pathname)
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const update = fetch(request)
          .then((response) => {
            if (response.ok) {
              const copy = response.clone();
              void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(() => cached ?? Response.error());
        return cached ?? update;
      }),
    );
  }
});
