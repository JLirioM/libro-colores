// Guarda el juego para jugar sin internet y se actualiza solo: con conexión siempre trae la última versión.
const CACHE = 'libro-d5155ae38c';
const FICHEROS = ['./', './index.html', './manifest.webmanifest', './icono-192.png', './icono-512.png', './apple-touch-icon.png', './portada.webp', './hermanas.webp'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHEROS.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) { // letras: se guardan para jugar sin internet
    e.respondWith(caches.open(CACHE).then(c => c.match(r).then(x => x || fetch(r).then(resp => { c.put(r, resp.clone()); return resp; }))));
    return;
  }
  if (u.origin !== location.origin) return;
  const pagina = r.mode === 'navigate' || /\/(index\.html)?$/.test(u.pathname);
  if (pagina) { // primero la red (versión nueva), si no hay conexión la guardada
    e.respondWith(fetch(u.href, { cache: 'no-cache', credentials: 'same-origin' }).then(resp => { if (resp.ok) { const cp = resp.clone(); caches.open(CACHE).then(c => c.put('./index.html', cp)); } return resp; })
      .catch(() => caches.match('./index.html')));
    return;
  }
  e.respondWith(caches.match(r, { ignoreSearch: true }).then(x => x || fetch(r)));
});
