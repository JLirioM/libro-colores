// Cuento para tocar: se guarda entero para verlo sin internet. No toca las cachés del juego.
const CACHE='cuento-2099c6568d';
const FICHEROS=["./", "index.html", "jardin.html", "sonido.js", "orquesta-datos.js", "Nunito-800.ttf", "manifest.webmanifest", "icono-192.png", "icono-512.png", "apple-touch-icon.png", "img/abrazo.webp", "img/agach.webp", "img/alba.webp", "img/albaCasa.webp", "img/albaHola.webp", "img/albaSaluda.webp", "img/albaSopla.webp", "img/albaVuela.webp", "img/ale.webp", "img/aleCasa.webp", "img/aleFarol.webp", "img/aleHola.webp", "img/aleSalta.webp", "img/aleSaluda.webp", "img/arbol.webp", "img/aterriza.webp", "img/bg_bosque.webp", "img/bg_final.webp", "img/bg_lago.webp", "img/bg_nubes.webp", "img/cuco.webp", "img/delante.webp", "img/destello.webp", "img/farol.webp", "img/fondo.webp", "img/gota_azul.webp", "img/gota_naranja.webp", "img/gota_rosa.webp", "img/gota_verde.webp", "img/gota_violeta.webp", "img/hoja.webp", "img/libroColor.webp", "img/mancha_azul.webp", "img/mancha_naranja.webp", "img/mancha_rosa.webp", "img/mancha_verde.webp", "img/mancha_violeta.webp", "img/mariposa.webp", "img/nube.webp", "img/p2.webp", "img/p3.webp", "img/p4.webp", "img/p5.webp", "img/petalo_rosa.webp", "img/petalo_violeta.webp", "img/pfrente.webp", "img/pfrente_color.webp", "img/pgris.webp", "img/pliegue.webp", "img/prosa.webp", "img/reloj.webp", "img/rosa.webp", "img/rosaC.webp", "img/semilla.webp", "img/transforma.webp", "img/triste.webp", "img/trote1.webp", "img/trote2.webp", "img/trote3.webp", "img/trote4.webp", "img/trote5.webp", "img/trote6.webp", "img/trote7.webp", "img/trote8.webp", "img/violeta.webp", "img/violetaC.webp", "img/zorro.webp", "img/zorroNaranja.webp", "img/zsent.webp"];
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
