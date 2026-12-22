// Service worker du portail. Il ne touche QUE les fichiers du portail (liste exacte).
// Tout le reste (ex. /test-qi/, /wifi-radar/) passe au réseau sans être intercepté.
const VERSION = '1.5.15';
const CACHE = `portail-${VERSION}`;
const SHELL = ['/', '/index.html', '/portail-app.js', '/apps.json', '/manifest.webmanifest',
  '/fonts/young-serif-latin.woff2', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/logo-96.png'];
let fichiers = new Set(SHELL);
// 1.5.4 : le script suit la page. Page, script et données passent par le réseau d’abord (en revérifiant le cache HTTP
// de GitHub Pages, max-age 600), et ne viennent du cache du SW que hors ligne : jamais une page neuve avec un vieux script.
const RESEAU_DABORD = new Set(['/', '/index.html', '/portail-app.js', '/apps.json']);

// Précache : la coquille + les captures de toutes les tuiles (Jeux, Applis, ESP32, Prototypes) + les images Suno.
// Depuis 1.5.1, les 9 captures de Prototypes (environ 120 Ko) sont précachées : le bloc replié doit s’ouvrir hors ligne.
// Seules les captures des anciennes versions (archives, dans un autre bloc replié) restent chargées à la première vue.
async function listeComplete() {
  const r = await fetch('/apps.json', { cache: 'reload' });
  const d = await r.clone().json();
  const extra = [...new Set(d.projets.filter((p) => p.capture && !p.archive_de).map((p) => '/' + p.capture)),
    ...d.suno.comptes.flatMap((c) => [c.avatar, ...c.top.map((t) => t.pochette)]).map((u) => '/' + u)];
  return [...SHELL, ...extra];
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const liste = await listeComplete();
    fichiers = new Set(liste);
    const c = await caches.open(CACHE);
    await c.addAll(liste.map((u) => new Request(u, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('portail-') && k !== CACHE) await caches.delete(k);
    const c = await caches.open(CACHE);
    fichiers = new Set((await c.keys()).map((r) => new URL(r.url).pathname));
    await self.clients.claim();
  })());
});

async function connus() {
  if (fichiers.size > SHELL.length) return fichiers;
  const c = await caches.open(CACHE);
  for (const r of await c.keys()) fichiers.add(new URL(r.url).pathname);
  return fichiers;
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const p = url.pathname;
  // Liste rapide : le portail n'a que la racine et ces dossiers. Le reste n'est jamais intercepté.
  const candidat = SHELL.includes(p) || /^\/(shots|img)\/[\w.-]+\.webp$/.test(p);
  if (!candidat) return;
  e.respondWith((async () => {
    const liste = await connus();
    const c = await caches.open(CACHE);
    if (!liste.has(p)) {
      // Capture ou image hors précache (ex. Prototypes) : cache d'abord, sinon réseau, puis on la garde.
      const deja = await c.match(p);
      if (deja) return deja;
      const r = await fetch(e.request);
      if (r.ok) { c.put(p, r.clone()); fichiers.add(p); }
      return r;
    }
    if (RESEAU_DABORD.has(p)) {
      try {
        const r = await fetch(p, { cache: 'no-cache' });
        if (r.ok) c.put(p === '/index.html' ? '/' : p, r.clone());
        return r;
      } catch {
        return (await c.match(p === '/index.html' ? '/' : p)) || Response.error();
      }
    }
    return (await c.match(p)) || fetch(e.request);
  })());
});
