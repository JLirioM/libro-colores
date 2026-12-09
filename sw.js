// Guarda el juego para jugar sin internet y se actualiza solo: con conexión siempre trae la última versión.
// Las imágenes (img/<huella>.webp) van en su propia caché, que sobrevive a las actualizaciones:
// el nombre cambia si cambia la imagen, así que solo se descargan las nuevas.
const CACHE = 'libro-dc97ad0dc8', CIMG = 'libro-img';
const FICHEROS = ['./', './index.html', './manifest.webmanifest', './icono-192.png', './icono-512.png', './apple-touch-icon.png', './portada.webp', './hermanas.webp'];
const IMAGENES = ["./img/0601bd4a01fa.webp", "./img/0de5eff11d89.webp", "./img/11041b527c57.webp", "./img/116e4f00df18.webp", "./img/11a54a9138b2.webp", "./img/13844d25a315.webp", "./img/13a3d05d749d.webp", "./img/171e64fc6353.webp", "./img/1872ed06da76.webp", "./img/189e62972321.webp", "./img/19899a884b08.webp", "./img/19ef072e3c39.webp", "./img/1dde45fff110.webp", "./img/1ddf7ca81f33.webp", "./img/21dba1ee45cd.webp", "./img/2a7705ca7e14.webp", "./img/2df6804cb9e8.webp", "./img/2ed1a6212e3a.webp", "./img/3405c27281d4.webp", "./img/3c48f1423b0e.webp", "./img/3f57b9defbc7.webp", "./img/3fc0581af180.webp", "./img/4332950ab474.webp", "./img/438b38301d4d.webp", "./img/4507e6cb66a3.webp", "./img/4a9f6fa469b3.webp", "./img/4c0562a6088d.webp", "./img/4d02622adecc.webp", "./img/4e5e32096fc5.webp", "./img/4f3e7d3177de.webp", "./img/517d644b97c2.webp", "./img/5323c9afc594.webp", "./img/5c6599b4cbd7.webp", "./img/5c9188466a1d.webp", "./img/5d3ee762bd22.webp", "./img/5deb16b8ecad.webp", "./img/60eaea73988d.webp", "./img/632b676a571c.webp", "./img/6504ea34f5ae.webp", "./img/691289465b97.webp", "./img/69de5bbcc378.webp", "./img/69e4878ffa43.webp", "./img/6df5812a2af4.webp", "./img/6f543eb91843.webp", "./img/73408afce1d2.webp", "./img/7b43ff41caa0.webp", "./img/7e5581954374.webp", "./img/7ed30e536999.webp", "./img/7f049852aee0.webp", "./img/7fcd381cb9c0.webp", "./img/805d6a5e630c.webp", "./img/81b14f4cc3d9.webp", "./img/8287c473a288.webp", "./img/8536655ef917.webp", "./img/87ad0f869094.webp", "./img/88bef6bac044.webp", "./img/89abe762ce3c.webp", "./img/8e3183e34e49.webp", "./img/93e5835a8d08.webp", "./img/9b5989db78eb.webp", "./img/9cda312d6c09.webp", "./img/9db5682ce919.webp", "./img/9ee278f77b0a.webp", "./img/a259245eace4.webp", "./img/a3094fe806ce.webp", "./img/a73e1e1661f8.webp", "./img/a805f12856f6.webp", "./img/aa0c99fdc95a.webp", "./img/aa4ce20561d3.webp", "./img/ab0d2601bab3.webp", "./img/ae65fefe45bb.webp", "./img/aee6edb0f2cc.webp", "./img/b080c62ffd37.webp", "./img/b109eb2edd09.webp", "./img/b5012fe48eb0.webp", "./img/b7fe582bdeb3.webp", "./img/bb6be4f7f64a.webp", "./img/c1a9e9a2fe66.webp", "./img/c25b564fd988.webp", "./img/c2d0e34c59d1.webp", "./img/c4408e74e678.webp", "./img/c496e55808cd.webp", "./img/c4d69752f7e1.webp", "./img/c51ab5221665.webp", "./img/c53b3e23833b.webp", "./img/c65b74710fcb.webp", "./img/c75b701b680e.webp", "./img/c8f17b7d43b9.webp", "./img/ca5946a79645.webp", "./img/cc9c29230683.webp", "./img/cd5c775d1e8f.webp", "./img/cff6a15ce027.webp", "./img/d3a92bd3fd63.webp", "./img/d3d321978f2e.webp", "./img/d7679364fb43.webp", "./img/d7aaa2bd34a8.webp", "./img/d815780abdc0.webp", "./img/d8616fb73a5a.webp", "./img/dbe7b85f238e.webp", "./img/dd6e9031a410.webp", "./img/e04fa5d427a8.webp", "./img/e388717d5887.webp", "./img/e3d4d66e81bd.webp", "./img/e4037034b771.webp", "./img/e4712e8a97f4.webp", "./img/e4802ca8b662.webp", "./img/e6d1c6040479.webp", "./img/ec73e0c20a6c.webp", "./img/eccdd34e2baf.webp", "./img/ee14a1ff896d.webp", "./img/ef405bf213dc.webp", "./img/f08f36715cad.webp", "./img/f2ced4bdfadb.webp", "./img/f43de056dd73.webp", "./img/f5d79a8b912b.webp", "./img/f60909abbeca.webp", "./img/f6b999d93aa4.webp", "./img/f850f031a75e.webp", "./img/fcb0d9c734eb.webp", "./img/fe67893aed76.webp", "./img/fe91eee2e240.webp", "./img/fe93d88e11d8.webp"];
self.addEventListener('install', e => { e.waitUntil(Promise.all([
  caches.open(CACHE).then(c => c.addAll(FICHEROS.map(f => new Request(f, { cache: 'reload' })))),
  caches.open(CIMG).then(c => Promise.all(IMAGENES.map(f => c.match(f).then(x => x || c.add(f)))))
]).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== CIMG).map(k => caches.delete(k))))
  .then(() => caches.open(CIMG)).then(c => c.keys().then(rs => { const ok = new Set(IMAGENES.map(f => new URL(f, self.registration.scope).href)); return Promise.all(rs.filter(r => !ok.has(r.url)).map(r => c.delete(r))); }))
  .then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) { // letras: se guardan para jugar sin internet
    e.respondWith(caches.open(CACHE).then(c => c.match(r).then(x => x || fetch(r).then(resp => { c.put(r, resp.clone()); return resp; }))));
    return;
  }
  if (u.origin !== location.origin) return;
  if (/\/img\/[^/]+$/.test(u.pathname)) { // imágenes: nunca cambian, primero la caché
    e.respondWith(caches.open(CIMG).then(c => c.match(r, { ignoreSearch: true }).then(x => x || fetch(r).then(resp => { if (resp.ok) c.put(r, resp.clone()); return resp; }))));
    return;
  }
  const pagina = r.mode === 'navigate' || /\/(index\.html)?$/.test(u.pathname);
  if (pagina) { // primero la red (versión nueva), si no hay conexión la guardada
    e.respondWith(fetch(u.href, { cache: 'no-cache', credentials: 'same-origin' }).then(resp => { if (resp.ok) { const cp = resp.clone(); caches.open(CACHE).then(c => c.put('./index.html', cp)); } return resp; })
      .catch(() => caches.match('./index.html')));
    return;
  }
  e.respondWith(caches.match(r, { ignoreSearch: true }).then(x => x || fetch(r)));
});
