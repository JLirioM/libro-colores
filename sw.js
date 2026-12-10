// Guarda el juego para jugar sin internet y se actualiza solo: con conexión siempre trae la última versión.
// Las imágenes (img/<huella>.webp) van en su propia caché, que sobrevive a las actualizaciones:
// el nombre cambia si cambia la imagen, así que solo se descargan las nuevas.
const CACHE = 'libro-083dd143ff', CIMG = 'libro-img';
const FICHEROS = ['./', './index.html', './manifest.webmanifest', './icono-192.png', './icono-512.png', './apple-touch-icon.png', './portada.webp', './hermanas.webp'];
const IMAGENES = ["./img/0199f0808304.webp", "./img/024ee3d658c2.webp", "./img/055a79f93023.webp", "./img/05fb28ac50eb.webp", "./img/0601bd4a01fa.webp", "./img/0b57fe22edfd.webp", "./img/0de5eff11d89.webp", "./img/105b0b19e4d4.webp", "./img/116e4f00df18.webp", "./img/11a54a9138b2.webp", "./img/12fc532074a9.webp", "./img/13844d25a315.webp", "./img/171e64fc6353.webp", "./img/1872ed06da76.webp", "./img/19899a884b08.webp", "./img/19ef072e3c39.webp", "./img/1a1fc68d02be.webp", "./img/1ac409ecd45f.webp", "./img/1cf2a47bb7b7.webp", "./img/21dba1ee45cd.webp", "./img/264cfc74eb2a.webp", "./img/26759a943bc1.webp", "./img/2df6804cb9e8.webp", "./img/2ed1a6212e3a.webp", "./img/31f5f43a58a4.webp", "./img/3405c27281d4.webp", "./img/341664012d4b.webp", "./img/374b8298ffdb.webp", "./img/3c48f1423b0e.webp", "./img/3f57b9defbc7.webp", "./img/3fc0581af180.webp", "./img/4332950ab474.webp", "./img/438b38301d4d.webp", "./img/46d25d0b709f.webp", "./img/4a9f6fa469b3.webp", "./img/4b3594abbd21.webp", "./img/4c0562a6088d.webp", "./img/4d02622adecc.webp", "./img/517d644b97c2.webp", "./img/5540424157d1.webp", "./img/59a1e6ac9408.webp", "./img/5ab19de2f4f9.webp", "./img/5c6599b4cbd7.webp", "./img/5c9188466a1d.webp", "./img/5cf2e0a76bcc.webp", "./img/5d3ee762bd22.webp", "./img/5ddbe5a2a2d4.webp", "./img/5deb16b8ecad.webp", "./img/616b150375df.webp", "./img/632b676a571c.webp", "./img/64235c20b064.webp", "./img/66a0f615de74.webp", "./img/68887d272fb9.webp", "./img/691289465b97.webp", "./img/69de5bbcc378.webp", "./img/69e4878ffa43.webp", "./img/6df5812a2af4.webp", "./img/70be5c55ba4c.webp", "./img/71aa4a07bfc6.webp", "./img/73408afce1d2.webp", "./img/751034078678.webp", "./img/7a8027d3a646.webp", "./img/7c4ba8c071f5.webp", "./img/7ed30e536999.webp", "./img/7f049852aee0.webp", "./img/7f7bb99ca70d.webp", "./img/7fcd381cb9c0.webp", "./img/81b14f4cc3d9.webp", "./img/8287c473a288.webp", "./img/8536655ef917.webp", "./img/8ddfb501e10a.webp", "./img/9099ca7bd45d.webp", "./img/93d2a3b6485d.webp", "./img/93e5835a8d08.webp", "./img/9405e176d6cc.webp", "./img/9b5989db78eb.webp", "./img/9d1066a5f73a.webp", "./img/9db5682ce919.webp", "./img/9de516a0b661.webp", "./img/9e1f20c6b7be.webp", "./img/a259245eace4.webp", "./img/a69c16a85ba2.webp", "./img/a6f003e0d2ca.webp", "./img/a805f12856f6.webp", "./img/addb7e1fad1f.webp", "./img/ae65fefe45bb.webp", "./img/aee6edb0f2cc.webp", "./img/b109eb2edd09.webp", "./img/b14a9470bc64.webp", "./img/b414e072e59f.webp", "./img/b57c56fc4aea.webp", "./img/b7fe582bdeb3.webp", "./img/b9ecf7765014.webp", "./img/bb6be4f7f64a.webp", "./img/c1a9e9a2fe66.webp", "./img/c25b564fd988.webp", "./img/c2d0e34c59d1.webp", "./img/c4408e74e678.webp", "./img/c4d69752f7e1.webp", "./img/c51ab5221665.webp", "./img/c53b3e23833b.webp", "./img/c75b701b680e.webp", "./img/c8f17b7d43b9.webp", "./img/c8fe28fc3e08.webp", "./img/ca5946a79645.webp", "./img/cb7b2eae5349.webp", "./img/cc9c29230683.webp", "./img/cd5c775d1e8f.webp", "./img/cdc16b4b0d9b.webp", "./img/cff6a15ce027.webp", "./img/d138c7b94258.webp", "./img/d39042142417.webp", "./img/d3d321978f2e.webp", "./img/d7679364fb43.webp", "./img/d7aaa2bd34a8.webp", "./img/d815780abdc0.webp", "./img/d8616fb73a5a.webp", "./img/dbe7b85f238e.webp", "./img/dd6e9031a410.webp", "./img/ddfecc58c0eb.webp", "./img/e3d4d66e81bd.webp", "./img/e4037034b771.webp", "./img/e4712e8a97f4.webp", "./img/ec73e0c20a6c.webp", "./img/ef405bf213dc.webp", "./img/f0cf1392e904.webp", "./img/f158032a8480.webp", "./img/f2ced4bdfadb.webp", "./img/f3c1813c3a9d.webp", "./img/f5d79a8b912b.webp", "./img/f65e427bed2e.webp", "./img/f6b999d93aa4.webp", "./img/f79cc3126b5e.webp", "./img/f80231a95daa.webp", "./img/f981450ebe61.webp", "./img/fa0198f83067.webp", "./img/fc437af42bd7.webp", "./img/fcb0d9c734eb.webp", "./img/fe67893aed76.webp", "./img/fe93d88e11d8.webp", "./img/orquesta-035510998569.js"];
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
