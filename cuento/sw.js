// Cuento para tocar: se guarda entero para verlo sin internet. No toca las cachés del juego.
const CACHE='cuento-26415fb046';
const FICHEROS=["./", "index.html", "jardin.html", "sonido.js", "orquesta-datos.js", "Nunito-800.ttf", "manifest.webmanifest", "icono-192.png", "icono-512.png", "apple-touch-icon.png", "img/alba.webp", "img/albaCasa.webp", "img/albaHola.webp", "img/albaSopla.webp", "img/albaVuela.webp", "img/ale.webp", "img/aleCasa.webp", "img/aleFarol.webp", "img/aleHola.webp", "img/aleSalta.webp", "img/delante.webp", "img/fondo.webp", "img/gota_azul.webp", "img/gota_naranja.webp", "img/gota_rosa.webp", "img/gota_verde.webp", "img/gota_violeta.webp", "img/hoja.webp", "img/libroColor.webp", "img/libroGris.webp", "img/pgris.webp", "img/pliegue.webp", "img/polilla1.webp", "img/polilla2.webp", "img/polilla3.webp", "img/polilla4.webp", "img/polilla5.webp", "img/polilla6.webp", "img/prosa.webp", "img/rosa.webp", "img/rosaC.webp", "img/triste.webp", "img/trote1.webp", "img/trote2.webp", "img/trote3.webp", "img/trote4.webp", "img/trote5.webp", "img/trote6.webp", "img/trote7.webp", "img/trote8.webp", "img/violeta.webp", "img/violetaC.webp", "img/zorro.webp"];
const llena=()=>caches.open(CACHE).then(c=>Promise.all(FICHEROS.map(f=>c.match(f).then(x=>x||c.add(new Request(f,{cache:'reload'}))))));
self.addEventListener('install',e=>e.waitUntil(llena().then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('cuento-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
// el juego borra al actualizarse las cachés que no conoce: se vuelve a llenar cada vez que se abre con internet
self.addEventListener('message',e=>{if(e.data==='guarda')e.waitUntil(llena().catch(()=>{}));});
self.addEventListener('fetch',e=>{
  const r=e.request, u=new URL(r.url);
  if(r.method!=='GET'||!u.href.startsWith(self.registration.scope))return;
  const guarda=resp=>{if(resp.ok){const cp=resp.clone();caches.open(CACHE).then(c=>c.put(r,cp));}return resp;};
  const guardada=()=>caches.open(CACHE).then(c=>c.match(r,{ignoreSearch:true}));
  if(r.mode==='navigate')e.respondWith(fetch(u.href,{cache:'no-cache'}).then(guarda).catch(()=>guardada()));
  else e.respondWith(guardada().then(x=>x||fetch(r).then(guarda)));
});
