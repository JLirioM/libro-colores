
/* =====================================================================
   Sonido · "El libro que perdió sus colores"
   Música y efectos sintetizados en el navegador con Web Audio.
   Sin archivos ni conexión: todo se genera en tiempo real.

   USO RÁPIDO
     Sonido.iniciar();                 // en el primer toque del jugador
     Sonido.musica('jardin');          // 'tema' (título) | 'jardin' | 'lago' | 'bosque' | 'nubes' | 'polilla' | 'final' | 'desvan' | null
     Sonido.color(2);                  // 0..4  (puzles resueltos: la música gana instrumentos)
     Sonido.efecto('paso', {superficie:'hojas'});
     Sonido.efecto('colorVuelve');
     Sonido.continuo('planeo', true);  // bucles: 'planeo' | 'giro' | 'capa' | 'corriente' | 'engranajes' | 'viento' | 'carrusel' | 'arena' | 'pincel'
     Sonido.voz('alba', '¿Lo has oído?');  // firma musical de quien habla, al empezar cada frase
     Sonido.atenuar(true);             // baja la música durante un diálogo
     Sonido.silencio(true);            // botón de sonido (se guarda en localStorage)
   ===================================================================== */
(function (global) {
  'use strict';
  const S = {};
  let ctx = null, master, busMus, busSfx, busVoz, duck, revIn, noiseBuf, timer = null;
  let muted = false, nivelColor = 0, pista = null, pistasViejas = [];
  const vol = { musica: 0.85, efectos: 0.9, voces: 0.75 };
  const cont = {};             // sonidos continuos activos
  let ambiente = { proxPajaro: 0, proxCruj: 0, proxGota: 0, proxGrillo: 0, proxCampana: 0 };
  try { muted = localStorage.getItem('libro-mute') === '1'; } catch (e) {}

  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[(Math.random() * a.length) | 0];
  const NOTAS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function nota(s) { // 'Bb4' -> 70, 'F#5' -> 78
    const m = /^([A-G])([b#]?)(-?\d)$/.exec(s); if (!m) throw new Error('nota ' + s);
    return 12 * (+m[3] + 1) + NOTAS[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  }

  /* ---------------- motor ---------------- */
  function hacerReverb(seg) {
    const sr = ctx.sampleRate, n = Math.floor(sr * seg), b = ctx.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c); let y = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n, a = 0.85 - 0.78 * t;             // se oscurece al apagarse
        y += a * ((Math.random() * 2 - 1) - y);
        const pre = i < sr * 0.012 ? 0 : 1;
        d[i] = y * Math.pow(1 - t, 2.4) * pre * 0.9;
      }
    }
    return b;
  }

  /* Modo ligero para móviles modestos (si no dan abasto, la música petardea): menos ecos, menos voces y más colchón de
     salida. En los que van bien no cambia nada. Se activa de entrada en móviles muy justos, o solo cuando el reloj del
     audio se retrasa respecto al real (señal de cortes); se recuerda en 'libro-audio-ligero'. */
  let ligero = false, lineasExtra = [], reloj0 = null, fallos = [], colchonT = -1;
  function movilJusto() {
    try { if (global.localStorage && localStorage.getItem('libro-audio-ligero') === '1') return true; } catch (e) {}
    const n = global.navigator; if (!n) return false;
    return (n.deviceMemory > 0 && n.deviceMemory <= 2) || (/Android/i.test(n.userAgent || '') && n.hardwareConcurrency > 0 && n.hardwareConcurrency <= 4);
  }
  S.ligero = function (on) {
    if (on !== undefined && !!on !== ligero) {
      ligero = !!on;
      lineasExtra.forEach(([pre, dl]) => { try { if (ligero) pre.disconnect(dl); else pre.connect(dl); } catch (e) {} });
    }
    return ligero;
  };
  function vigilarCortes() {
    if (ligero || !global.performance || (global.document && document.hidden)) { reloj0 = null; return; }
    const real = performance.now() / 1000, audio = ctx.currentTime;
    if (!reloj0) { reloj0 = [real, audio]; return; }
    const dr = real - reloj0[0];
    if (dr < 4) return;
    const falta = dr - (audio - reloj0[1]); reloj0 = [real, audio];
    // entre 0,12 s y 1 s perdidos en 4 s = cortes (más de 1 s es que la página se paró, no cuenta)
    if (falta > 0.12 && falta < 1) { fallos = fallos.filter(t => real - t < 40); fallos.push(real); }
    if (fallos.length >= 3) { S.ligero(true); try { localStorage.setItem('libro-audio-ligero', '1'); } catch (e) {} }
  }

  S.iniciar = function (opc) {
    opc = opc || {};
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return S; }
    const AC = global.AudioContext || global.webkitAudioContext;
    if (!opc.contexto && !AC) return S;
    const justo = !opc.contexto && movilJusto();
    ctx = opc.contexto || new AC({ latencyHint: justo ? 0.2 : 'playback' });
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.75;
    const calidez = ctx.createBiquadFilter(); calidez.type = 'highshelf';
    calidez.frequency.value = 7000; calidez.gain.value = -4; // suaviza agudos, sonido "de papel"
    const lim = ctx.createDynamicsCompressor();             // un único compresor-limitador: nunca satura
    lim.threshold.value = -10; lim.knee.value = 6; lim.ratio.value = 12; lim.attack.value = 0.002; lim.release.value = 0.2;
    master.connect(calidez).connect(lim).connect(ctx.destination);

    revIn = ctx.createBiquadFilter(); revIn.type = 'highpass'; revIn.frequency.value = 200;
    reverbLigera(revIn, master);

    busMus = ctx.createGain(); busMus.gain.value = vol.musica;
    duck = ctx.createGain(); busMus.connect(duck); duck.connect(master);
    envio(duck, 0.38);
    busSfx = ctx.createGain(); busSfx.gain.value = vol.efectos; busSfx.connect(master); envio(busSfx, 0.22);
    busVoz = ctx.createGain(); busVoz.gain.value = vol.voces; busVoz.connect(master); envio(busVoz, 0.16);

    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = noiseBuf.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    // desbloqueo iOS: un buffer mudo dentro del gesto
    try { const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(ctx.destination); s.start(0); } catch (e) {}
    if (!opc.contexto) {
      if (justo) S.ligero(true);
      timer = setInterval(tic, 40);
      if (global.SonidoOrquestaDatos) setTimeout(() => S.cargarOrquesta(), 300);
      if (global.document) document.addEventListener('visibilitychange', () => {
        const t = ctx.currentTime, gv = muted ? 0 : 0.75;
        if (document.hidden) { clearTimeout(S._susp); master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(master.gain.value, t); master.gain.linearRampToValueAtTime(0, t + 0.08); S._susp = setTimeout(() => { if (document.hidden) ctx.suspend(); }, 160); }
        else { clearTimeout(S._susp); master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(0, t); ctx.resume().then(() => { const t2 = ctx.currentTime; master.gain.cancelScheduledValues(t2); master.gain.setValueAtTime(0, t2); master.gain.linearRampToValueAtTime(gv, t2 + 0.35); }); }
      });
    }
    return S;
  };
  // Reverb algorítmica barata (4 ecos realimentados con filtro): mucho más ligera que una convolución en móviles.
  function reverbLigera(entrada, salida) {
    const L = ctx.createGain(), R = ctx.createGain(); L.gain.value = R.gain.value = 0.5;
    const mezcla = ctx.createChannelMerger(2); L.connect(mezcla, 0, 0); R.connect(mezcla, 0, 1); mezcla.connect(salida);
    const pre = ctx.createDelay(0.1); pre.delayTime.value = 0.018; entrada.connect(pre);
    [[0.0437, 0.8, L], [0.0533, 0.78, R], [0.0673, 0.76, L], [0.0797, 0.74, R]].forEach(([d, fb, lado]) => {
      const dl = ctx.createDelay(0.2); dl.delayTime.value = d;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200; lp.Q.value = 0.3;
      const g = ctx.createGain(); g.gain.value = fb;
      pre.connect(dl); if (d > 0.06) lineasExtra.push([pre, dl]); dl.connect(lp); lp.connect(g); g.connect(dl); lp.connect(lado);
    });
  }
  function envio(nodo, cant) { const g = ctx.createGain(); g.gain.value = cant; nodo.connect(g).connect(revIn); }

  S.silencio = function (m) {
    muted = m === undefined ? !muted : !!m;
    try { localStorage.setItem('libro-mute', muted ? '1' : '0'); } catch (e) {}
    if (master) master.gain.setTargetAtTime(muted ? 0 : 0.75, ctx.currentTime, 0.08);
    return muted;
  };
  S.estaSilenciado = () => muted;
  S.volumen = function (o) {
    Object.assign(vol, o || {});
    if (!ctx) return vol;
    const t = ctx.currentTime;
    busMus.gain.setTargetAtTime(vol.musica, t, 0.1);
    busSfx.gain.setTargetAtTime(vol.efectos, t, 0.1);
    busVoz.gain.setTargetAtTime(vol.voces, t, 0.1);
    return vol;
  };
  let atenuado = false, fuerteHasta = 0, fuerteT = null;
  S.atenuar = function (on) { atenuado = !!on; if (ctx && performance.now() >= fuerteHasta) duck.gain.setTargetAtTime(on ? 0.45 : 1, ctx.currentTime, on ? 0.15 : 0.6); };
  // la música de fondo casi se apaga mientras suena un efecto de victoria, para que no se pisen
  const SILENCIA = { colorVuelve: 3.6, victoria: 4, todoColor: 5, mariposa: 5, reunirse: 3, gotasTodas: 2.4 };

  /* ---------------- instrumentos ---------------- */
  // Contador de voces sonando (osciladores, ruidos y samples) para no pasarse de carga en el móvil.
  let voces = [];
  const cargaVoces = () => { const a = ctx.currentTime; voces = voces.filter(x => x > a); return voces.length; };
  function osc(tipo, f, t, fin, dest) {
    const o = ctx.createOscillator(); o.type = tipo; o.frequency.setValueAtTime(f, t);
    o.connect(dest); o.start(t); o.stop(fin); voces.push(fin); return o;
  }
  function ganancia(dest, v) { const g = ctx.createGain(); g.gain.value = v === undefined ? 0 : v; g.connect(dest); return g; }

  /* ---------------- orquesta de samples (VSCO 2 CE, dominio público CC0) ----------------
     Si está cargado window.SonidoOrquestaDatos, piano, cuerdas, trompas y timbales suenan con grabaciones reales.
     Cada nota es un solo AudioBufferSource: más ligero para el móvil que la síntesis. Mientras carga, suena la síntesis. */
  let ORQ = null, orqActiva = true, orqCargando = false;
  const NIVEL_ORQ = { piano: 1.15, pianoF: 1.05, pianoV: 0.85, violines: 0.5, chelos: 0.6, chelosSpic: 0.75, trompa: 0.5, timbal: 0.8,
    arpa: 0.95, flauta: 0.6, glock: 0.9, campanas: 1.0 };
  // distancia máxima (semitonos) entre la nota pedida y la grabada: más lejos suena falso y vuelve la síntesis
  const RANGO_ORQ = { arpa: 7, flauta: 8, glock: 12, campanas: 9 };
  const turnoRR = {};
  // modo «antes» (solo para comparar en la página de escucha): orquesta de la versión anterior, sin humanizar
  let antes = false; const NUEVOS = { arpa: 1, flauta: 1, glock: 1, campanas: 1, pianoF: 1 };
  S.comparar = function (on) { if (on !== undefined) antes = !!on; return antes; };
  function b64(s) { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; }
  function decodificar(ab) {
    return new Promise((ok, mal) => { const r = ctx.decodeAudioData(ab, ok, mal); if (r && r.then) r.then(ok, mal); });
  }
  function bucleSuave(buf, ls, le, x) { // funde el final del bucle con lo que hay antes del inicio: bucle sin chasquido
    const sr = buf.sampleRate, a = Math.floor(ls * sr), b = Math.floor(le * sr), n = Math.floor(x * sr);
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < n; i++) { const w = i / n, k = b - n + i; d[k] = d[k] * (1 - w) + d[a - n + i] * w; }
    }
  }
  S.cargarOrquesta = async function (datos) {
    datos = datos || global.SonidoOrquestaDatos;
    if (!ctx || !datos || ORQ || orqCargando) return !!ORQ;
    orqCargando = true;
    const res = {};
    try {
      for (const [nom, cfg] of Object.entries(datos.manifiesto)) {
        const notas = [];
        for (const [m, fn] of cfg.notas) {
          const buf = await decodificar(b64(datos.archivos[fn]));
          const n = { m, buf };
          if (cfg.loop && buf.duration > 2.7) { n.ls = 1.0; n.le = 2.6; bucleSuave(buf, n.ls, n.le, 0.35); }
          notas.push(n);
          await new Promise(r => setTimeout(r, 0));   // reparte el trabajo: no bloquea el juego
        }
        res[nom] = { loop: cfg.loop, notas: notas.sort((a, b) => a.m - b.m) };
      }
      ORQ = res;
    } catch (e) { console.warn('Sonido: no se pudo cargar la orquesta', e); }
    orqCargando = false;
    return !!ORQ;
  };
  S.orquesta = function (on) { if (on !== undefined) orqActiva = !!on; return !!ORQ && orqActiva; };
  const usaOrq = () => ORQ && orqActiva;
  function muestra(inst, t, m, dur, vel, out, o) {
    // piano de cola con dos capas grabadas: suave (más oscuro) y mezzoforte (más brillante)
    if (antes) { if (NUEVOS[inst]) return false; if (inst === 'piano' && ORQ.pianoV) inst = 'pianoV'; }
    else if (inst === 'piano' && ORQ.pianoF && vel > 0.5 + rnd(-0.06, 0.06)) inst = 'pianoF';
    const set = ORQ[inst]; if (!set) return false;
    o = o || {};
    let n = set.notas[0], n2 = null;
    for (const k of set.notas) if (Math.abs(k.m - m) < Math.abs(n.m - m)) n = k;
    if (Math.abs(n.m - m) > (RANGO_ORQ[inst] || 24)) return false;
    // «round robin»: en instrumentos de golpe, alterna con la grabación vecina para que dos notas iguales no suenen clónicas
    if (!set.loop && !antes) {
      for (const k of set.notas) if (k !== n && Math.abs(k.m - m) <= 3 && (!n2 || Math.abs(k.m - m) < Math.abs(n2.m - m))) n2 = k;
      if (n2 && (turnoRR[inst] = !turnoRR[inst])) n = n2;
    }
    const rate = Math.pow(2, (m - n.m) / 12 + (antes ? 0 : rnd(-1, 1) * (o.afina === undefined ? 4 : o.afina) / 1200));   // afinación humana: ±4 cents
    const src = ctx.createBufferSource(); src.buffer = n.buf; src.playbackRate.value = rate;
    const largo = n.buf.duration / rate;
    const rel = o.rel || (set.loop ? 0.35 : 0.25);
    let fin = t + Math.max(dur, 0.05);
    if (set.loop && n.le) { if (dur > (n.le - 0.1) / rate) { src.loop = true; src.loopStart = n.ls; src.loopEnd = n.le; } }
    else fin = Math.min(fin, t + largo);
    const g = ganancia(out), a = o.ataque || 0.006, v = vel * (NIVEL_ORQ[inst] || 0.4);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a);
    g.gain.setValueAtTime(v, Math.max(t + a, fin)); g.gain.setTargetAtTime(0, Math.max(t + a, fin), rel / 3);
    src.connect(g); src.start(t); voces.push(fin + 0.5);
    src.stop(src.loop ? fin + rel * 2 : Math.min(t + largo, fin + rel * 2));
    return true;
  }

  // Piano suave: parciales ligeramente estirados, filtro que se cierra y macillo de fieltro.
  function piano(t, m, dur, vel, out) {
    if (usaOrq() && muestra('piano', t, m, dur, vel * 1.1, out, { rel: 0.3 })) return;
    const f = mtof(m), fin = t + dur;
    const tc = Math.max(0.4, Math.min(2.8, 1.7 * Math.sqrt(262 / f)));
    const hasta = Math.min(fin + 0.9, t + tc * 6);
    if (vel < 0.3) { // notas de acompañamiento: versión ligera (2 osciladores, sin filtro)
      const g = ganancia(out); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * 0.3, t + 0.006);
      g.gain.setTargetAtTime(0, t + 0.006, tc); g.gain.cancelScheduledValues(fin); g.gain.setTargetAtTime(0, fin, 0.14);
      g.gain.setTargetAtTime(0, hasta - 0.12, 0.02);
      osc('sine', f, t, hasta, g);
      const h = ganancia(g, 0.35); h.gain.setTargetAtTime(0, t, tc * 0.4); osc('sine', f * 2.0007, t, hasta, h);
      return;
    }
    const g = ganancia(out); const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.2; lp.connect(g);
    const br = Math.min(1, vel * 1.2);
    lp.frequency.value = Math.min(10000, f * (2.2 + 4 * br));   // filtro fijo (más barato que automatizarlo)
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel * 0.32, t + 0.006);
    g.gain.setTargetAtTime(0, t + 0.006, tc);
    g.gain.cancelScheduledValues(fin); g.gain.setTargetAtTime(0, fin, 0.14);
    g.gain.setTargetAtTime(0, hasta - 0.12, 0.02); // apagado limpio antes de parar (sin clics)
    const parc = [[1, 1], [2, 0.45], [3, 0.18]];
    parc.forEach(([n, a], i) => {
      const pg = ganancia(lp, a);
      if (n > 1) pg.gain.setTargetAtTime(0, t, tc / (n * 0.8));
      osc('sine', f * n * (1 + 0.00035 * n * n), t, hasta, pg);
    });
    if (vel < 0.4) return;                                 // macillo solo en notas marcadas
    const nz = ctx.createBufferSource(); nz.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = Math.min(6000, f * 3); bp.Q.value = 1.2;
    const ng = ganancia(g); ng.gain.setValueAtTime(vel * 0.25, t); ng.gain.setTargetAtTime(0, t, 0.008);
    nz.connect(bp).connect(ng); nz.start(t, Math.random()); nz.stop(t + 0.08);
  }

  // Caja de música / celesta: FM con relación inarmónica que se apaga enseguida.
  function caja(t, m, dur, vel, out) {
    const f = mtof(m);
    const tc = Math.max(0.3, 0.9 * Math.sqrt(523 / f)), fin = t + Math.min(Math.max(dur, 0.3) + 1.2, tc * 5);
    const g = ganancia(out); g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel * 0.26, t + 0.005); g.gain.setTargetAtTime(0, t + 0.005, tc);
    g.gain.setTargetAtTime(0, fin - 0.15, 0.025);
    const car = osc('sine', f, t, fin, g);
    const mod = ctx.createOscillator(); mod.frequency.value = Math.min(20000, f * 3.51);
    const mg = ctx.createGain(); mg.gain.setValueAtTime(0, t); mg.gain.linearRampToValueAtTime(f * 1.1, t + 0.004); mg.gain.setTargetAtTime(0, t + 0.004, 0.04);
    mod.connect(mg).connect(car.frequency); mod.start(t); mod.stop(t + 0.3);   // el brillo dura poco: se para pronto
    if (f * 2 < 18000) { const p2 = ganancia(g, 0.12); p2.gain.setTargetAtTime(0, t, tc * 0.3); osc('sine', f * 2, t, Math.min(fin, t + tc * 1.8), p2); }
  }

  // Campana de cristal (baldosas de luz)
  function campana(t, m, vel, out, tc) {
    if (usaOrq() && muestra('campanas', t, m, Math.min(2.4, (tc || 1.1) * 2), vel, out, { rel: 0.3, afina: 2 })) return;
    const f = mtof(m); tc = tc || 1.1; const fin = t + tc * 4;
    [[1, 1, 1], [2.76, 0.34, 0.4], [5.4, 0.12, 0.16], [8.93, 0.05, 0.08]].forEach(([r, a, d]) => {
      if (f * r > 18000) return;
      const g = ganancia(out); g.gain.setValueAtTime(0, t);
      const fp = Math.min(fin, t + tc * d * 5);       // cada parcial se para cuando ya no se oye
      g.gain.linearRampToValueAtTime(vel * a * 0.22, t + 0.003); g.gain.setTargetAtTime(0, t + 0.003, tc * d);
      g.gain.setTargetAtTime(0, fp - 0.08, 0.015);
      osc('sine', f * r, t, fp, g);
    });
  }

  // Arpa (glisandos de color)
  function arpa(t, m, vel, out) {
    if (usaOrq() && muestra('arpa', t, m, 2.2, vel, out, { rel: 0.5, afina: 3 })) return;
    const f = mtof(m), fin = t + 2.0;   // un oscilador y sin filtro: el arpa es lo que más se repite
    const g = ganancia(out); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * 0.27, t + 0.004);
    g.gain.setTargetAtTime(0, t + 0.004, 0.55); g.gain.setTargetAtTime(0, fin - 0.15, 0.03);
    osc('triangle', f, t, fin, g);
  }

  // Colchón cálido de cuerdas lejanas
  function colchon(t, m, dur, vel, out) {
    if (usaOrq() && muestra(m < 57 ? 'chelos' : 'violines', t, m, dur, vel * 0.55, out, { ataque: Math.min(0.5, dur * 0.3), rel: 0.6 })) return;
    const f = mtof(m), fin = t + dur;
    const g = ganancia(out); const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.value = Math.min(1800, f * 3); lp.Q.value = 0.5; lp.connect(g);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * 0.05, t + Math.min(1.2, dur * 0.4));
    g.gain.setValueAtTime(vel * 0.05, fin - 0.05); g.gain.setTargetAtTime(0, fin - 0.05, 0.3);
    osc('sawtooth', f, t, fin + 1.6, lp);
  }

  // Cristal: copa de agua frotada, ataque lento (melodía del lago). Solo 2 osciladores.
  function cristal(t, m, dur, vel, out) {
    const f = mtof(m), fin = t + dur, hasta = fin + 1.2;
    const g = ganancia(out); g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel * 0.2, t + 0.07); g.gain.setTargetAtTime(vel * 0.09, t + 0.07, 0.6);
    g.gain.setTargetAtTime(0, fin, 0.3); g.gain.setTargetAtTime(0, hasta - 0.1, 0.02);
    osc('sine', f, t, hasta, g);
    const h = ganancia(g, 0.18); h.gain.setTargetAtTime(0.05, t, 0.4); osc('sine', f * 3.0, t, hasta, h);
  }

  // Pizzicato de cuerda (bajo que camina en el bosque). 1 oscilador.
  function pizz(t, m, dur, vel, out) {
    const f = mtof(m), hasta = t + 0.9;
    const g = ganancia(out); const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.min(8000, f * 3); lp.connect(g);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * 0.45, t + 0.004); g.gain.setTargetAtTime(0, t + 0.004, 0.16);
    osc('triangle', f, t, hasta, lp);
  }
  // Tic de reloj: bloque de madera muy corto (m = altura)
  function reloj(t, m, dur, vel, out) {
    const f = mtof(m), g = ganancia(out);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * 0.22, t + 0.001); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    osc('sine', f, t, t + 0.06, g);
  }

  // Flauta suave (motivos)
  function flauta(t, m, dur, vel, out) {
    if (usaOrq() && muestra('flauta', t, m, dur + 0.04, vel, out, { ataque: 0.025, rel: 0.1, afina: 5 })) return;
    const f = mtof(m), fin = t + dur;
    const g = ganancia(out); g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel * 0.16, t + 0.04); g.gain.setValueAtTime(vel * 0.16, fin - 0.03); g.gain.setTargetAtTime(0, fin - 0.03, 0.05);
    const o = osc('sine', f, t, fin + 0.5, g);
    const vib = ctx.createOscillator(); vib.frequency.value = 5.2; const vg = ctx.createGain(); vg.gain.value = f * 0.006;
    vib.connect(vg).connect(o.frequency); vib.start(t); vib.stop(fin + 0.5);
    soplo(t, dur, f * 2, vel * 0.03, g);
  }
  function soplo(t, dur, f, v, out) {
    const nz = ctx.createBufferSource(); nz.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 3;
    const g = ganancia(out); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.02); g.gain.setTargetAtTime(0, t + dur * 0.6, dur * 0.2);
    nz.connect(bp).connect(g); nz.start(t, Math.random()); nz.stop(t + dur + 0.3);
  }

  /* ---------------- ayudantes de efectos ---------------- */
  function ruido(t, dur, o) {
    o = o || {};
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const fl = ctx.createBiquadFilter(); fl.type = o.tipo || 'bandpass'; fl.Q.value = o.q || 1;
    fl.frequency.setValueAtTime(o.f || 1000, t);
    if (o.f2) fl.frequency.exponentialRampToValueAtTime(o.f2, t + dur);
    const g = ganancia(o.out || busSfx); const a = o.ataque || 0.004;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.vol || 0.2, t + a);
    if (o.sostener) g.gain.setValueAtTime(o.vol || 0.2, t + dur - (o.caida || 0.05));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(fl).connect(g); src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05); voces.push(t + dur);
    return { src, fl, g };
  }
  function tono(t, dur, o) {
    o = o || {};
    const g = ganancia(o.out || busSfx); const a = o.ataque || 0.005;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.vol || 0.1, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let dest = g;
    if (o.lp) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = o.lp; lp.connect(g); dest = lp; }
    const s = osc(o.forma || 'sine', o.f, t, t + dur + 0.05, dest);
    if (o.f2) s.frequency.exponentialRampToValueAtTime(o.f2, t + (o.glide || dur));
    return s;
  }
  function crujido(t, v, f) { // grano de madera que cruje
    const g = ganancia(busSfx); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
    bp.frequency.value = f || rnd(650, 1300); bp.Q.value = 5; bp.connect(g);
    const d = rnd(0.03, 0.07);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    const o = osc('sawtooth', rnd(55, 110), t, t + d + 0.02, bp);
    o.frequency.linearRampToValueAtTime(rnd(50, 130), t + d);
  }
  function golpeMadera(t, f, v) {
    tono(t, 0.12, { f: f, f2: f * 0.8, vol: v, glide: 0.1 });
    ruido(t, 0.05, { f: f * 4, q: 3, vol: v * 0.6 });
  }
  const PENTA_F = [nota('F5'), nota('G5'), nota('A5'), nota('C6'), nota('D6'), nota('F6'), nota('G6'), nota('A6'), nota('C7')];

  /* Tono de cada pista (tónica MIDI y tercera mayor 4 o menor 3) para gotas y transiciones */
  const TONOS = { tema: { t: 62, t3: 4 }, jardin: { t: 65, t3: 4 }, final: { t: 65, t3: 4 }, lago: { t: 69, t3: 3 }, bosque: { t: 67, t3: 4 },
    nubes: { t: 70, t3: 4 }, polilla: { t: 65, t3: 3 }, desvan: { t: 62, t3: 4 } };
  function escalaActual() {
    const T = TONOS[pista ? pista.def.nombre : 'jardin'] || TONOS.jardin;
    return T.t3 === 4 ? [0, 2, 4, 7, 9].map(x => x + T.t) : [0, 3, 5, 7, 10].map(x => x + T.t);
  }
  /* ---------------- efectos ---------------- */
  const E = {
    paso(t, o) {
      const s = o.superficie || 'hojas', v = (o.vol || 1);
      if (s === 'hojas') {
        ruido(t, 0.07, { f: rnd(1800, 3200), q: 0.9, vol: 0.12 * v });
        for (let i = 0; i < 4; i++) ruido(t + rnd(0.005, 0.06), 0.015, { f: rnd(3000, 6000), q: 2, vol: rnd(0.04, 0.09) * v });
      } else if (s === 'hierba') {
        ruido(t, 0.09, { tipo: 'lowpass', f: rnd(1400, 2200), q: 0.5, vol: 0.1 * v, ataque: 0.02 });
      } else if (s === 'piedra') {
        ruido(t, 0.04, { f: rnd(1000, 1600), q: 1.5, vol: 0.12 * v });
        tono(t, 0.06, { f: rnd(110, 150), f2: 80, vol: 0.12 * v });
      } else if (s === 'agua') {
        ruido(t, 0.14, { tipo: 'lowpass', f: 1800, f2: 500, vol: 0.12 * v });
        E.gotaAgua(t + 0.05, {});
      } else { // madera
        golpeMadera(t, rnd(170, 210), 0.1 * v);
      }
    },
    pasoSuave(t, o) { // zapatillas sobre la madera del desván (cinemáticas)
      const v = (o.vol || 1);
      ruido(t, 0.13, { tipo: 'lowpass', f: rnd(380, 520), q: 0.5, vol: 0.1 * v, ataque: 0.035 });
      tono(t, 0.1, { f: rnd(88, 104), f2: 70, vol: 0.022 * v, ataque: 0.02 });
    },
    salto(t, o) {
      const alba = o.quien !== 'alejandra';
      ruido(t, 0.22, { f: 500, f2: 1800, q: 1.2, vol: 0.07, ataque: 0.03 });
      tono(t, 0.16, { f: alba ? 880 : 587, f2: alba ? 1320 : 784, vol: 0.05, glide: 0.1 });
    },
    aterrizar(t, o) {
      tono(t, 0.1, { f: 120, f2: 70, vol: 0.12 });
      E.paso(t + 0.01, { superficie: o.superficie || 'hojas', vol: 1.3 });
    },
    linterna(t) {
      ruido(t, 0.012, { tipo: 'highpass', f: 3000, vol: 0.2 });              // clic
      ruido(t + 0.02, 0.35, { tipo: 'lowpass', f: 300, f2: 2500, vol: 0.08, ataque: 0.1 }); // llama que prende
      [nota('C5'), nota('E5'), nota('G5'), nota('C6')].forEach((m, i) => campana(t + 0.08 + i * 0.07, m, 0.7 - i * 0.1, busSfx, 1.4));
      const g = ganancia(busSfx); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.4); g.gain.setTargetAtTime(0, t + 0.6, 0.5);
      osc('sine', mtof(nota('C4')), t, t + 3.5, g); osc('sine', mtof(nota('G4')), t, t + 3.5, ganancia(g, 0.6));
    },
    linternaApagar(t) {
      ruido(t, 0.25, { tipo: 'lowpass', f: 2000, f2: 200, vol: 0.06 });
      [nota('G5'), nota('E5'), nota('C5')].forEach((m, i) => campana(t + i * 0.06, m, 0.35, busSfx, 0.6));
    },
    farol(t) { // colgar el farol en el poste
      golpeMadera(t, 260, 0.08); campana(t + 0.05, nota('A6'), 0.25, busSfx, 0.8);
      E.linterna(t + 0.12);
    },
    baldosa(t, o) { // baldosa de luz que aparece; o.i = orden en la cadena
      const m = PENTA_F[(o.i || 0) % PENTA_F.length] - 12;
      campana(t, m, 0.55, busSfx, 1.2);
      ruido(t, 0.25, { f: 5000, f2: 9000, q: 4, vol: 0.02, ataque: 0.05 });
    },
    baldosaLuna(t, o) { // baldosa de luna (aparece a oscuras): más fría y grave
      const m = PENTA_F[(o.i || 0) % PENTA_F.length] - 19;
      campana(t, m, 0.45, busSfx, 1.6); campana(t + 0.004, m + 0.12, 0.2, busSfx, 1.6);
    },
    baldosaFuera(t, o) {
      const m = PENTA_F[(o.i || 0) % PENTA_F.length] - 12;
      tono(t, 0.3, { f: mtof(m), f2: mtof(m) * 0.7, vol: 0.03, ataque: 0.05 });
    },
    giro(t) { // plataforma de madera que gira (un golpe)
      for (let i = 0; i < 9; i++) crujido(t + i * 0.055 + rnd(0, 0.02), 0.06);
      for (let i = 0; i < 4; i++) ruido(t + 0.05 + i * 0.12, 0.012, { tipo: 'highpass', f: 2500, vol: 0.06 });
      E.encaje(t + 0.55);
    },
    encaje(t) { // la plataforma encaja en su sitio
      tono(t, 0.18, { f: 140, f2: 90, vol: 0.14 }); ruido(t, 0.05, { f: 900, q: 2, vol: 0.08 });
      campana(t + 0.03, nota('F5'), 0.25, busSfx, 0.6); campana(t + 0.11, nota('C6'), 0.2, busSfx, 0.6);
    },
    giroTope(t) { // no puede girar
      golpeMadera(t, 150, 0.12); golpeMadera(t + 0.11, 120, 0.09);
    },
    colorVuelve(t) { // se resuelve un puzle: el color vuelve a la página
      ruido(t, 2.6, { tipo: 'lowpass', f: 250, f2: 6000, q: 0.7, vol: 0.06, ataque: 1.2, sostener: true, caida: 1 });
      const gl = [nota('F4'), nota('A4'), nota('C5'), nota('F5'), nota('G5'), nota('A5'), nota('C6'), nota('F6'), nota('A6'), nota('C7')];
      gl.forEach((m, i) => arpa(t + 0.15 + i * 0.09, m, 0.55, busSfx));
      [nota('F3'), nota('C4'), nota('A4'), nota('E5')].forEach(m => colchon(t + 0.6, m, 3, 1.4, busSfx));
      [nota('C6'), nota('F6'), nota('A6')].forEach((m, i) => caja(t + 1.3 + i * 0.22, m, 0.5, 0.6, busSfx));
      piano(t + 1.2, nota('F2'), 3, 0.5, busSfx);
      if (usaOrq()) { muestra('trompa', t + 1.1, nota('F3'), 2.2, 0.45, busSfx, { ataque: 0.25, rel: 0.6 }); muestra('trompa', t + 1.1, nota('C4'), 2.2, 0.35, busSfx, { ataque: 0.25, rel: 0.6 }); muestra('timbal', t + 1.1, nota('F2') - 5, 2, 0.4, busSfx); }
    },
    gota(t, o) { // recoger una gota de color: cada gota seguida sube un escalón de la escala del capítulo (o.i = cuántas llevas)
      const esc = escalaActual(), i = o.i || 0, m = esc[i % esc.length] + 12 * Math.floor(i / esc.length) + 12;
      caja(t, m, 0.4, 0.6, busSfx); caja(t + 0.06, m + 7, 0.3, 0.3, busSfx);
      ruido(t, 0.25, { f: 5000, f2: 9000, q: 3, vol: 0.025, ataque: 0.01 });   // destello
      tono(t, 0.12, { f: mtof(m) / 2, f2: mtof(m), vol: 0.03, glide: 0.08 });  // "plop" de pintura
    },
    gotasTodas(t) { // todas las gotas del nivel recogidas
      const esc = escalaActual();
      esc.concat([esc[0] + 12]).forEach((m, i) => caja(t + i * 0.07, m + 12, 0.4, 0.5, busSfx));
      [esc[0], esc[2], esc[4]].forEach((m, i) => campana(t + 0.5 + i * 0.05, m + 12, 0.35, busSfx, 1.4));
      colchon(t + 0.4, esc[0] - 12, 1.8, 1.2, busSfx); colchon(t + 0.4, esc[2] - 12, 1.8, 1, busSfx);
    },
    /* --- transiciones entre escenas --- */
    transicion(t, o) { // cambio de escena: pasa la página y suena un acorde en el tono de la escena siguiente
      E.pagina(t);
      ruido(t + 0.1, 0.8, { f: 600, f2: 3000, q: 0.7, vol: 0.04, ataque: 0.3 });
      const T = TONOS[o.a] || TONOS[pista ? pista.def.nombre : 'jardin'] || TONOS.jardin;
      [T.t, T.t + T.t3, T.t + 7, T.t + 12].forEach((m, i) => arpa(t + 0.45 + i * 0.07, m, 0.4, busSfx));
    },
    entrarNivel(t, o) { // el nivel se abre (como un círculo que se agranda)
      const T = TONOS[o.a] || TONOS.jardin;
      ruido(t, 0.9, { tipo: 'bandpass', f: 400, f2: 4000, q: 1, vol: 0.05, ataque: 0.5 });
      [T.t, T.t + 7, T.t + 12, T.t + 12 + T.t3, T.t + 19].forEach((m, i) => caja(t + 0.3 + i * 0.08, m + 12, 0.4, 0.35, busSfx));
    },
    salirNivel(t) { // el nivel se cierra
      ruido(t, 0.8, { tipo: 'bandpass', f: 3500, f2: 400, q: 1, vol: 0.05, ataque: 0.05 });
      const T = TONOS[pista ? pista.def.nombre : 'jardin'] || TONOS.jardin;
      [T.t + 19, T.t + 12, T.t + 7, T.t].forEach((m, i) => caja(t + i * 0.09, m + 12, 0.4, 0.3, busSfx));
    },
    abrirLibro(t) { // empezar a jugar: el libro se abre
      tono(t, 0.3, { f: 70, f2: 50, vol: 0.12 });
      for (let i = 0; i < 6; i++) ruido(t + 0.15 + i * 0.07, 0.12, { f: rnd(1500, 3500), f2: rnd(800, 1500), q: 0.8, vol: 0.05, ataque: 0.02 });
      ['D5', 'F#5', 'A5', 'D6'].forEach((n, i) => caja(t + 0.6 + i * 0.1, nota(n), 0.5, 0.45, busSfx));
      ruido(t + 0.6, 1.2, { f: 6000, q: 1, vol: 0.015, ataque: 0.3 });  // polvo dorado
    },
    tituloCapitulo(t, o) { // aparece el título del capítulo: el motivo del libro en el tono del capítulo
      const T = TONOS[['', 'jardin', 'lago', 'bosque', 'nubes', 'final'][o.capitulo || 1]] || TONOS.jardin;
      const mot = [T.t3 + 12, 2 + 12, 12, 7 + 12];          // 3ª, 2ª, tónica, 5ª (como el arranque del vals)
      mot.forEach((iv, i) => piano(t + i * 0.32, T.t + iv, i === 3 ? 1.6 : 0.5, 0.5, busSfx));
      [T.t - 12, T.t - 5].forEach(m => piano(t, m, 2.2, 0.35, busSfx));
      campana(t + 1.0, T.t + 24, 0.3, busSfx, 1.6);
    },
    alfiler(t) { campana(t, nota('E7'), 0.5, busSfx, 0.5); campana(t + 0.09, nota('B7') - 12, 0.4, busSfx, 0.9); },
    empujar(t) { // maceta que se arrastra
      const r = ruido(t, 0.35, { tipo: 'lowpass', f: 380, q: 2, vol: 0.18, ataque: 0.03, sostener: true, caida: 0.1 });
      const lfo = ctx.createOscillator(); lfo.frequency.value = 22; const lg = ctx.createGain(); lg.gain.value = 140;
      lfo.connect(lg).connect(r.fl.frequency); lfo.start(t); lfo.stop(t + 0.4);
    },
    cambiar(t, o) { // cambiar de hermana
      const alba = o.quien === 'alba';
      caja(t, alba ? nota('A5') : nota('D5'), 0.3, 0.6, busSfx);
      caja(t + 0.08, alba ? nota('E6') : nota('A5'), 0.3, 0.5, busSfx);
    },
    reaparecer(t) {
      ruido(t, 0.3, { tipo: 'lowpass', f: 1500, f2: 400, vol: 0.08 });
      caja(t + 0.1, nota('G5'), 0.4, 0.5, busSfx); caja(t + 0.2, nota('D6'), 0.4, 0.45, busSfx);
    },
    error(t) { golpeMadera(t, 220, 0.07); golpeMadera(t + 0.09, 180, 0.05); },
    boton(t) { caja(t, nota('C6'), 0.2, 0.35, busSfx); },
    capa(t) { // capa de papel que se desliza (un golpe)
      ruido(t, 0.3, { f: 2200, f2: 1400, q: 0.8, vol: 0.07, ataque: 0.04 });
    },
    /* ---- cosas nuevas del juego (23/12): animales, secretos, álbum, baúl y candado ---- */
    pajaros(t) { // aleteo corto y dos píos
      for (let i = 0; i < 6; i++) ruido(t + i * 0.055 + rnd(0, 0.01), 0.04, { f: rnd(900, 1500), q: 0.8, vol: 0.05 - i * 0.006 });
      tono(t + 0.02, 0.07, { f: 3200, f2: 4300, vol: 0.03, glide: 0.05 }); tono(t + 0.14, 0.06, { f: 3600, f2: 4700, vol: 0.022, glide: 0.04 });
    },
    pez(t) { // salto fuera del agua y «plop» al caer
      ruido(t, 0.16, { f: 1400, f2: 3200, q: 1.2, vol: 0.035, ataque: 0.02 });
      tono(t + 0.92, 0.11, { f: 420, f2: 820, vol: 0.05, glide: 0.07 }); ruido(t + 0.93, 0.14, { f: 2200, f2: 900, q: 1, vol: 0.03 });
    },
    luciernagas(t) { // se acercan a Alba
      const e = escalaActual(); [0, 2, 4, 3].forEach((k, i) => caja(t + i * 0.24, e[k % e.length] + 24, 0.6, 0.16, busSfx));
    },
    secreto(t) { // aparece el papel (arpa que sube), recupera su color (glockenspiel) y sale su nombre
      const e = escalaActual();
      [0, 1, 2, 3, 4, 5].forEach(k => arpa(t + k * 0.1, e[k % e.length] + 12 * Math.floor(k / e.length), 0.42, busSfx));
      [0, 2, 4].forEach((k, i) => caja(t + 1.15 + i * 0.28, e[k % e.length] + 24, 0.8, 0.34, busSfx));
      campana(t + 1.95, e[0] + 24, 0.2, busSfx, 0.9);
    },
    secretoGuardado(t) { // vuela al álbum
      ruido(t, 0.5, { f: 900, f2: 3800, q: 0.9, vol: 0.035, ataque: 0.2 });
      caja(t + 0.66, escalaActual()[0] + 24, 0.5, 0.3, busSfx);
    },
    albumAbrir(t) {
      crujido(t, 0.04, 500); ruido(t + 0.08, 0.28, { f: 1500, f2: 3500, q: 0.7, vol: 0.045, ataque: 0.08 });
      const e = escalaActual(); [0, 2, 4].forEach((k, i) => arpa(t + 0.2 + i * 0.09, e[k % e.length], 0.3, busSfx));
    },
    albumPagina(t) {
      ruido(t, 0.14, { f: 1300, f2: 4200, q: 0.7, vol: 0.05, ataque: 0.05 }); ruido(t + 0.12, 0.2, { f: 3800, f2: 1000, q: 0.6, vol: 0.06, ataque: 0.02 });
      const e = escalaActual(); arpa(t + 0.14, e[2 % e.length], 0.24, busSfx); arpa(t + 0.23, e[4 % e.length], 0.2, busSfx);
    },
    albumCerrar(t) { ruido(t, 0.16, { f: 2600, f2: 700, q: 0.7, vol: 0.045, ataque: 0.04 }); golpeMadera(t + 0.16, 120, 0.07); },
    albumHueco(t, o) { // tocar un hueco: con secreto suena su nota; vacío, un golpecito de papel
      if (o.lleno) caja(t, escalaActual()[(o.i || 0) % 5] + 24, 0.5, 0.35, busSfx); else golpeMadera(t, 320, 0.035);
    },
    llave(t) { [['E7', 0], ['B6', 0.07], ['G#7', 0.15]].forEach(([n, d], i) => campana(t + d, nota(n) - 12, 0.3 - i * 0.05, busSfx, 0.5)); },
    cadena(t) { // la cadena se tensa: cuatro eslabones
      [0, 0.06, 0.13, 0.22].forEach((d, i) => { tono(t + d, 0.05, { f: 2100 + (i % 2) * 500, vol: 0.035 }); ruido(t + d, 0.03, { f: 5200, q: 4, vol: 0.035 }); });
    },
    candado(t) { // clic, cae la cadena y la puerta queda libre
      golpeMadera(t, 640, 0.09); campana(t + 0.02, nota('A5'), 0.22, busSfx, 0.4);
      [0.2, 0.27, 0.33, 0.45, 0.52].forEach((d, i) => { tono(t + d, 0.045, { f: 1900 - i * 180, vol: 0.03 }); ruido(t + d, 0.03, { f: 4200 - i * 400, q: 4, vol: 0.03 }); });
      const e = escalaActual(); [0, 2, 4].forEach((k, i) => caja(t + 0.7 + i * 0.1, e[k % e.length] + 12, 0.6, 0.38, busSfx));
    },
    cofre(t) { // se abre el baúl del desván: bisagra, tapa y luz
      [0, 0.07, 0.13, 0.2, 0.28].forEach(d => crujido(t + d, 0.06, rnd(420, 700))); golpeMadera(t + 0.42, 130, 0.09);
      ['D4', 'F#4', 'A4', 'D5', 'F#5', 'A5'].forEach((n, i) => arpa(t + 0.45 + i * 0.08, nota(n), 0.36, busSfx));
      ['A5', 'D6', 'F#6'].forEach((n, i) => caja(t + 0.95 + i * 0.16, nota(n), 0.8, 0.3, busSfx));
    },
    libroSale(t) { ruido(t, 0.3, { f: 700, f2: 2000, q: 0.8, vol: 0.04, ataque: 0.1 }); ['A4', 'D5', 'F#5'].forEach((n, i) => arpa(t + 0.15 + i * 0.11, nota(n), 0.3, busSfx)); },
    pagina(t) { // pasar página del libro
      ruido(t, 0.18, { f: 1200, f2: 4000, q: 0.7, vol: 0.06, ataque: 0.06 });
      ruido(t + 0.15, 0.3, { f: 4000, f2: 900, q: 0.6, vol: 0.09, ataque: 0.02 });
      tono(t + 0.36, 0.12, { f: 90, f2: 60, vol: 0.06 });
    },
    dialogoAbrir(t) {
      ruido(t, 0.22, { f: 2500, f2: 1500, q: 0.8, vol: 0.05, ataque: 0.05 });
      caja(t + 0.05, nota('A5'), 0.3, 0.3, busSfx);
    },
    dialogoPasar(t) { ruido(t, 0.09, { f: 3500, f2: 2200, q: 1, vol: 0.04, ataque: 0.02 }); },
    dialogoCerrar(t) {
      ruido(t, 0.2, { f: 1800, f2: 3000, q: 0.8, vol: 0.04, ataque: 0.04 });
      caja(t + 0.04, nota('D5'), 0.3, 0.25, busSfx);
    },
    zorro(t) { // el zorro de papel se despliega
      for (let i = 0; i < 5; i++) ruido(t + i * 0.05 + rnd(0, 0.02), 0.04, { f: rnd(2500, 4500), q: 1.5, vol: 0.05 });
      [nota('D6'), nota('A6')].forEach((m, i) => caja(t + 0.25 + i * 0.1, m, 0.3, 0.45, busSfx));
    },
    /* --- capítulo 2: el lago de la luna --- */
    gotaAgua(t, o) { // plic de una gota en el agua
      const f = rnd(900, 1500) * (o.agudo ? 1.4 : 1);
      tono(t, 0.09, { f: f, f2: f * 2.4, vol: 0.09, glide: 0.06, ataque: 0.002 });
      tono(t + 0.05, 0.12, { f: f * 1.6, f2: f * 2.8, vol: 0.03, glide: 0.08 });
    },
    chapoteo(t) { // pisar agua poco profunda
      ruido(t, 0.25, { tipo: 'lowpass', f: 2400, f2: 600, q: 0.8, vol: 0.14, ataque: 0.005 });
      ruido(t + 0.02, 0.15, { f: 3500, q: 1.2, vol: 0.05 });
      for (let i = 0; i < 3; i++) E.gotaAgua(t + 0.08 + i * rnd(0.04, 0.08), {});
    },
    onda(t) { // onda que se abre en el agua
      tono(t, 0.5, { f: 320, f2: 140, vol: 0.12, glide: 0.4, ataque: 0.01 });
      [nota('E6'), nota('B5'), nota('G#5'), nota('E5')].forEach((m, i) => cristal(t + 0.05 + i * 0.12, m, 0.2, 0.5 - i * 0.08, busSfx));
      ruido(t, 0.6, { tipo: 'lowpass', f: 900, f2: 300, vol: 0.05, ataque: 0.05 });
    },
    reflejo(t) { // el reflejo de Alba se activa: escala que sube y su espejo que baja
      const sube = [nota('A5'), nota('B5'), nota('C6'), nota('E6'), nota('A6')];
      sube.forEach((m, i) => {
        campana(t + i * 0.07, m, 0.4, busSfx, 0.9);
        campana(t + i * 0.07 + 0.01, 2 * nota('A5') - m - 12, 0.3, busSfx, 0.9); // nota espejo
      });
      ruido(t, 1.0, { f: 4000, f2: 8000, q: 3, vol: 0.025, ataque: 0.3 });
      colchon(t + 0.2, nota('A3'), 1.6, 1, busSfx); colchon(t + 0.2, nota('E4'), 1.6, 0.8, busSfx);
    },
    reflejoFuera(t) {
      [nota('A6'), nota('E6'), nota('C6')].forEach((m, i) => campana(t + i * 0.06, m, 0.25, busSfx, 0.5));
      ruido(t, 0.4, { f: 6000, f2: 2000, q: 3, vol: 0.02 });
    },
    nenufar(t) { // pisar un nenúfar que se hunde un poco
      tono(t, 0.22, { f: 160, f2: 95, vol: 0.13, glide: 0.18 });
      ruido(t + 0.03, 0.4, { tipo: 'lowpass', f: 700, f2: 300, q: 1.5, vol: 0.07, ataque: 0.06 });
      E.gotaAgua(t + 0.2, {});
    },
    luciernaga(t) { // recoger una luciérnaga
      const g = ganancia(busSfx); const trem = ctx.createOscillator(); trem.frequency.value = 11;
      const tg = ctx.createGain(); tg.gain.value = 0.5; trem.connect(tg).connect(g.gain); trem.start(t); trem.stop(t + 1.4);
      g.gain.setValueAtTime(0.5, t);
      [nota('B6'), nota('E7')].forEach((m, i) => campana(t + i * 0.09, m, 0.45, g, 0.6));
    },
    remo(t) { // golpe de remo de la barca
      ruido(t, 0.5, { tipo: 'lowpass', f: 500, f2: 1400, q: 1, vol: 0.09, ataque: 0.15 });
      ruido(t + 0.35, 0.35, { tipo: 'lowpass', f: 1600, f2: 500, q: 1, vol: 0.06 });
      crujido(t + 0.05, 0.04, 700); crujido(t + 0.12, 0.03, 900);
    },
    rayoLuna(t) { // un rayo de luna ilumina un camino
      ruido(t, 1.4, { tipo: 'bandpass', f: 2500, f2: 7000, q: 2, vol: 0.03, ataque: 0.5, sostener: true, caida: 0.6 });
      [nota('E5'), nota('B5'), nota('E6'), nota('G#6'), nota('B6')].forEach((m, i) => cristal(t + i * 0.15, m, 0.5, 0.55, busSfx));
    },
    burbujas(t) {
      for (let i = 0; i < 6; i++) { const f = rnd(400, 900); tono(t + i * rnd(0.05, 0.11), 0.06, { f: f, f2: f * 1.8, vol: 0.05, glide: 0.05 }); }
    },
    /* --- capítulo 3: el bosque de los relojes --- */
    tictac(t) { reloj(t, nota('E7'), 0, 0.8, busSfx); reloj(t + 0.5, nota('B6'), 0, 0.7, busSfx); },
    campanada(t, o) { // campanada de reloj; o.veces = número de golpes
      const n = Math.max(1, Math.min(12, o.veces || 1));
      for (let i = 0; i < n; i++) {
        const tt = t + i * 1.1;
        campana(tt, nota('G4'), 0.9, busSfx, 2.2); campana(tt + 0.003, nota('G5'), 0.35, busSfx, 1.4);
        tono(tt, 1.8, { f: mtof(nota('G3')), vol: 0.04, ataque: 0.01 });
      }
    },
    engranaje(t) { // un engranaje que gira y encaja
      for (let i = 0; i < 8; i++) { const tt = t + i * 0.06; reloj(tt, nota('A6') + (i % 2) * 5, 0, 0.55, busSfx); ruido(tt, 0.012, { tipo: 'highpass', f: 5000, vol: 0.03 }); }
      ruido(t, 0.5, { tipo: 'lowpass', f: 300, q: 3, vol: 0.06, ataque: 0.05, sostener: true, caida: 0.1 });
      tono(t + 0.5, 0.15, { f: 180, f2: 120, vol: 0.1 }); campana(t + 0.52, nota('D6'), 0.3, busSfx, 0.5);
    },
    cambiarHora(t, o) { // las agujas giran y cambia la luz del bosque; o.atras = hacia atrás
      const atras = !!o.atras;
      for (let i = 0; i < 14; i++) {
        const k = i / 13, tt = t + 0.9 * (1 - Math.pow(1 - k, 1.6));           // tics que se aceleran
        reloj(tt, (atras ? nota('E7') - k * 12 : nota('B6') + k * 12) | 0, 0, 0.5, busSfx);
      }
      ruido(t + 0.2, 1.2, { f: atras ? 5000 : 900, f2: atras ? 900 : 5000, q: 1.5, vol: 0.04, ataque: 0.4 });
      const ac = atras ? ['G5', 'E5', 'B4'] : ['B4', 'D5', 'G5'];
      ac.forEach((n, i) => campana(t + 1.0 + i * 0.1, nota(n), 0.5, busSfx, 1.2));
    },
    pendulo(t) { // un vaivén del péndulo
      ruido(t, 0.45, { tipo: 'lowpass', f: 300, f2: 900, q: 1, vol: 0.06, ataque: 0.2 });
      ruido(t + 0.45, 0.45, { tipo: 'lowpass', f: 900, f2: 300, q: 1, vol: 0.06, ataque: 0.05 });
      reloj(t + 0.45, nota('C7'), 0, 0.5, busSfx);
    },
    cuerda(t) { // dar cuerda con la llave
      for (let i = 0; i < 6; i++) { const tt = t + i * 0.09; reloj(tt, nota('C6') + i * 2, 0, 0.6, busSfx); crujido(tt + 0.01, 0.025, 1500 + i * 150); }
      caja(t + 0.6, nota('G6'), 0.3, 0.4, busSfx);
    },
    resorte(t) { // muelle que salta
      const s = tono(t, 0.5, { f: 220, f2: 520, vol: 0.09, glide: 0.12, forma: 'triangle', lp: 2500 });
      const lfo = ctx.createOscillator(); lfo.frequency.value = 14; const lg = ctx.createGain(); lg.gain.value = 40;
      lfo.connect(lg).connect(s.frequency); lfo.start(t); lfo.stop(t + 0.55);
    },
    empujeFuerte(t) { // el tesón de Alejandra: empuja algo muy pesado y lo consigue
      ruido(t, 0.9, { tipo: 'lowpass', f: 160, f2: 420, q: 2, vol: 0.2, ataque: 0.2, sostener: true, caida: 0.2 });
      [nota('D3'), nota('A3'), nota('D4'), nota('F#4'), nota('A4')].forEach((m, i) => pizz(t + 0.1 + i * 0.14, m, 0.3, 0.7, busSfx));
      tono(t + 0.85, 0.3, { f: 110, f2: 60, vol: 0.18 });
      arpa(t + 0.9, nota('D5'), 0.5, busSfx); arpa(t + 0.98, nota('A5'), 0.5, busSfx); arpa(t + 1.06, nota('D6'), 0.45, busSfx);
    },
    cucu(t, o) { // reloj de cuco; o.veces = cuántos cu-cús (a las cinco: 5, ¡la hora de la merienda!)
      const n = Math.max(1, Math.min(12, (o && o.veces) || 1));
      golpeMadera(t, 400, 0.05);
      for (let i = 0; i < n; i++) { const tt = t + 0.12 + i * 0.6; flauta(tt, nota('D6'), 0.18, 1, busSfx); flauta(tt + 0.22, nota('B5'), 0.3, 1, busSfx); }
      golpeMadera(t + 0.12 + n * 0.6, 380, 0.05);
    },
    hojas(t) { // copa de árbol que se agita
      for (let i = 0; i < 10; i++) ruido(t + rnd(0, 0.6), 0.08, { f: rnd(2500, 6000), q: 1, vol: rnd(0.02, 0.05) });
      ruido(t, 0.8, { tipo: 'lowpass', f: 1500, q: 0.5, vol: 0.04, ataque: 0.25 });
    },
    aguja(t, o) { // Alejandra empuja la aguja de un reloj del tronco (o.atras = hacia atrás)
      for (let i = 0; i < 4; i++) reloj(t + i * 0.08, nota(o.atras ? 'A6' : 'E6') + (o.atras ? -i : i) * 2, 0, 0.6, busSfx);
      crujido(t, 0.05, 600); crujido(t + 0.15, 0.04, 800);
      tono(t + 0.34, 0.12, { f: 170, f2: 120, vol: 0.08 });
    },
    crece(t) { // setas y enredaderas que crecen
      tono(t, 0.45, { f: 180, f2: 520, vol: 0.08, glide: 0.35, forma: 'triangle', lp: 1800 });
      ['G4', 'B4', 'D5', 'G5'].forEach((n, i) => pizz(t + 0.05 + i * 0.08, nota(n), 0.3, 0.6, busSfx));
      ruido(t, 0.4, { f: 2500, q: 1, vol: 0.03, ataque: 0.1 });
    },
    mengua(t) { // setas y enredaderas que menguan
      tono(t, 0.4, { f: 480, f2: 170, vol: 0.07, glide: 0.35, forma: 'triangle', lp: 1500 });
      ['G5', 'D5', 'B4', 'G4'].forEach((n, i) => pizz(t + 0.05 + i * 0.08, nota(n), 0.3, 0.5, busSfx));
    },
    relojArena(t) { // dar la vuelta al reloj de arena
      ruido(t, 0.5, { tipo: 'lowpass', f: 400, f2: 1600, q: 1, vol: 0.07, ataque: 0.2 });
      golpeMadera(t + 0.5, 200, 0.1); campana(t + 0.55, nota('E6'), 0.25, busSfx, 0.6);
      for (let i = 0; i < 18; i++) ruido(t + 0.6 + i * 0.05 + rnd(0, 0.03), 0.02, { f: rnd(3000, 6000), q: 2, vol: 0.02 }); // arena
    },
    trabado(t) { // engranaje grande trabado: hace fuerza y no se mueve
      ruido(t, 0.6, { tipo: 'lowpass', f: 200, f2: 350, q: 3, vol: 0.14, ataque: 0.15, sostener: true, caida: 0.15 });
      for (let i = 0; i < 6; i++) crujido(t + 0.1 + i * 0.07, 0.05, rnd(300, 500));
      golpeMadera(t + 0.6, 110, 0.12); reloj(t + 0.62, nota('C6'), 0, 0.5, busSfx);
    },
    cucuAvanza(t) { // Cucú avanza unos minutos tras un puzle
      for (let i = 0; i < 5; i++) reloj(t + i * 0.1, i % 2 ? nota('B6') : nota('E7'), 0, 0.6, busSfx);
      E.cucu(t + 0.55, {});
    },
    /* --- capítulo 4: el castillo de nubes --- */
    nubeHunde(t) { // nube de algodón que se hunde por pisarla deprisa
      ruido(t, 0.6, { tipo: 'lowpass', f: 800, f2: 200, q: 0.8, vol: 0.1, ataque: 0.05 });
      tono(t, 0.6, { f: 260, f2: 110, vol: 0.06, glide: 0.5, forma: 'triangle', lp: 900 });
    },
    nubeSube(t) { // la nube vuelve a subir
      ruido(t, 0.7, { tipo: 'lowpass', f: 250, f2: 900, q: 0.8, vol: 0.07, ataque: 0.3 });
      tono(t, 0.7, { f: 140, f2: 300, vol: 0.05, glide: 0.6, forma: 'triangle', lp: 900 });
      caja(t + 0.6, nota('Bb5'), 0.3, 0.25, busSfx);
    },
    torre(t) { // una torre de piedra gira un cuarto
      ruido(t, 0.8, { tipo: 'lowpass', f: 160, f2: 260, q: 4, vol: 0.16, ataque: 0.1, sostener: true, caida: 0.2 });
      for (let i = 0; i < 6; i++) ruido(t + 0.1 + i * 0.11, 0.03, { f: rnd(700, 1100), q: 3, vol: 0.05 });
      tono(t + 0.8, 0.3, { f: 80, f2: 55, vol: 0.18 });
    },
    ventanas(t) { // las ventanas de las dos torres se alinean y pasa la luz
      ['D5', 'A5'].forEach((n, i) => arpa(t + i * 0.1, nota(n), 0.5, busSfx));     // Alejandra
      ['E5', 'B5'].forEach((n, i) => arpa(t + i * 0.1, nota(n), 0.5, busSfx));     // Alba (arpa, un tono más aguda)
      E.linterna(t + 0.3);
    },
    /* --- capítulo 5: la última página --- */
    elegirColor(t, o) { // elegir color del pincel: cada color tiene su nota
      const NC = { naranja: 'F5', verde: 'G5', azul: 'A5', rosa: 'D5', violeta: 'E6' };
      caja(t, nota(NC[o.color] || 'C6'), 0.3, 0.5, busSfx); caja(t + 0.07, nota(NC[o.color] || 'C6') + 7, 0.3, 0.35, busSfx);
    },
    tintaBorra(t) { // la tinta de una sola hermana se borra
      ['E6', 'C6', 'A5', 'F5'].forEach((n, i) => campana(t + i * 0.12, nota(n), 0.25 - i * 0.04, busSfx, 0.6));
      ruido(t, 0.9, { f: 6000, f2: 1500, q: 2, vol: 0.025, ataque: 0.2 });
    },
    tintaFija(t) { // rosa + violeta en el mismo sitio: la tinta se queda
      arpa(t, nota('D5'), 0.5, busSfx); arpa(t, nota('B5'), 0.5, busSfx);
      ['F5', 'A5', 'D6'].forEach((n, i) => campana(t + 0.2 + i * 0.07, nota(n), 0.35, busSfx, 1));
      tono(t + 0.2, 0.25, { f: 140, f2: 90, vol: 0.08 });
    },
    gotaAlas(t, o) { // tocar una de las 5 gotas de color sobre las alas de la Polilla (o.i = 0..4)
      const ns = ['F5', 'A5', 'C6', 'F6', 'A6'], i = Math.max(0, Math.min(4, o.i || 0));
      caja(t, nota(ns[i]), 0.4, 0.6, busSfx); arpa(t, nota(ns[i]) - 12, 0.4, busSfx);
      ruido(t, 0.3, { f: 2000, f2: 4000, q: 1, vol: 0.03, ataque: 0.05 });
    },
    /* --- capítulo 4 (sigue) --- */
    viento(t) { // ráfaga de viento
      ruido(t, 1.4, { f: 400, f2: 1400, q: 1.2, vol: 0.08, ataque: 0.5 });
      ruido(t + 0.3, 1.0, { f: 1800, f2: 700, q: 2, vol: 0.03, ataque: 0.3 });
    },
    nube(t) { // pisar una nube: un "puf" blandito
      ruido(t, 0.3, { tipo: 'lowpass', f: 900, f2: 250, q: 0.7, vol: 0.12, ataque: 0.03 });
      tono(t, 0.25, { f: 200, f2: 140, vol: 0.05, ataque: 0.03 });
    },
    nubeRebote(t) { // rebotar en una nube elástica
      E.nube(t);
      tono(t + 0.05, 0.45, { f: 300, f2: 900, vol: 0.08, glide: 0.3, forma: 'triangle', lp: 2000 });
      caja(t + 0.3, nota('F6'), 0.3, 0.35, busSfx);
    },
    separarse(t) { // las hermanas se separan: dos líneas que se alejan
      [['D5', 'C5', 'Bb4', 'G4'], ['F5', 'G5', 'A5', 'D6']].forEach((linea, k) =>
        linea.forEach((n, i) => (k ? flauta : (tt, m, d, v, o) => arpa(tt, m, v * 0.6, o))(t + i * 0.22, nota(n), 0.3, 0.8, busSfx)));
      colchon(t + 0.2, nota('G3'), 1.8, 1, busSfx); colchon(t + 0.2, nota('Bb3'), 1.8, 0.8, busSfx);
    },
    reunirse(t) { // se reencuentran: el arpa aguda de Alba y el arpa de Alejandra acaban en el mismo acorde
      arpa(t, nota('E5'), 0.5, busSfx); arpa(t + 0.18, nota('B5'), 0.5, busSfx);
      arpa(t + 0.09, nota('D5'), 0.5, busSfx); arpa(t + 0.27, nota('A5'), 0.5, busSfx);
      ['Bb3', 'F4', 'D5', 'F5', 'Bb5', 'D6'].forEach((n, i) => arpa(t + 0.5 + i * 0.06, nota(n), 0.5, busSfx));
      flauta(t + 0.5, nota('F6'), 1.2, 0.8, busSfx);
      ['Bb3', 'D4', 'F4'].forEach(n => colchon(t + 0.5, nota(n), 2.2, 1.2, busSfx));
    },
    arcoiris(t) { // un puente de arcoíris se forma
      ['Bb4', 'C5', 'D5', 'Eb5', 'F5', 'G5', 'A5', 'Bb5'].forEach((n, i) => { campana(t + i * 0.1, nota(n), 0.45, busSfx, 1.2); });
      ruido(t, 1.2, { f: 3000, f2: 9000, q: 3, vol: 0.02, ataque: 0.4 });
    },
    puerta(t) { // la gran puerta del castillo se abre
      for (let i = 0; i < 14; i++) crujido(t + i * 0.07 + rnd(0, 0.03), 0.05, rnd(350, 600));
      tono(t + 1.05, 0.5, { f: 90, f2: 55, vol: 0.18 });
      ruido(t + 1.05, 0.4, { tipo: 'lowpass', f: 600, vol: 0.08 });
      ['Bb4', 'F5', 'Bb5'].forEach((n, i) => campana(t + 1.15 + i * 0.12, nota(n), 0.4, busSfx, 1.5));
    },
    campanillas(t) { // campanillas de viento
      for (let i = 0; i < 6; i++) campana(t + rnd(0, 0.9), pick([nota('F6'), nota('G6'), nota('Bb6'), nota('C7'), nota('D7')]), rnd(0.15, 0.3), busSfx, 1.0);
    },
    llamada(t, o) { // una hermana llama a la otra; responde con eco lejano
      const alba = o.quien !== 'alejandra';
      const f = (tt, n, v) => arpa(tt, nota(n), v * 0.55, busSfx);
      const m = alba ? ['E5', 'B5'] : ['D5', 'A5'];
      f(t, m[0], 1); f(t + 0.2, m[1], 1);
      f(t + 0.7, m[0], 0.35); f(t + 0.9, m[1], 0.35);   // eco
      f(t + 1.4, m[0], 0.12); f(t + 1.6, m[1], 0.12);
    },
    /* --- capítulo 5: la última página --- */
    mariposa(t) { // la Polilla Gris se convierte en mariposa
      ['F4', 'Ab4', 'C5'].forEach((n, i) => flauta(t + i * 0.3, nota(n), 0.35, 0.8, busSfx));   // aún triste
      ruido(t + 0.9, 2.5, { f: 600, f2: 8000, q: 1.5, vol: 0.05, ataque: 1.2, sostener: true, caida: 0.8 });
      const sube = ['F4', 'A4', 'C5', 'F5', 'G5', 'A5', 'C6', 'F6', 'A6', 'C7'];
      sube.forEach((n, i) => { arpa(t + 1.0 + i * 0.12, nota(n), 0.5, busSfx); if (i % 2) campana(t + 1.05 + i * 0.12, nota(n) + 12, 0.15, busSfx, 1); });
      ['F3', 'C4', 'A4', 'E5', 'G5'].forEach(n => colchon(t + 1.5, nota(n), 3.5, 1.3, busSfx));
      piano(t + 2.3, nota('F2'), 3, 0.55, busSfx); piano(t + 2.3, nota('A5'), 2.5, 0.45, busSfx);
      [nota('C7'), nota('F7')].forEach((m, i) => caja(t + 2.6 + i * 0.2, m, 0.4, 0.4, busSfx));
    },
    aleteo(t) { // aleteo de mariposa (o de polilla)
      for (let i = 0; i < 6; i++) ruido(t + i * 0.07, 0.05, { tipo: 'lowpass', f: 1400, q: 0.8, vol: 0.06, ataque: 0.015 });
    },
    pincelada(t) { // una pincelada que pinta la página
      ruido(t, 0.4, { f: 1500, f2: 3500, q: 0.8, vol: 0.07, ataque: 0.08 });
      ruido(t + 0.05, 0.35, { tipo: 'lowpass', f: 600, q: 1, vol: 0.05, ataque: 0.1 });
      caja(t + 0.3, pick(PENTA_F), 0.3, 0.2, busSfx);
    },
    todoColor(t) { // el libro entero recupera el color (gran final)
      E.colorVuelve(t);
      ['F2', 'C3', 'F3'].forEach(n => piano(t + 1.5, nota(n), 4, 0.5, busSfx));
      ['A5', 'C6', 'F6'].forEach((n, i) => piano(t + 1.5 + i * 0.15, nota(n), 3, 0.45, busSfx));
      E.campanillas(t + 2); E.campanillas(t + 2.6);
    },
    libroCierra(t) { // el libro se cierra
      ruido(t, 0.5, { f: 800, f2: 3000, q: 0.6, vol: 0.06, ataque: 0.2 });
      tono(t + 0.5, 0.35, { f: 110, f2: 55, vol: 0.2 }); ruido(t + 0.5, 0.25, { tipo: 'lowpass', f: 900, vol: 0.12 });
      ruido(t + 0.6, 1.0, { f: 5000, q: 1, vol: 0.015, ataque: 0.2 });   // polvo
    },
    polillaTriste(t) { // suspiro de la Polilla
      flauta(t, nota('Ab4'), 0.35, 0.8, busSfx); flauta(t + 0.33, nota('F4'), 0.6, 0.7, busSfx);
      ruido(t, 0.8, { tipo: 'lowpass', f: 700, vol: 0.02, ataque: 0.2 });
    },
    victoria(t) { // fin de nivel
      const mel = [['C5', 0], ['F5', 0.25], ['A5', 0.5], ['G5', 0.85], ['F5', 1.1], ['C6', 1.4]];
      mel.forEach(([n, d]) => piano(t + d, nota(n), d > 1.3 ? 2.6 : 0.5, 0.62, busSfx));
      [['F3', 0], ['C4', 0.5], ['A3', 0.85], ['F3', 1.4]].forEach(([n, d]) => piano(t + d, nota(n), 1.6, 0.4, busSfx));
      [nota('F6'), nota('A6'), nota('C7')].forEach((m, i) => caja(t + 1.45 + i * 0.12, m, 0.4, 0.45, busSfx));
      [nota('F3'), nota('A4'), nota('C5')].forEach(m => colchon(t + 1.4, m, 2.5, 1, busSfx));
      if (usaOrq()) { // fanfarria de trompas y timbal
        [['C4', 0], ['F4', 0.25], ['A4', 0.5], ['C5', 1.4]].forEach(([n, d]) => muestra('trompa', t + d, nota(n), d > 1 ? 2 : 0.3, 0.5, busSfx, { ataque: 0.04, rel: 0.4 }));
        muestra('timbal', t, nota('C2') + 5, 2, 0.5, busSfx); muestra('timbal', t + 1.4, nota('C2') + 5, 2, 0.7, busSfx);
      }
    }
  };

  // Ajuste fino de volumen por efecto (dB), medido sobre la mezcla con la música.
  const NIVEL = { paso: 8, salto: 5, aterrizar: 2, linterna: -7, linternaApagar: -3, farol: -8, baldosa: -3, baldosaLuna: -2,
    giro: 1, giroTope: 3, colorVuelve: -2, gota: -1, alfiler: -4, empujar: 5, cambiar: -5, reaparecer: -4, error: 4,
    capa: 8, pagina: 7, dialogoPasar: 6, zorro: -2, victoria: -3, gotaAgua: -9, chapoteo: 2, onda: -2, reflejo: -7, nenufar: 2, luciernaga: 0, remo: 9, rayoLuna: -4, burbujas: 4, tictac: 0, campanada: -4, engranaje: 0, cambiarHora: -5, pendulo: 4, cuerda: 0, resorte: 3, empujeFuerte: -5, cucu: -1, hojas: 10, viento: 13, nube: 7, nubeRebote: 3, separarse: -5, reunirse: -5, arcoiris: -8, puerta: -5, campanillas: -3, llamada: 0, mariposa: -4, aleteo: 13, pincelada: 6, todoColor: -6, libroCierra: 0, polillaTriste: 2, gotasTodas: -6, transicion: -2, entrarNivel: 0, salirNivel: 0, abrirLibro: -2, tituloCapitulo: -5, aguja: 2, crece: -6, mengua: -6, relojArena: 5, trabado: 0, cucuAvanza: -1, nubeHunde: 10, nubeSube: 6, torre: 0, ventanas: -8, elegirColor: 0, tintaBorra: 0, tintaFija: -6, gotaAlas: -3,
    pajaros: 15, pez: 12, luciernagas: -2, secreto: 0, secretoGuardado: 0, albumAbrir: -1, albumPagina: 2, albumCerrar: 8, albumHueco: -2, llave: -6, cadena: 15, candado: -2, cofre: -1, libroSale: -2 };
  let recFx = [];
  // efectos de las cosas nuevas; con efectosNuevos(false) suena lo de antes (o nada)
  let nuevos = true;
  const DE_ANTES = { pajaros: 0, pez: 0, luciernagas: 0, secreto: 'pincelada', secretoGuardado: 0, albumAbrir: 0, albumPagina: 'pincelada', albumCerrar: 0, albumHueco: 0, llave: 'alfiler', cadena: 'error', candado: 'alfiler', cofre: 0, libroSale: 0 };
  S.efectosNuevos = function (on) { if (on !== undefined) nuevos = !!on; return nuevos; };
  S.efecto = function (nombre, opc) {
    if (!ctx || muted) return;
    if (!nuevos && nombre in DE_ANTES) { nombre = DE_ANTES[nombre]; if (!nombre) return; }
    // como mucho 5 efectos que empiecen a la vez (ventana de 0,15 s alrededor de su inicio real, contando el retraso)
    const GRANDES = { colorVuelve: 3, victoria: 3, todoColor: 4.5, mariposa: 4.5, reunirse: 2.5, gotasTodas: 2, tituloCapitulo: 2.5, abrirLibro: 2, transicion: 1.5, arcoiris: 1.5, reflejo: 1.5, secreto: 2.5, cofre: 1.5, candado: 1 };
    if (SILENCIA[nombre] && !(pista && pista.def.unaVez)) { const d = SILENCIA[nombre]; duck.gain.cancelScheduledValues(ctx.currentTime); duck.gain.setTargetAtTime(0.08, ctx.currentTime, 0.12); fuerteHasta = performance.now() + d * 1000; clearTimeout(fuerteT); fuerteT = setTimeout(() => { duck.gain.setTargetAtTime(atenuado ? 0.45 : 1, ctx.currentTime, 0.9) }, d * 1000); }
    if (GRANDES[nombre]) respiroHasta = Math.max(respiroHasta, ctx.currentTime + ((opc && opc.retraso) || 0) + GRANDES[nombre]);
    else if (cargaVoces() > 70 && !['error', 'boton', 'dialogoAbrir', 'dialogoPasar', 'dialogoCerrar'].includes(nombre)) return;
    const ah = ctx.currentTime + ((opc && opc.retraso) || 0); recFx = recFx.filter(x => x > ctx.currentTime - 0.2);
    if (recFx.filter(x => Math.abs(x - ah) < 0.075).length >= 5) return; recFx.push(ah);
    const f = E[nombre]; if (!f) { console.warn('Sonido: efecto desconocido', nombre); return; }
    const g = ctx.createGain(); g.gain.value = Math.pow(10, (NIVEL[nombre] || 0) / 20) * ((opc && opc.vol) || 1);
    g.connect(busSfx); const bus = busSfx; busSfx = g;   // cada efecto pasa por su propio nivel
    try { f(ctx.currentTime + 0.025 + ((opc && opc.retraso) || 0), Object.assign({}, opc, { vol: 1 })); } finally { busSfx = bus; }
  };
  S.efectos = Object.keys(E);

  /* ---------------- sonidos continuos ---------------- */
  // 'planeo' (diente de león), 'giro' (madera que cruje mientras arrastras), 'capa' (papel deslizándose)
  S.continuo = function (nombre, on, intensidad) {
    if (!ctx) return;
    const t = ctx.currentTime; let c = cont[nombre];
    if (on) {
      if (!c) {
        c = cont[nombre] = { int: 1, prox: t };
        if (['planeo', 'capa', 'corriente', 'viento', 'arena', 'pincel'].includes(nombre)) {
          const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
          const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
          const BASE = { planeo: [900, 1.4, 0.07, 0.7, 350], capa: [2000, 0.8, 0.05, 14, 500], corriente: [600, 0.9, 0.06, 0.35, 250], viento: [700, 1.1, 0.06, 0.18, 450], arena: [5000, 1.5, 0.08, 9, 1500], pincel: [1800, 0.7, 0.1, 6, 700] }[nombre];
          bp.frequency.value = BASE[0]; bp.Q.value = BASE[1];
          const g = ganancia(busSfx); g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(BASE[2], t + 0.25);
          const lfo = ctx.createOscillator(); lfo.frequency.value = BASE[3];
          const lg = ctx.createGain(); lg.gain.value = BASE[4];
          c.base = BASE[2];
          lfo.connect(lg).connect(bp.frequency); lfo.start(t);
          src.connect(bp).connect(g); src.start(t, Math.random());
          c.nodos = { src, g, lfo };
        }
        if (nombre === 'planeo') caja(t, nota('A6'), 0.4, 0.3, busSfx);
      }
      if (intensidad !== undefined) {
        c.int = Math.max(0, Math.min(1.5, intensidad));
        if (c.nodos) c.nodos.g.gain.setTargetAtTime(c.base * (0.3 + c.int), t, 0.05);
      }
    } else if (c) {
      if (c.nodos) { c.nodos.g.gain.setTargetAtTime(0, t, 0.08); c.nodos.src.stop(t + 0.6); c.nodos.lfo.stop(t + 0.6); }
      if (nombre === 'giro') E.encaje(t + 0.02);
      if (nombre === 'carrusel') { E.encaje(t + 0.02); }
      if (nombre === 'engranajes') { tono(t + 0.02, 0.15, { f: 180, f2: 120, vol: 0.1 }); campana(t + 0.04, nota('D6'), 0.3, busSfx, 0.5); }
      delete cont[nombre];
    }
  };
  function ticContinuos(ahora, horiz) {
    if (muted) return;
    const g = cont.giro;
    if (g) while (g.prox < horiz) {
      if (g.prox >= ahora - 0.05 && g.int > 0.05) {
        crujido(Math.max(g.prox, ctx.currentTime + 0.02), 0.035 + 0.03 * Math.min(1, g.int));
        if (Math.random() < 0.25) ruido(Math.max(g.prox, ctx.currentTime + 0.02), 0.01, { tipo: 'highpass', f: 2500, vol: 0.04 });
      }
      g.prox += rnd(0.05, 0.09) / Math.max(0.3, g.int);
    }
    const en = cont.engranajes;
    if (en) while (en.prox < horiz) {
      if (en.prox >= ahora - 0.05 && en.int > 0.05) { reloj(Math.max(en.prox, ctx.currentTime + 0.02), nota('A6') + ((en.n = (en.n || 0) + 1) % 2) * 5, 0, 0.4 + 0.2 * Math.min(1, en.int), busSfx); }
      en.prox += 0.09 / Math.max(0.3, en.int);
    }
    const ca = cont.carrusel;   // tiovivo de las horas: tic y caja de música mientras gira
    if (ca) while (ca.prox < horiz) {
      if (ca.prox >= ahora - 0.05 && ca.int > 0.05) {
        ca.n = (ca.n || 0) + 1; reloj(Math.max(ca.prox, ctx.currentTime + 0.02), ca.n % 2 ? nota('B6') : nota('E7'), 0, 0.35, busSfx);
        if (ca.n % 2 === 0) caja(Math.max(ca.prox, ctx.currentTime + 0.02), nota(['G5', 'B5', 'D6', 'B5', 'G5', 'D6', 'B5', 'A5'][(ca.n / 2) % 8]), 0.3, 0.3, busSfx);
      }
      ca.prox += 0.22 / Math.max(0.4, ca.int);
    }
    const co = cont.corriente;
    if (co) while (co.prox < horiz) {
      if (co.prox >= ahora - 0.05) E.gotaAgua(Math.max(co.prox, ctx.currentTime + 0.02), { agudo: Math.random() < 0.3 });
      co.prox += rnd(0.12, 0.4);
    }
    const p = cont.planeo;
    if (p) while (p.prox < horiz) {
      if (p.prox >= ahora - 0.05) caja(Math.max(p.prox, ctx.currentTime + 0.02), pick(PENTA_F) + 12, 0.3, rnd(0.08, 0.18), busSfx);
      p.prox += rnd(0.25, 0.6);
    }
  }

  /* ---------------- voces de diálogo ---------------- */
  // Al empezar cada frase suena un motivo corto y propio de quien habla (su "firma"),
  // siempre el mismo para que se reconozca. Las preguntas terminan subiendo.
  const FIRMAS = {
    alba(t, v, preg) { // la misma arpa que Alejandra, un tono más aguda
      v *= 0.5;
      arpa(t, nota('E5'), 0.55 * v, busVoz); arpa(t + 0.002, nota('E4'), 0.3 * v, busVoz);
      arpa(t + 0.11, nota(preg ? 'C#6' : 'B5'), 0.65 * v, busVoz);
      if (!preg) arpa(t + 0.2, nota('E6'), 0.4 * v, busVoz);
    },
    alejandra(t, v, preg) { // arpa decidida: salto de quinta, con acento
      v *= 0.5;
      arpa(t, nota('D5'), 0.55 * v, busVoz); arpa(t + 0.002, nota('D4'), 0.3 * v, busVoz);
      arpa(t + 0.11, nota(preg ? 'B5' : 'A5'), 0.65 * v, busVoz);
      if (!preg) arpa(t + 0.2, nota('D6'), 0.4 * v, busVoz);
    },
    pliegue(t, v, preg) { // zorro de papel: crujido de papel y dos notas de madera
      v *= 1.6;
      for (let i = 0; i < 3; i++) ruido(t + i * 0.035, 0.035, { f: rnd(2800, 4200), q: 1.5, vol: 0.05 * v, out: busVoz });
      golpeMadera(t + 0.1, mtof(nota('G4')), 0.12 * v);
      golpeMadera(t + 0.21, mtof(nota(preg ? 'E5' : 'D5')), 0.12 * v);
    },
    polilla(t, v, preg) { // flauta grave y triste que baja despacio
      flauta(t, nota('E4'), 0.28, v * 1.1, busVoz);
      flauta(t + 0.26, nota(preg ? 'G4' : 'C4'), 0.5, v, busVoz);
    },
    cucu(t, v, preg) { // pájaro del reloj de cuco: clac de puertecita y su "cu-cú" (algo gruñón)
      v *= 0.75;
      golpeMadera(t, 420, 0.08 * v);
      const a = preg ? 'B5' : 'D6', b = preg ? 'D6' : 'B5';
      flauta(t + 0.1, nota(a), 0.13, v * 1.1, busVoz); flauta(t + 0.28, nota(b), 0.2, v * 1.1, busVoz);
      flauta(t + 0.28, nota(b) - 0.3, 0.2, v * 0.4, busVoz);   // leve desafino: gruñón
    },
    mariposa(t, v, preg) { // la Polilla ya convertida en mariposa: luminosa, aletea hacia arriba
      v *= 0.65;
      ['F6', 'A6', 'C7', preg ? 'F7' : 'E7'].forEach((n, i) => caja(t + i * 0.055, nota(n), 0.3, 0.3 * v, busVoz));
      flauta(t + 0.05, nota('C6'), 0.35, v * 0.7, busVoz);
    },
    narrador(t, v) { // la voz del poema: un acorde de piano desgranado
      ['D4', 'A4', 'F#5'].forEach((n, i) => piano(t + i * 0.09, nota(n), 0.9, 0.3 * v, busVoz));
    }
  };
  FIRMAS.zorro = FIRMAS.pliegue;
  // Toca la firma de quien habla. Devuelve la duración estimada del texto (a 'cps' letras por segundo)
  // para que la máquina de escribir del diálogo pueda usarla.
  S.voz = function (quien, texto, opc) {
    opc = opc || {}; texto = texto || '';
    const dur = texto.length / (opc.cps || 30);
    if (!ctx || muted) return dur;
    const f = FIRMAS[quien] || FIRMAS.narrador;
    const preg = /\?\s*$/.test(texto), excl = /!\s*$/.test(texto);
    const bus = busSfx; busSfx = busVoz;           // los ruidos de la firma van al bus de voces
    try { f(ctx.currentTime + 0.025, excl ? 1.15 : 1, preg); } finally { busSfx = bus; }
    return dur;
  };
  S.vozLetra = function () {};                     // ya no se usa (antes: murmullo por sílaba)
  S.personajes = ['alba', 'alejandra', 'pliegue', 'cucu', 'polilla', 'mariposa', 'narrador'];

  /* ---------------- música ---------------- */
  // Melodías escritas como 'Nota:duración' por compás (duración en pulsos).
  function compas(str) {
    let b = 0; const out = [];
    str.trim().split(/\s+/).forEach(tok => {
      const [n, d] = tok.split(':'); const dur = +d;
      if (n !== 'r') out.push([b, nota(n), dur]); b += dur;
    });
    return out;
  }
  // Variante para las vueltas impares: el acompañamiento (arpegios, ondas, pizzicato) cambia de dibujo
  // dentro de cada compás y la última sección sube la melodía una octava. Mismo número de notas: misma carga.
  function variante(def) {
    const pc = def.pulsosCompas, total = def.compases * pc, ev2 = def.ev.map(e => Object.assign({}, e));
    const grupos = {};
    ev2.forEach(e => { if (['arpegio', 'onda', 'pizz'].includes(e.capa)) { const k = e.capa + ':' + Math.floor(e.t / pc); (grupos[k] = grupos[k] || []).push(e); } });
    Object.values(grupos).forEach(g => { const ms = g.map(e => e.m).reverse(); g.forEach((e, i) => { e.m = ms[i]; }); });
    ev2.forEach(e => { if (e.capa === 'melodia' && e.i !== 'piano' && e.t >= total * 0.75 && e.m < 84) e.m += 12; });
    ev2.forEach(e => { if (e.capa === 'melodia' && e.i === 'piano' && e.t >= total * 0.75 && e.m >= 60 && e.m < 79) e.m += 12; });
    def.ev2 = ev2; return def;
  }
  const AC_J = { // acordes del jardín: [bajo, tonos]
    F: ['F2', 'F3 A3 C4'], Am: ['A2', 'E3 A3 C4'], Bb: ['Bb2', 'F3 Bb3 D4'], Dm: ['D2', 'D3 F3 A3'],
    Gm: ['G2', 'D3 G3 Bb3'], C: ['C3', 'E3 G3 C4'], C7: ['C3', 'E3 G3 Bb3'], 'F/C': ['C3', 'F3 A3 C4'],
    'F/A': ['A2', 'F3 A3 C4'], Gm7: ['G2', 'F3 Bb3 D4']
  };
  function cancionJardin() {
    const A = ['A4:1.5 G4:.5 F4:1', 'C5:2 A4:1', 'Bb4:1 D5:1 C5:1', 'A4:3', 'D5:1.5 E5:.5 F5:1', 'G5:1 F5:1 D5:1', 'E5:1.5 D5:.5 C5:1', 'C5:1 Bb4:1 G4:1'];
    const A2 = ['A4:1.5 G4:.5 F4:1', 'C5:1 E5:1 D5:1', 'D5:1.5 C5:.5 Bb4:1', 'Bb4:1 A4:1 G4:1', 'A4:1 C5:1 F5:1', 'E5:1.5 D5:.5 A4:1', 'G4:1 C5:1 E5:1', 'F5:3'];
    const B = ['F5:2 D5:1', 'C5:2 A4:1', 'Bb4:1 C5:1 D5:1', 'E5:1.5 F5:.5 G5:1', 'F5:1.5 D5:.5 Bb4:1', 'C5:1.5 A4:.5 F4:1', 'G4:1 Bb4:1 D5:1', 'C5:3'];
    const A3 = A2.slice(0, 7).concat(['F5:2 C5:1']);
    const mel = A.concat(A2, B, A3);
    const ac = 'F Am Bb F Dm Gm C C7 F Am Bb Gm F/C Dm C7 F Bb F/A Gm C Bb F/A Gm7 C F Am Bb Gm F/C Dm C7 F'.split(' ');
    const ev = []; const BAR = 3;
    mel.forEach((s, i) => {
      const t0 = i * BAR, sec = i < 8 ? 'A' : i < 16 ? 'A2' : i < 24 ? 'B' : 'A3';
      compas(s).forEach(([b, m, d]) => {
        ev.push({ t: t0 + b, i: 'piano', m, d: d + 0.25, v: 0.5 + (b === 0 ? 0.06 : 0), capa: 'melodia' });
        if (sec === 'A3') ev.push({ t: t0 + b, i: 'caja', m: m + 12, d, v: 0.32, capa: 'celesta' });
      });
      const [bajo, tonos] = AC_J[ac[i]]; const tn = tonos.split(' ').map(nota), bj = nota(bajo);
      ev.push({ t: t0, i: 'piano', m: bj, d: 3, v: 0.42, capa: 'bajo', fijo: 1 });
      [[0.5, 0], [1, 1], [1.5, 2], [2, 1], [2.5, 0]].forEach(([b, k]) =>
        ev.push({ t: t0 + b, i: 'piano', m: tn[k], d: 0.9, v: 0.24, capa: 'arpegio' }));
      ev.push({ t: t0, i: 'colchon', m: bj + 12, d: BAR, v: 1, capa: 'colchon' });
      tn.slice(1).forEach(m => ev.push({ t: t0, i: 'colchon', m: m + 12, d: BAR, v: 0.8, capa: 'colchon' }));
      if (sec === 'B') [1.5, 2.5].forEach(b => ev.push({ t: t0 + b, i: 'caja', m: pick(tn) + 24, d: 0.5, v: 0.22, capa: 'celesta', prob: 0.55 }));
      if (sec === 'A2' && i % 2 === 0) ev.push({ t: t0, i: 'caja', m: tn[2] + 24, d: 0.5, v: 0.2, capa: 'brillo' });
    });
    return { nombre: 'jardin', bpm: 80, compases: mel.length, pulsosCompas: BAR, ev: ev.sort((a, b) => a.t - b.t),
      capas: { melodia: 0, bajo: 0, arpegio: 1, colchon: 2, celesta: 3, brillo: 4 }, ambiente: 'jardin' };
  }
  function cancionDesvan() {
    // 6/8 contado en corcheas: caja de música de cuna, como un libro viejo que se abre.
    const mel = ['A5:3 F#5:2 E5:1', 'D5:3 F#5:3', 'B5:2 A5:1 G5:2 F#5:1', 'E5:6', 'A5:3 F#5:2 A5:1', 'D6:3 B5:3', 'G5:2 F#5:1 E5:2 C#5:1', 'D5:6',
      'B5:3 D6:3', 'A5:3 F#5:3', 'G5:2 E5:1 B5:3', 'A5:6', 'B5:2 A5:1 G5:3', 'F#5:2 E5:1 D5:3', 'E5:3 C#5:2 E5:1', 'D5:6',
      // puente: el libro susurra (si menor)
      'F#5:3 D5:3', 'B5:3 A5:3', 'G5:2 F#5:1 E5:3', 'A5:6', 'F#5:3 B5:3', 'A5:2 G5:1 F#5:3', 'E5:2 D5:1 C#5:3', 'D5:6'];
    const raiz = 'D4 B3 G3 A3 D4 B3 E3 D4 G3 D4 E3 A3 G3 F#3 A3 D4 B3 G3 D4 A3 B3 G3 A3 D4'.split(' ').map(nota);
    const tercera = [4, 3, 4, 4, 4, 3, 3, 4, 4, 4, 3, 4, 4, 3, 4, 4, 3, 4, 4, 4, 3, 4, 4, 4];
    const ev = [];
    mel.forEach((s, i) => {
      const t0 = i * 6;
      compas(s).forEach(([b, m, d]) => ev.push({ t: t0 + b, i: 'caja', m, d, v: 0.62, capa: 'melodia' }));
      const r = raiz[i], tz = r + tercera[i];
      ev.push({ t: t0, i: 'caja', m: r, d: 3, v: 0.4, capa: 'melodia', fijo: 1 });
      ev.push({ t: t0 + 2, i: 'caja', m: tz, d: 1, v: 0.22, capa: 'melodia' });
      ev.push({ t: t0 + 3, i: 'caja', m: r + 7, d: 3, v: 0.3, capa: 'melodia' });
      ev.push({ t: t0 + 5, i: 'caja', m: tz, d: 1, v: 0.2, capa: 'melodia' });
      ev.push({ t: t0, i: 'colchon', m: r - 12, d: 6, v: 0.9, capa: 'colchon' });
      ev.push({ t: t0, i: 'colchon', m: tz, d: 6, v: 0.5, capa: 'colchon' });
    });
    return { nombre: 'desvan', sinOrquesta: true, bpm: 172, compases: mel.length, pulsosCompas: 6, ev: ev.sort((a, b) => a.t - b.t),
      capas: { melodia: 0, colchon: 0 }, ambiente: 'desvan', vaiven: 0.012, rubato: 0.02 };
  }
  const AC_L = { // acordes del lago: [bajo, tonos]
    Am: ['A2', 'E3 B3 C4'], Fmaj7: ['F2', 'C3 E3 A3'], C: ['C3', 'E3 G3 D4'], G: ['G2', 'D3 G3 B3'],
    Dm7: ['D2', 'F3 A3 C4'], E: ['E2', 'E3 G#3 B3'], Em: ['E2', 'E3 G3 B3'], Esus: ['E2', 'E3 A3 B3'], 'C/E': ['E2', 'G3 C4 E4'], Dm: ['D2', 'D3 F3 A3'], F: ['F2', 'C3 F3 A3']
  };
  function cancionLago() {
    // Nocturno en la menor, 4/4 lento: cristal sobre ondas de piano, como la luna sobre el agua.
    const mel = ['E5:3 D5:1', 'C5:2 A4:2', 'G4:1 C5:1 E5:2', 'D5:4', 'E5:2 A5:2', 'G5:1.5 E5:.5 C5:2', 'D5:1 F5:1 A5:2', 'G#5:4',
      'A5:3 G5:1', 'E5:2 G5:2', 'F5:1.5 E5:.5 D5:2', 'C5:2 E5:2', 'A4:1 C5:1 F5:2', 'D5:1 G5:1 B5:2', 'A5:4', 'G#5:3 r:1',
      // puente: sale la luna, todo más claro y alto
      'C6:3 B5:1', 'D6:2 B5:2', 'G5:1 B5:1 E6:2', 'C6:4', 'A5:1 C6:1 F6:2', 'D6:1.5 C6:.5 B5:2', 'A5:4', 'G#5:2 B5:2'];
    const ac = 'Am Fmaj7 C G Am Fmaj7 Dm7 E F C/E Dm Am F G Esus E F G Em Am F G Esus E'.split(' ');
    const ev = []; const BAR = 4;
    mel.forEach((s, i) => {
      const t0 = i * BAR;
      compas(s).forEach(([b, m, d]) => {
        ev.push({ t: t0 + b, i: 'cristal', m, d, v: 0.75, capa: 'melodia' });
        ev.push({ t: t0 + b + 0.02, i: 'caja', m: m + 12, d: 0.5, v: 0.16, capa: 'brillo' });
      });
      const [bajo, tonos] = AC_L[ac[i]]; const tn = tonos.split(' ').map(nota), bj = nota(bajo);
      ev.push({ t: t0, i: 'piano', m: bj, d: 4, v: 0.4, capa: 'melodia', fijo: 1 });
      if (i < 16) {
        const onda = [tn[0], tn[1], tn[2], tn[0] + 12, tn[1] + 12, tn[0] + 12, tn[2], tn[1]];
        onda.forEach((m, k) => ev.push({ t: t0 + k * 0.5, i: 'piano', m, d: 0.8, v: 0.2, capa: 'onda' }));
      } else { // en el puente las ondas se espacian y suben: agua quieta bajo la luna
        [[0, tn[0] + 12], [1.5, tn[2] + 12], [2.5, tn[1] + 12], [3, tn[2] + 12]].forEach(([b, m]) => ev.push({ t: t0 + b, i: 'piano', m, d: 1.2, v: 0.18, capa: 'onda' }));
      }
      ev.push({ t: t0, i: 'colchon', m: bj + 12, d: BAR, v: 1, capa: 'colchon' });
      ev.push({ t: t0, i: 'colchon', m: tn[1] + 12, d: BAR, v: 0.7, capa: 'colchon' });
      if (i % 2 === 1) ev.push({ t: t0 + 2.5, i: 'arpa', m: tn[2] + 24, d: 1, v: 0.35, capa: 'arpa' });
    });
    return { nombre: 'lago', bpm: 66, compases: mel.length, pulsosCompas: BAR, ev: ev.sort((a, b) => a.t - b.t),
      capas: { melodia: 0, onda: 1, colchon: 2, arpa: 3, brillo: 4 }, ambiente: 'lago' };
  }
  const AC_B = { // acordes del bosque
    G: ['G2', 'D3 G3 B3'], Em: ['E2', 'E3 G3 B3'], C: ['C3', 'E3 G3 C4'], D: ['D3', 'D3 F#3 A3'], Am: ['A2', 'E3 A3 C4'], 'G/B': ['B2', 'D3 G3 B3'], B7: ['B2', 'D#3 F#3 A3']
  };
  function cancionBosque() {
    // Sol mayor, 4/4 a 96: el pulso de los relojes, pasos decididos y curiosos.
    const mel = ['B4:1 D5:1 G5:1.5 F#5:.5', 'E5:1 D5:1 B4:2', 'C5:1 E5:1 G5:1 E5:1', 'F#5:1.5 E5:.5 D5:2',
      'B4:1 D5:1 G5:1 A5:1', 'B5:1.5 A5:.5 G5:1 E5:1', 'C5:1 E5:1 A5:1 G5:1', 'F#5:3 r:1',
      'E5:1 G5:1 C6:1.5 B5:.5', 'B5:1 A5:1 G5:2', 'A5:1 G5:1 E5:1 C5:1', 'D5:1 F#5:1 A5:2',
      'G5:1.5 F#5:.5 E5:1 B4:1', 'C5:1 E5:1 G5:2', 'A5:1 F#5:1 D5:1 F#5:1', 'G5:3 r:1',
      // puente: en lo hondo del bosque, mi menor, los relojes van a la mitad
      'B4:2 E5:2', 'G5:1.5 F#5:.5 E5:2', 'C5:1 E5:1 A5:2', 'F#5:3 D#5:1', 'E5:1 G5:1 B5:2', 'C6:1.5 B5:.5 G5:2', 'A5:1 G5:1 E5:1 C5:1', 'D5:2 F#5:2'];
    const ac = 'G Em C D G Em Am D C G/B Am D Em C D G Em C Am B7 Em C Am D'.split(' ');
    const ev = []; const BAR = 4;
    mel.forEach((s, i) => {
      const t0 = i * BAR;
      compas(s).forEach(([b, m, d]) => ev.push({ t: t0 + b, i: 'piano', m, d: Math.min(d * 0.75, 1.6), v: 0.48, capa: 'melodia' }));
      for (let b = 0; b < 4; b += (i >= 16 ? 2 : 1)) ev.push({ t: t0 + b, i: 'reloj', m: b % 2 ? nota('B6') : nota('E7'), d: 0, v: b === 0 ? 0.55 : 0.4, capa: 'melodia', fijo: 1 });
      const [bajo, tonos] = AC_B[ac[i]]; const tn = tonos.split(' ').map(nota), bj = nota(bajo);
      ev.push({ t: t0, i: 'piano', m: bj, d: 2, v: 0.36, capa: 'bajo', fijo: 1 });
      [[0, 0], [1, 7], [2, 12], [3, 7]].forEach(([b, k]) => ev.push({ t: t0 + b, i: 'pizz', m: bj + k, d: 0.5, v: 0.6, capa: 'pizz', fijo: 1 }));
      ev.push({ t: t0, i: 'colchon', m: tn[0] + 12, d: BAR, v: 0.9, capa: 'colchon' });
      ev.push({ t: t0, i: 'colchon', m: tn[2] + 12, d: BAR, v: 0.7, capa: 'colchon' });
      ev.push({ t: t0 + 2, i: 'flauta', m: tn[1] + 24, d: 1.8, v: 0.55, capa: 'flauta' });
      [0.5, 1.5, 2.5, 3.5].forEach(b => ev.push({ t: t0 + b, i: 'caja', m: pick(tn) + 24, d: 0.4, v: 0.18, capa: 'brillo', prob: 0.4 }));
    });
    return { nombre: 'bosque', bpm: 96, compases: mel.length, pulsosCompas: BAR, ev: ev.sort((a, b) => a.t - b.t),
      capas: { melodia: 0, bajo: 0, pizz: 1, colchon: 2, flauta: 3, brillo: 4 }, ambiente: 'bosque', flautaReal: true, rubato: 0.008 };
  }
  const AC_N = { // acordes de las nubes
    Bb: ['Bb2', 'F3 Bb3 D4'], Gm: ['G2', 'D3 G3 Bb3'], Eb: ['Eb3', 'G3 Bb3 Eb4'], F: ['F2', 'C3 F3 A3'],
    Cm7: ['C3', 'Eb3 G3 Bb3'], 'Bb/D': ['D3', 'F3 Bb3 D4'], Cm: ['C3', 'Eb3 G3 C4'], D: ['D3', 'D3 F#3 A3']
  };
  function cancionNubes() {
    // Si bemol, 3/4 a 72: la flauta (Alba) llama, el piano (Alejandra) responde; al final suenan juntas.
    const mel = ['D5:2 F5:1', 'G5:1.5 F5:.5 D5:1', 'Eb5:1 G5:1 Bb5:1', 'A5:3', 'F5:2 D5:1', 'Bb4:1.5 C5:.5 D5:1', 'Eb5:1 D5:1 C5:1', 'C5:3',
      'G5:2 Bb5:1', 'F5:1.5 D5:.5 Bb4:1', 'C5:1 Eb5:1 G5:1', 'F5:1 A5:1 C6:1', 'D6:2 Bb5:1', 'G5:1 F5:1 Eb5:1', 'D5:1 C5:1 A4:1', 'Bb4:3',
      // puente: el viento las separa (sol menor); cada una en su torre
      'D5:2 G5:1', 'Bb5:2 G5:1', 'C6:1.5 Bb5:.5 G5:1', 'F#5:3', 'G5:1 Bb5:1 D6:1', 'Eb6:2 D6:1', 'C6:1 Bb5:1 G5:1', 'A5:3'];
    const ac = 'Bb Gm Eb F Bb Gm Cm7 F Eb Bb/D Cm F Gm Eb F Bb Gm Eb Cm D Gm Eb Cm F'.split(' ');
    const ev = []; const BAR = 3;
    mel.forEach((s, i) => {
      const t0 = i * BAR, quien = i >= 16 ? (i < 20 ? 'alba' : 'ale') : i < 4 || (i >= 8 && i < 12) ? 'alba' : i < 8 ? 'ale' : 'juntas';
      compas(s).forEach(([b, m, d]) => {
        if (quien !== 'ale') ev.push({ t: t0 + b, i: 'flauta', m, d: d * 0.95, v: 0.8, capa: 'melodia' });
        if (quien !== 'alba') ev.push({ t: t0 + b, i: 'piano', m: quien === 'juntas' ? m - 12 : m, d: d + 0.2, v: 0.5, capa: 'melodia' });
        ev.push({ t: t0 + b, i: 'caja', m: m + 12, d: 0.4, v: 0.18, capa: 'brillo' });
      });
      const [bajo, tonos] = AC_N[ac[i]]; const tn = tonos.split(' ').map(nota), bj = nota(bajo);
      [0, 1, 2].forEach(b => ev.push({ t: t0 + b, i: 'arpa', m: tn[b] + 12, d: 1, v: 0.32, capa: 'melodia' }));
      ev.push({ t: t0, i: 'piano', m: bj, d: 3, v: 0.36, capa: 'bajo', fijo: 1 });
      ev.push({ t: t0, i: 'colchon', m: bj + 12, d: BAR, v: 0.9, capa: 'colchon' });
      ev.push({ t: t0, i: 'colchon', m: tn[2], d: BAR, v: 0.7, capa: 'colchon' });
      ev.push({ t: t0, i: 'colchon', m: tn[1] + 24, d: BAR, v: 0.5, capa: 'coro' });
    });
    return { nombre: 'nubes', bpm: 72, compases: mel.length, pulsosCompas: BAR, ev: ev.sort((a, b) => a.t - b.t),
      capas: { melodia: 0, bajo: 1, colchon: 2, brillo: 3, coro: 4 }, ambiente: 'nubes', flautaReal: true, rubato: 0.045 };
  }
  const AC_P = { Fm: ['F2', 'C3 F3 Ab3'], Db: ['Db3', 'F3 Ab3 Db4'], Bbm: ['Bb2', 'F3 Bb3 Db4'], C: ['C3', 'E3 G3 Bb3'] };
  function cancionPolilla() {
    // Nana en fa menor, 3/4 a 60: la soledad de la Polilla Gris, en caja de música.
    const mel = ['C5:2 Ab4:1', 'F4:1 Ab4:1 Db5:1', 'C5:1.5 Bb4:.5 Ab4:1', 'G4:3', 'Ab4:1 C5:1 F5:1', 'Eb5:1.5 Db5:.5 C5:1', 'Db5:1 C5:1 Bb4:1', 'Bb4:1 G4:1 E4:1'];
    const ac = 'Fm Db Bbm C Fm Db Bbm C'.split(' ');
    const ev = []; const BAR = 3;
    for (let vuelta = 0; vuelta < 2; vuelta++) mel.forEach((s, j) => {
      const i = vuelta * 8 + j, t0 = i * BAR;
      compas(s).forEach(([b, m, d]) => {
        ev.push({ t: t0 + b, i: 'caja', m: m + (vuelta ? 12 : 0), d, v: 0.6, capa: 'melodia' });
        if (vuelta) ev.push({ t: t0 + b, i: 'flauta', m, d: d * 0.95, v: 0.55, capa: 'flauta' });
      });
      const [bajo, tonos] = AC_P[ac[j]]; const tn = tonos.split(' ').map(nota), bj = nota(bajo);
      ev.push({ t: t0, i: 'piano', m: bj, d: 3, v: 0.34, capa: 'melodia', fijo: 1 });
      ev.push({ t: t0 + 1, i: 'piano', m: tn[1], d: 1.5, v: 0.22, capa: 'melodia' });
      ev.push({ t: t0 + 2, i: 'piano', m: tn[2], d: 1, v: 0.2, capa: 'melodia' });
      ev.push({ t: t0, i: 'colchon', m: bj + 12, d: BAR, v: 0.8, capa: 'colchon' });
    });
    return { nombre: 'polilla', bpm: 60, compases: 16, pulsosCompas: BAR, ev: ev.sort((a, b) => a.t - b.t),
      capas: { melodia: 0, colchon: 1, flauta: 2 }, ambiente: 'desvan' };
  }
  function cancionFinal() {
    // El vals del jardín, más lento y con todo el color: el libro recupera sus colores.
    const d = cancionJardin();
    d.ev.forEach(e => { if (e.i === 'colchon') e.v *= 1.2; });
    const ac = 'F Am Bb F Dm Gm C C7 F Am Bb Gm F/C Dm C7 F Bb F/A Gm C Bb F/A Gm7 C F Am Bb Gm F/C Dm C7 F'.split(' ');
    ac.forEach((a, i) => { const tn = AC_J[a][1].split(' ').map(nota); if (i >= 16) d.ev.push({ t: i * 3, i: 'flauta', m: tn[2] + 12, d: 2.8, v: 0.5, capa: 'melodia' }); });
    d.ev.sort((a, b) => a.t - b.t);
    return Object.assign(d, { nombre: 'final', bpm: 72, capas: { melodia: 0, bajo: 0, arpegio: 0, colchon: 0, celesta: 0, brillo: 0 }, ambiente: 'final' });
  }
  const AC_T = { D: ['D3', 'A3 D4 F#4'], Bm: ['B2', 'F#3 B3 D4'], G: ['G2', 'D3 G3 B3'], A: ['A2', 'E3 A3 C#4'],
    'F#m': ['F#2', 'C#3 F#3 A3'], 'D/F#': ['F#2', 'A3 D4 F#4'], Em: ['E2', 'E3 G3 B3'] };
  function cancionTema() {
    // Tema principal (pantalla de título): el motivo del vals convertido en himno de orquesta, re mayor, 4/4 a 76.
    const mel = ['F#5:1.5 E5:.5 D5:2', 'A5:2 F#5:2', 'G5:1 A5:1 B5:2', 'A5:3 r:1', 'F#5:1.5 E5:.5 D5:2', 'C#6:2 A5:2', 'B5:1 A5:1 G5:1 E5:1', 'E5:3 r:1',
      'D6:2 B5:2', 'B5:1.5 A5:.5 G5:2', 'A5:1 F#5:1 D5:2', 'G5:1 F#5:1 E5:2', 'B5:2 D6:2', 'C#6:1.5 B5:.5 A5:2', 'B5:1 A5:1 G5:1 E5:1', 'D5:4'];
    const ac = 'D Bm G A D F#m G A Bm G D/F# Em G A G D'.split(' ');
    const ev = []; const BAR = 4;
    mel.forEach((s, i) => {
      const t0 = i * BAR;
      compas(s).forEach(([b, m, d]) => {
        if (i < 8) ev.push({ t: t0 + b, i: 'trompa', m: m - 12, d: d * 0.95, v: 0.75, capa: 'melodia' });      // las trompas presentan el tema
        else { ev.push({ t: t0 + b, i: 'violin', m, d: d * 0.97, v: 0.8, capa: 'melodia' });                    // los violines lo cantan
          if (i >= 12) ev.push({ t: t0 + b, i: 'trompa', m: m - 12, d: d * 0.95, v: 0.55, capa: 'melodia' }); }
      });
      const [bajo, tonos] = AC_T[ac[i]]; const tn = tonos.split(' ').map(nota), bj = nota(bajo);
      ev.push({ t: t0, i: 'chelo', m: bj, d: BAR * 0.98, v: 0.7, capa: 'melodia', fijo: 1 });
      tn.forEach(m => ev.push({ t: t0, i: 'colchon', m: m + 12, d: BAR, v: 0.7, capa: 'melodia' }));
      [0, 1, 2, 3, 4, 5, 6, 7].forEach(k => ev.push({ t: t0 + k * 0.5, i: 'arpa', m: [tn[0], tn[1], tn[2], tn[0] + 12, tn[1] + 12, tn[2] + 12, tn[0] + 24, tn[2] + 12][k], d: 1, v: 0.28, capa: 'melodia' }));
      if (i % 4 === 0 || i === 15) ev.push({ t: t0, i: 'timbal', m: nota('D2'), d: 1, v: i === 15 ? 0.8 : 0.5, capa: 'melodia' });
      if (i >= 8 && i % 2 === 1) ev.push({ t: t0 + 3, i: 'caja', m: tn[2] + 24, d: 0.5, v: 0.2, capa: 'melodia' });
    });
    return { nombre: 'tema', sinOrquesta: true, bpm: 76, compases: mel.length, pulsosCompas: BAR, ev: ev.sort((a, b) => a.t - b.t),
      capas: { melodia: 0 }, ambiente: 'final' };
  }

  /* ---------------- cinemáticas: piezas de una sola pasada, hechas a la medida de sus momentos ----------------
     S.musica('cine12', { marcas: {...} }). 1 pulso = 1 segundo, así las marcas van en segundos.
     Para saltarlas basta con pedir la música siguiente: se funden sin cortes. */
  const CINE_CAP = { // motivo de cada capítulo: melodía, bajo y acorde
    1: { mel: 'A4:1.5 G4:.5 F4:1 C5:2 A4:1 Bb4:1 D5:1 C5:1 F5:3', bajo: ['F2', 'Bb2', 'C3', 'F2'], ac: ['F3 A3 C4', 'F3 Bb3 D4', 'E3 G3 Bb3', 'F3 A3 C4'], solo: 'piano' },
    2: { mel: 'E5:3 D5:1 C5:2 A4:2', bajo: ['A2', 'F2'], ac: ['E3 A3 C4', 'F3 A3 C4'], solo: 'cristal' },
    3: { mel: 'B4:1 D5:1 G5:1.5 F#5:.5 G5:3', bajo: ['G2', 'G2'], ac: ['D3 G3 B3', 'D3 G3 B3'], solo: 'piano' },
    4: { mel: 'D5:2 F5:1 G5:1.5 F5:.5 D5:1 Bb5:3', bajo: ['Bb2', 'G2', 'Bb2'], ac: ['F3 Bb3 D4', 'D3 G3 Bb3', 'F3 Bb3 D4'], solo: 'flauta' },
    5: { mel: 'C5:2 Ab4:1 F4:1 Ab4:1 Db5:1 C5:3', bajo: ['F2', 'Db3', 'F2'], ac: ['C3 F3 Ab3', 'F3 Ab3 Db4', 'C3 F3 Ab3'], solo: 'caja' }
  };
  // acorde «de paso» (dominante del capítulo al que se va)
  const CINE_PUENTE = { 2: ['E2', 'E3 G#3 B3'], 3: ['D3', 'D3 F#3 A3'], 4: ['F2', 'C3 F3 A3'], 5: ['C3', 'E3 G3 Bb3'] };
  function cineNotas(ev, str, t0, dur, i, v, subir) { // coloca un motivo para que ocupe justo «dur» segundos
    const ns = compas(str), tot = Math.max(...ns.map(n => n[0] + n[2])), k = dur / tot;
    ns.forEach(([b, m, d]) => ev.push({ t: t0 + b * k, i, m: m + (subir || 0), d: d * k * 0.97, v, capa: 'melodia', fijo: 1 }));
  }
  function cineAcorde(ev, t, d, tonos, v, sube) { tonos.split(' ').forEach(n => ev.push({ t, i: 'colchon', m: nota(n) + (sube === undefined ? 12 : sube), d, v, capa: 'melodia', fijo: 1 })); }
  function cineArpa(ev, t, paso, tonos, v, n, baja) {
    const tn = tonos.split(' ').map(nota);
    for (let i = 0; i < n; i++) { const k = baja ? n - 1 - i : i; ev.push({ t: t + i * paso, i: 'arpa', m: tn[k % 3] + 12 * (Math.floor(k / 3)), d: 1, v, capa: 'melodia', fijo: 1 }); }
  }
  const nb = (ev, t, i, n, d, v) => ev.push({ t, i, m: nota(n), d, v, capa: 'melodia', fijo: 1 });
  const CINE_MARCAS = { // tiempos de las cinemáticas montadas (parche/cine.js)
    1: { color: 4.6, abrazo: 7.0, pagina: 7.9, mapa: 9.6, llegada: 13.5, polilla: 14.6, gota: 16.65, fin: 18.5 },
    2: { color: 5.0, abrazo: 7.1, pagina: 8.0, mapa: 9.7, llegada: 13.9, polilla: 14.8, gota: 17.2, fin: 19.0 },
    3: { color: 4.9, abrazo: 7.4, pagina: 8.0, mapa: 9.7, llegada: 14.1, polilla: 15.1, gota: 17.6, fin: 19.4 },
    4: { color: 4.5, abrazo: 7.2, pagina: 8.0, mapa: 9.7, llegada: 13.9, gotas: 14.2, polilla: 16.3, andan: 17.1, fundido: 20.7, fin: 21.3 }
  };
  function cancionCine(de, a, marcas) {
    const M = Object.assign({}, CINE_MARCAS[de], marcas);
    const A = CINE_CAP[de], B = CINE_CAP[a], P = CINE_PUENTE[a], ev = [];
    const raizA = A.ac[0].split(' ').map(nota);
    // 1) entran andando en el escenario todavía gris: el motivo a solas, tanteando, con el bajo que camina
    cineAcorde(ev, 0.2, M.color - 0.2, A.ac[0], 0.3, 0);   // cuerdas muy suaves debajo: la página nunca empieza muda
    cineNotas(ev, A.mel, 0.2, M.color - 0.5, A.solo === 'caja' ? 'caja' : 'piano', 0.38);
    const andar = Math.max(2, Math.round(M.color / 0.8)), pa = M.color / andar;
    for (let i = 0; i < andar; i++) ev.push({ t: i * pa, i: 'pizz', m: nota(A.bajo[0]) + (i % 2 ? 7 : 0), d: 0.3, v: 0.28, capa: 'melodia', fijo: 1 });
    cineArpa(ev, M.color - 0.45, 0.075, A.ac[0], 0.3, 6);                  // el farol se levanta
    // 2) vuelve el color (el clímax): el mismo motivo con toda la orquesta, hasta el abrazo
    const tC = Math.max(1.5, M.abrazo - M.color), paso = tC / A.bajo.length;
    cineNotas(ev, A.mel, M.color, tC, 'violin', 0.82);
    A.bajo.forEach((bj, i) => {
      const t = M.color + i * paso, cr = 0.7 + 0.3 * (i + 1) / A.bajo.length;
      nb(ev, t, 'chelo', bj, paso, 0.65 * cr); cineAcorde(ev, t, paso, A.ac[i], 0.8 * cr);
      cineArpa(ev, t + 0.04, paso / 6, A.ac[i], 0.28 * cr, 6);
      if (i >= A.bajo.length - 2) nb(ev, t, 'trompa', bj.replace(/\d/, d => +d + 1), paso * 0.95, 0.45);
    });
    nb(ev, M.abrazo, 'timbal', 'D2', 1, 0.45);
    if (de === 3) [0, 0.6, 1.2, 1.8].forEach((dt, i) => { nb(ev, M.color + dt, 'reloj', i % 2 ? 'B6' : 'E7', 0, 0.8); nb(ev, M.color + dt, 'pizz', ['G3', 'B3', 'D4', 'G4'][i], 0.4, 0.6); });   // el verde avanza a golpes de tic
    // el abrazo: el acorde se queda, cálido
    cineAcorde(ev, M.abrazo, M.pagina - M.abrazo + 0.4, A.ac[A.ac.length - 1], 0.7);
    [0, 1].forEach(i => ev.push({ t: M.abrazo + i * 0.4, i: 'flauta', m: raizA[i + 1] + 24, d: i ? 0.8 : 0.4, v: 0.5, capa: 'melodia', fijo: 1 }));
    // 3) pasa la página y avanzan por el mapa: paso ligero sobre la dominante de lo que viene
    cineArpa(ev, M.pagina, 0.07, P[1], 0.35, 9);
    const nPasos = Math.max(4, Math.round((M.llegada - M.mapa) / 0.42)), tp = (M.llegada - M.mapa) / nPasos;
    const pt = P[1].split(' ').map(nota);
    cineAcorde(ev, M.pagina + 0.5, M.mapa - M.pagina - 0.5, P[1], 0.4);
    for (let i = 0; i < nPasos; i++) ev.push({ t: M.mapa + i * tp, i: 'pizz', m: i % 2 ? pt[1 + (i >> 1) % 2] - 12 : nota(P[0]), d: 0.3, v: 0.35 + 0.25 * i / nPasos, capa: 'melodia', fijo: 1 });
    const tm = (M.llegada - M.mapa) / 6;
    [0, 1, 2, 1, 2, 0].forEach((k, i) => ev.push({ t: M.mapa + i * tm, i: 'flauta', m: pt[k] + (i === 5 ? 36 : 24), d: tm * 0.92, v: 0.52, capa: 'melodia', fijo: 1 }));
    cineAcorde(ev, M.mapa, M.llegada - M.mapa, P[1], 0.55);
    if (de === 3) cineArpa(ev, M.mapa + 0.8, (M.llegada - M.mapa - 1.4) / 12, P[1], 0.3, 12);   // suben volando por la cascada
    if (de === 4) return cineUltima(ev, M);
    // 4) llega el escenario nuevo, sin color: casi vacío, el motivo nuevo muy suave y despacio
    cineNotas(ev, B.mel, M.llegada + 0.2, Math.max(2, M.gota - M.llegada - 0.4), B.solo, 0.42);
    nb(ev, M.llegada, 'piano', B.bajo[0], 3, 0.3);
    cineAcorde(ev, M.llegada, M.gota - M.llegada, B.ac[0], 0.32, 0);
    // aparece la Polilla: su tercera que cae, grave
    const raiz = nota(B.bajo[0]) % 12 + 60, ter = a === 2 || a === 5 ? 3 : 4;
    [[0, raiz + 7], [0.6, raiz + ter]].forEach(([dt, m]) => ev.push({ t: M.polilla + dt, i: 'chelo', m: m - 12, d: 0.9, v: 0.45, capa: 'melodia', fijo: 1 }));
    // 5) la gota toca el agua: dos notas de cristal y se queda en el aire hasta el fundido
    [[0, raiz + 7], [0.45, raiz + ter]].forEach(([dt, m], i) => ev.push({ t: M.gota + dt, i: 'caja', m: m + 12, d: 1.6, v: 0.5 - i * 0.08, capa: 'melodia', fijo: 1 }));
    ev.push({ t: M.gota + 0.45, i: 'chelo', m: nota(B.bajo[0]), d: Math.max(1, M.fin - M.gota - 0.45), v: 0.35, capa: 'melodia', fijo: 1 });
    return piezaCine('cine' + de + a, ev, M.fin, a === 5 ? 'desvan' : null);
  }
  function cineUltima(ev, M) {
    // La última página, todavía en blanco: misterio y esperanza, sin sonar a final.
    cineAcorde(ev, M.llegada, M.polilla - M.llegada, 'F3 Ab3 C4', 0.3, 0); nb(ev, M.llegada, 'chelo', 'F2', M.polilla - M.llegada, 0.35);
    ['F5', 'A5', 'C6', 'D6', 'F6'].forEach((n, i) => nb(ev, M.gotas + i * 0.28, 'caja', n, 1.2, 0.45));   // los cinco colores giran
    cineNotas(ev, 'C5:2 Ab4:1 F4:3', M.polilla, M.andan - M.polilla + 0.4, 'caja', 0.45);                  // baja la Polilla: su nana
    for (let i = 0; i < 5; i++) nb(ev, M.andan + i * 0.45, 'pizz', i % 2 ? 'C3' : 'F2', 0.3, 0.3);          // las niñas entran andando
    nb(ev, M.andan + 0.3, 'flauta', 'A5', 0.8, 0.45); nb(ev, M.andan + 1.2, 'flauta', 'C6', 1.0, 0.5);
    // se queda abierto: acorde suspendido sobre do, que pide la página siguiente
    const t = M.andan + 2.2; cineAcorde(ev, t, M.fin - t, 'F3 G3 C4', 0.6); nb(ev, t, 'chelo', 'C3', M.fin - t, 0.45); nb(ev, t + 0.3, 'caja', 'G6', 1.5, 0.35);
    cineArpa(ev, t, 0.16, 'C4 F4 G4', 0.3, 7);
    return piezaCine('cine45', ev, M.fin, null);
  }
  function cancionCineIntro(marcas) {
    // Antes del diálogo del desván: suben andando con el farol, truena, se agachan ante el baúl y brilla la cerradura.
    const M = Object.assign({ rayo: 2.9, llegan: 4.8, agachan: 6.0, cerradura: 7.2, fundido: 8.6, fin: 9.6 }, marcas), ev = [];
    cineArpa(ev, 0.15, 0.09, 'D4 F#4 A4', 0.24, 5);
    cineAcorde(ev, 0.15, M.rayo - 0.15, 'D3 F#3 A3', 0.33, 0);
    cineNotas(ev, 'A5:3 F#5:2 E5:1 D5:3 F#5:3', 0.3, M.llegan - 0.3, 'caja', 0.55);
    for (let i = 0, t = 0.2; t < M.llegan - 0.3; i++, t += 0.6) nb(ev, t, 'pizz', i % 2 ? 'A2' : 'D3', 0.3, 0.24);   // suben andando
    // trueno suave: el acorde se ensombrece
    nb(ev, M.rayo, 'timbal', 'D2', 1, 0.3); nb(ev, M.rayo, 'chelo', 'B2', M.llegan - M.rayo, 0.4);
    cineAcorde(ev, M.rayo, M.llegan - M.rayo, 'D3 F#3 B3', 0.35, 0);
    // llegan junto al baúl y se agachan: las cuerdas esperan
    nb(ev, M.llegan, 'chelo', 'G2', M.cerradura - M.llegan, 0.5);
    cineAcorde(ev, M.llegan, M.cerradura - M.llegan, 'D3 G3 B3', 0.5);
    nb(ev, M.agachan, 'flauta', 'D6', 0.5, 0.4); nb(ev, M.agachan + 0.5, 'flauta', 'B5', 0.6, 0.4);
    // brilla la cerradura de luna y la flauta deja la pregunta en el aire
    ['A5', 'C#6', 'E6'].forEach((n, i) => nb(ev, M.cerradura + i * 0.22, 'caja', n, 0.9, 0.42));
    nb(ev, M.cerradura + 0.8, 'flauta', 'E6', M.fin - M.cerradura - 0.8, 0.45);
    nb(ev, M.cerradura, 'chelo', 'A2', M.fin - M.cerradura, 0.45);
    cineAcorde(ev, M.cerradura, M.fin - M.cerradura, 'E3 A3 D4', 0.55);
    return piezaCine('cineIntro', ev, M.fin, 'desvan');
  }
  function cancionCineFin(marcas) {
    // El final: escampa, entra el sol, la mariposa sale del libro y las niñas se van andando.
    const M = Object.assign({ luz: 1.5, libro: 3.0, andan: 7.5, acerca: 11.0, funde: 12.3, fin: 13.5 }, marcas), ev = [];
    cineAcorde(ev, 0, M.luz, 'D3 G3 B3', 0.3, 0); nb(ev, 0, 'chelo', 'G2', M.luz, 0.35);
    // entra la luz: acorde que se abre y arpa hacia arriba
    cineArpa(ev, M.luz, (M.libro - M.luz) / 9, 'D4 F#4 A4', 0.3, 9);
    cineAcorde(ev, M.luz, M.libro - M.luz, 'A3 D4 F#4', 0.55); nb(ev, M.luz, 'chelo', 'D3', M.libro - M.luz, 0.5);
    // brilla el libro y sale la mariposa: la tercera triste de la Polilla, ahora mayor y hacia arriba
    ['D5', 'F#5', 'A5', 'D6'].forEach((n, i) => nb(ev, M.libro + i * 0.16, 'caja', n, 1.2, 0.42));
    cineNotas(ev, 'F#5:1.5 E5:.5 D5:2 A5:2 F#5:2', M.libro + 0.6, M.andan - M.libro - 0.6, 'violin', 0.7);
    const med = (M.andan - M.libro) / 2;
    [['B2', 'F#3 B3 D4'], ['G2', 'D3 G3 B3']].forEach(([bj, ac], i) => { const t = M.libro + i * med; nb(ev, t, 'chelo', bj, med, 0.5); cineAcorde(ev, t, med, ac, 0.65); cineArpa(ev, t + 0.1, med / 7, ac, 0.24, 6); });
    ['A5', 'B5', 'D6', 'E6', 'F#6'].forEach((n, i) => nb(ev, M.libro + 1.2 + i * 0.55, 'flauta', n, 0.4, 0.3));   // aletea
    // se van andando: paso tranquilo, la nana del desván
    for (let i = 0, t = M.andan; t < M.acerca; i++, t += 0.6) nb(ev, t, 'pizz', ['D3', 'A2', 'F#3', 'A2'][i % 4], 0.3, 0.32);
    cineNotas(ev, 'A5:3 F#5:2 E5:1 D5:3 F#5:3', M.andan, M.acerca - M.andan, 'caja', 0.55);
    cineAcorde(ev, M.andan, M.acerca - M.andan, 'D3 F#3 A3', 0.45, 0); nb(ev, M.andan, 'chelo', 'D3', M.acerca - M.andan, 0.4);
    // la cámara se acerca al libro: dominante y reposo
    nb(ev, M.acerca, 'chelo', 'A2', M.funde - M.acerca, 0.45); cineAcorde(ev, M.acerca, M.funde - M.acerca, 'E3 A3 C#4', 0.5);
    nb(ev, M.acerca, 'flauta', 'E6', M.funde - M.acerca, 0.4);
    nb(ev, M.funde, 'chelo', 'D3', M.fin - M.funde, 0.45); cineAcorde(ev, M.funde, M.fin - M.funde, 'D3 F#3 A3', 0.55);
    nb(ev, M.funde, 'caja', 'D6', 1.5, 0.45); nb(ev, M.funde + 0.35, 'caja', 'A6', 1.2, 0.3);
    return piezaCine('cineFin', ev, M.fin, null);
  }
  function cancionCineTrans(marcas) {
    // De niñas a princesas: la gota sube, estalla en color, las viste y el desván se vuelve jardín.
    const M = Object.assign({ estalla: 1.35, alas: 1.6, blanco: 2.1, cambio: 3.0, color: 3.8, posan: 5.1, fin: 7.4 }, marcas), ev = [];
    nb(ev, 0, 'chelo', 'A2', M.estalla, 0.4); cineArpa(ev, 0.1, (M.estalla - 0.15) / 7, 'A3 C#4 E4', 0.3, 7);
    // estalla la gota
    nb(ev, M.estalla, 'timbal', 'D2', 1, 0.4); nb(ev, M.estalla, 'chelo', 'D3', M.blanco - M.estalla, 0.55);
    cineAcorde(ev, M.estalla, M.blanco - M.estalla, 'F#3 A3 D4', 0.6);
    ['D5', 'E5', 'F#5', 'A5'].forEach((n, i) => nb(ev, M.alas + i * (M.cambio - M.alas) / 4, 'violin', n, (M.cambio - M.alas) / 4 + 0.1, 0.5 + i * 0.07));   // suben
    ['A5', 'D6', 'F#6', 'A6'].forEach((n, i) => nb(ev, M.blanco + i * 0.2, 'caja', n, 1, 0.34));
    cineAcorde(ev, M.blanco, M.cambio - M.blanco, 'G3 B3 D4', 0.65); nb(ev, M.blanco, 'chelo', 'G2', M.cambio - M.blanco, 0.55);
    // ya son princesas: el tema principal
    cineNotas(ev, 'F#5:1.5 E5:.5 D5:2 A5:2', M.cambio, M.posan - M.cambio, 'violin', 0.82);
    cineNotas(ev, 'A4:2 A4:2 D5:2', M.cambio, M.posan - M.cambio, 'trompa', 0.45);
    nb(ev, M.cambio, 'chelo', 'D3', M.posan - M.cambio, 0.65); cineAcorde(ev, M.cambio, M.posan - M.cambio, 'A3 D4 F#4', 0.8);
    cineArpa(ev, M.color, 0.09, 'D4 F#4 A4', 0.32, 10);
    // se posan en el jardín sin color: queda suave, esperando
    nb(ev, M.posan, 'chelo', 'G2', M.fin - M.posan, 0.45); cineAcorde(ev, M.posan, M.fin - M.posan, 'D3 G3 B3', 0.5);
    cineNotas(ev, 'B5:1 A5:1 F#5:2', M.posan + 0.1, M.fin - M.posan - 0.1, 'flauta', 0.45);
    return piezaCine('cineTrans', ev, M.fin, null);
  }
  function piezaCine(nombre, ev, fin, ambiente) {
    return { nombre, unaVez: true, sinOrquesta: true, flautaReal: true, rubato: 0, bpm: 60, compases: 1, pulsosCompas: Math.ceil(fin) + 4,
      ev: ev.sort((a, b) => a.t - b.t), capas: { melodia: 0 }, ambiente };
  }

  /* ---------------- puzles largos: cuatro arreglos que se turnan, y la tensión al acercarse ---------------- */
  // vuelta 0: original · 1: variante · 2: «respiro» (la melodía cambia de instrumento y se vacía el fondo) · 3: arpa y chelo que canta
  const RESPIRO = { jardin: 'violin', lago: 'arpa', bosque: 'flauta', nubes: 'piano', polilla: 'arpa', desvan: 'arpa' };
  function arreglos(def) {
    const pc = def.pulsosCompas, total = def.compases * pc, otro = RESPIRO[def.nombre];
    if (!otro) return def;
    const fondo = c => c === 'arpegio' || c === 'onda' || c === 'pizz';
    const resp = [];
    def.ev.forEach(e => {
      if (fondo(e.capa) && e.t < total / 2) return;          // primera mitad sin el acompañamiento: el aire descansa
      if (e.capa === 'celesta' || e.capa === 'brillo' || e.capa === 'flauta') return;
      const c = Object.assign({}, e);
      if (c.capa === 'melodia' && !c.fijo && (c.i === 'piano' || c.i === 'cristal' || c.i === 'caja' || c.i === 'flauta')) {
        c.i = otro; if (otro === 'violin') c.v *= 1.1; if (otro === 'arpa') c.v *= 1.15;
        while (otro === 'violin' && c.m < 55) c.m += 12;
      }
      resp.push(c);
    });
    const canta = [];
    def.ev.forEach(e => {
      const c = Object.assign({}, e);
      if (fondo(c.capa) && c.i === 'piano') { c.i = 'arpa'; c.m += 12; c.v *= 1.15; }
      // del colchón se queda una sola voz, que pasa a ser un chelo cantando (mismas notas de acorde, sin sumar carga)
      if (c.capa === 'colchon') {
        const primero = !canta.some(x => x.capa === 'colchon' && x.t === c.t);
        if (primero) { c.i = 'chelo'; c.v = 0.42; const sig = def.ev.filter(x => x.capa === 'colchon' && x.t === c.t); c.m = sig[sig.length - 1].m - 12; }
      }
      canta.push(c);
    });
    def.arr = [def.ev, def.ev2 || def.ev, resp, canta];
    return def;
  }
  // Capa de tensión: un pulso de chelos (y timbal suave al final) sobre el bajo de cada compás.
  function tensiones(def) {
    const pc = def.pulsosCompas, ext = [];
    if (def.unaVez || def.nombre === 'tema') return def;
    const bajos = {};
    def.ev.forEach(e => { if (e.fijo && e.t % pc === 0 && e.i !== 'reloj' && e.i !== 'trompa' && e.i !== 'timbal') bajos[e.t / pc] = e.m; });
    for (let c = 0; c < def.compases; c++) {
      let m = bajos[c]; if (m === undefined) continue;
      while (m > 50) m -= 12; while (m < 38) m += 12;
      for (let b = 0; b < pc; b += pc === 6 ? 3 : 1)
        ext.push({ t: c * pc + b, i: 'pizz', m: m + (b ? 12 : 0), d: 0.4, v: b ? 0.3 : 0.45, capa: 'tension', nivel: 1 });
      ext.push({ t: c * pc + (pc === 6 ? 4.5 : pc - 0.5), i: 'pizz', m: m + 7, d: 0.3, v: 0.25, capa: 'tension', nivel: 2 });
      if (c % 2 === 0) ext.push({ t: c * pc, i: 'timbal', m: m > 45 ? m - 12 : m, d: 1, v: 0.28, capa: 'tension', nivel: 2 });
    }
    const junta = l => l.concat(ext).sort((a, b) => a.t - b.t);
    def.arr = (def.arr || [def.ev, def.ev2 || def.ev]).map(junta);
    return def;
  }
  const CANCIONES = { cineIntro: cancionCineIntro, cineTrans: cancionCineTrans, cineFin: cancionCineFin, cine12: m => cancionCine(1, 2, m), cine23: m => cancionCine(2, 3, m), cine34: m => cancionCine(3, 4, m), cine45: m => cancionCine(4, 5, m),
    tema: cancionTema, jardin: cancionJardin, desvan: cancionDesvan, lago: cancionLago, bosque: cancionBosque, nubes: cancionNubes, polilla: cancionPolilla, final: cancionFinal };
  const INSTR = { piano, colchon,
    // la caja de música pasa a glockenspiel con orquesta (salvo en el desván y la portada, que son la caja del libro)
    caja: (t, m, d, v, out) => {
      // cap. 5 (nana de la Polilla): el glockenspiel sonaba estridente; canta el arpa, más grave, y del glockenspiel queda un brillo lejano
      if (pista && pista.def.nombre === 'polilla' && usaOrq() && muestra('arpa', t, m > 81 ? m - 12 : m, d, v * 1.15, out)) { muestra('glock', t, m > 81 ? m - 12 : m, d, v * 0.12, out, { rel: 0.4, afina: 2 }); return; }
      if (!(usaOrq() && pista && !pista.def.sinOrquesta && muestra('glock', t, m, d, v * 1.1, out, { rel: 0.4, afina: 2 }))) caja(t, m, d, v, out); }, cristal, reloj, arpa: (t, m, d, v, out) => arpa(t, m, v, out),
    // en la música, la flauta pasa a violines y el pizzicato a chelos spiccato cuando hay orquesta
    flauta: (t, m, d, v, out) => { if (pista && pista.def.flautaReal && usaOrq() && !antes) return flauta(t, m, d, v, out);
      if (!(usaOrq() && muestra('violines', t, m < 60 ? m + 12 : m, d + (antes ? 0 : 0.08), v * 0.9, out, { ataque: 0.07, rel: 0.3 }))) flauta(t, m, d, v, out); },
    pizz: (t, m, d, v, out) => { if (!(usaOrq() && muestra('chelosSpic', t, m, d, v * 0.9, out))) pizz(t, m, d, v, out); },
    violin: (t, m, d, v, out) => { if (!(usaOrq() && muestra('violines', t, m, d, v, out, { ataque: 0.06, rel: 0.35 }))) flauta(t, m, d, v, out); },
    chelo: (t, m, d, v, out) => { if (!(usaOrq() && muestra('chelos', t, m, d, v, out, { ataque: 0.05, rel: 0.4 }))) piano(t, m, d, v * 0.8, out); },
    trompa: (t, m, d, v, out) => { if (!(usaOrq() && muestra('trompa', t, m, d, v, out, { ataque: 0.09, rel: 0.4 }))) colchon(t, m, d, v * 1.4, out); },
    timbal: (t, m, d, v, out) => { if (!(usaOrq() && muestra('timbal', t, m, 2.2, v, out, { rel: 0.5 }))) tono(t, 0.8, { f: mtof(m), f2: mtof(m) * 0.9, vol: 0.14 * v, out }); }
  };
  // Orquestación automática: trompas que sostienen el bajo (color >= 2) y timbal en el inicio de cada sección (color >= 3).
  function orquestar(def) {
    if (def.sinOrquesta) return def;
    const pc = def.pulsosCompas, ext = [];
    def.ev.forEach(e => {
      if (!e.fijo || e.t % pc) return;
      const compas = e.t / pc;
      if (compas % 2 === 0) { let m = e.m + 12; while (m < 48) m += 12; ext.push({ t: e.t, i: 'trompa', m, d: pc * 2 * 0.95, v: 0.5, capa: 'trompa', soloOrq: 1 }); }
      if (compas % 8 === 0) { const tm = 38 + ((e.m - 38) % 12 + 12) % 12; ext.push({ t: e.t, i: 'timbal', m: tm > 45 ? tm - 12 : tm, d: 1, v: 0.6, capa: 'timbal', soloOrq: 1 }); }
    });
    def.ev = def.ev.concat(ext).sort((a, b) => a.t - b.t);
    def.capas = Object.assign({ trompa: 2, timbal: 3 }, def.capas);
    return def;
  }

  const SOSTENIDOS = { colchon: 1, chelo: 1, violines: 1, flauta: 1, trompa: 1 };
  S.musica = function (nombre, opc) {
    if (!ctx) return;
    opc = opc || {}; const fund = opc.fundido === undefined ? 2 : opc.fundido;
    if (pista && pista.def.nombre === nombre && !pista.def.unaVez) return;
    nivelCerca = 0;
    const t = ctx.currentTime;
    if (pista) { const g = pista.g; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0.0001, t + fund); pista = null; }
    if (!nombre || !CANCIONES[nombre]) return;
    let def = CANCIONES[nombre](opc.marcas);
    if (def.unaVez && opc.desde) def.ev = def.ev.filter(e => e.t >= opc.desde - 0.05 || (SOSTENIDOS[e.i] && e.t + e.d > opc.desde + 0.4)).map(e => Object.assign({}, e, { t: Math.max(0, e.t - opc.desde), d: e.t < opc.desde - 0.05 ? e.t + e.d - opc.desde : e.d })).sort((x, y) => x.t - y.t);   // solo un trozo de la cinemática; lo que venía sonando sigue
    if (def.unaVez && opc.hasta) def.ev = def.ev.filter(e => e.t < opc.hasta - (opc.desde || 0) - 0.02);
    if (!def.unaVez) { def = variante(orquestar(def)); def = tensiones(variado ? arreglos(def) : def); }
    const g = ganancia(busMus); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(1, t + Math.max(0.05, fund * 0.6));
    pista = { def, g, t0: t + 0.15, idx: 0, vuelta: 0, spb: 60 / def.bpm };
    pista.largo = def.compases * def.pulsosCompas * pista.spb;
  };
  S.musicaActual = () => pista ? pista.def.nombre : null;
  // Cambio de escena en una sola llamada: efecto de página y fundido a la música nueva.
  S.escena = function (nombre, opc) {
    opc = opc || {};
    if (!ctx) return;
    if (opc.efecto !== false) S.efecto(opc.efecto || 'transicion', { a: nombre });
    if (nombre !== undefined) S.musica(nombre, { fundido: opc.fundido === undefined ? 1.6 : opc.fundido });
  };
  // S.cerca(0..2): 0 normal, 1 ya queda poco (pulso de chelos), 2 a punto de resolverlo (más pulso y timbal suave)
  let nivelCerca = 0, variado = true;
  S.variaciones = function (on) { if (on !== undefined) variado = !!on; return variado; };   // false = como antes de esta ampliación (para comparar)
  // ir a uno de los cuatro arreglos (para escucharlos en la página sin esperar a que dé la vuelta)
  S.arreglo = function (n) {
    if (!pista || !pista.def.arr) return pista ? pista.vuelta % 2 : 0;
    if (n === undefined) return pista.vuelta % pista.def.arr.length;
    const nom = pista.def.nombre, cerca = nivelCerca; S.musica(null, { fundido: 0.3 }); S.musica(nom, { fundido: 0.3 });
    nivelCerca = cerca; pista.vuelta = n; pista.t0 -= n * pista.largo;
    return n;
  };
  S.cerca = function (n) { if (n !== undefined) nivelCerca = Math.max(0, Math.min(2, n | 0)); return nivelCerca; };
  S.color = function (n) { nivelColor = Math.max(0, Math.min(4, n | 0)); return nivelColor; };

  let vivas = [];  // fin de cada nota sonando, para limitar la polifonía en móviles
  const MAX_NOTAS = 16, MAX_VOCES = 34;
  let respiroHasta = 0;
  function programarMusica(ahora, horiz) {
    if (!pista) return;
    const p = pista, d = p.def;
    for (let guard = 0; guard < 400; guard++) {
      if (d.unaVez && p.vuelta) return;
      const lista = d.arr ? d.arr[p.vuelta % d.arr.length] : (p.vuelta % 2 && d.ev2) ? d.ev2 : d.ev;
      if (p.idx >= lista.length) { p.idx = 0; p.vuelta++; continue; }
      const e = lista[p.idx];
      let t = p.t0 + p.vuelta * p.largo + e.t * p.spb;
      if (t > horiz) break;
      // con tensión callan los destellos sueltos: el pulso ocupa su sitio
      const suena = e.capa === 'tension' ? nivelCerca >= e.nivel : !(nivelCerca && (e.capa === 'brillo' || e.capa === 'celesta'));
      if (t >= ahora - 0.03 && suena && nivelColor >= (d.capas[e.capa] || 0) && (!e.prob || Math.random() < e.prob) && (!e.soloOrq || usaOrq())) {
        vivas = vivas.filter(x => x > ahora);
        const esencial = e.capa === 'melodia' || e.capa === 'bajo';
        // si hay mucha carga, o un efecto grande sonando, solo melodía y bajo (el resto vuelve solo)
        if (!esencial && (ahora < respiroHasta || cargaVoces() > MAX_VOCES)) { if (++p.idx >= lista.length) { p.idx = 0; p.vuelta++; } continue; }
        // modo ligero: sin destellos, el colchón con una sola voz y menos notas a la vez
        const sobra = ligero && (e.capa === 'brillo' || e.capa === 'celesta' || (e.capa === 'colchon' && colchonT === t));
        if (e.capa === 'colchon') colchonT = t;
        if (sobra) { if (++p.idx >= lista.length) { p.idx = 0; p.vuelta++; } continue; }
        if (vivas.length >= (ligero ? 10 : MAX_NOTAS) && e.capa !== 'melodia' && e.capa !== 'bajo') { if (++p.idx >= lista.length) { p.idx = 0; p.vuelta++; } continue; }
        vivas.push(t + e.d * p.spb + 1);
        if (!e.fijo) t += rnd(-0.007, 0.007);
        // rubato de frase: empieza sin prisa, avanza en el centro y respira al final (sin acumular retraso)
        const fr0 = 4 * d.pulsosCompas, ru = d.rubato === undefined ? 0.035 : d.rubato;
        if (ru && !antes) t += ru * fr0 * p.spb * Math.sin(2 * Math.PI * (e.t % fr0) / fr0) / (2 * Math.PI);
        if (d.vaiven) t += Math.sin((p.vuelta * d.compases * d.pulsosCompas + e.t) * 0.21) * d.vaiven * 6;
        // fraseo: cada frase de 4 compases crece hacia el centro y se relaja al final
        const fr = 4 * d.pulsosCompas, pos = (e.t % fr) / fr;
        const acento = e.t % d.pulsosCompas === 0 ? 1.07 : (e.t % 1 ? 0.93 : 1);   // parte fuerte del compás un poco más, contratiempos un poco menos
        const din = (e.fijo ? 1 : 0.86 + 0.24 * Math.sin(Math.PI * pos)) * (e.fijo || antes ? 1 : acento);
        INSTR[e.i](Math.max(t, ctx.currentTime + 0.03), e.m, e.d * p.spb, e.v * din * rnd(0.92, 1.06), p.g);
      }
      if (++p.idx >= lista.length) { p.idx = 0; p.vuelta++; }
    }
  }
  function ticAmbiente(ahora) {
    if (!pista || muted) return;
    const amb = pista.def.ambiente;
    if (amb === 'nubes' && nivelColor >= 3 && ahora > ambiente.proxCampana) {
      if (ambiente.proxCampana) { const bus = busSfx; busSfx = pista.g; try { E.campanillas(ahora + 0.05); } finally { busSfx = bus; } }
      ambiente.proxCampana = ahora + rnd(6, 12);
    }
    if (((amb === 'jardin' || amb === 'bosque') && nivelColor >= 3 || amb === 'final') && ahora > ambiente.proxPajaro) {
      if (ambiente.proxPajaro) pajaro(ahora + 0.05);
      ambiente.proxPajaro = ahora + rnd(5, 12);
    }
    if (amb === 'lago' && ahora > ambiente.proxGota) { // gotas sueltas siempre; grillos cuando vuelve el color
      if (ambiente.proxGota) { const bus = busSfx; busSfx = pista.g; try { E.gotaAgua(ahora + 0.05, { agudo: Math.random() < 0.4 }); } finally { busSfx = bus; } }
      ambiente.proxGota = ahora + rnd(1.5, 4.5);
    }
    if (amb === 'lago' && nivelColor >= 3 && ahora > ambiente.proxGrillo) {
      if (ambiente.proxGrillo) grillo(ahora + 0.05);
      ambiente.proxGrillo = ahora + rnd(3, 7);
    }
    if (amb === 'desvan' && ahora > ambiente.proxCruj) { // polvo y madera vieja del desván
      if (ambiente.proxCruj) { if (Math.random() < 0.5) crujido(ahora + 0.05, 0.015, 500); else ruido(ahora, 0.006, { tipo: 'highpass', f: 4000, vol: 0.02, out: pista.g }); }
      ambiente.proxCruj = ahora + rnd(0.4, 2.5);
    }
  }
  function grillo(t) {
    const f = rnd(4200, 4800), n = 3 + ((Math.random() * 3) | 0);
    for (let i = 0; i < n; i++) tono(t + i * 0.11, 0.05, { f: f, vol: 0.012, ataque: 0.004, out: pista ? pista.g : busMus });
  }
  function pajaro(t) {
    const n = 2 + ((Math.random() * 3) | 0), base = rnd(2600, 3800);
    for (let i = 0; i < n; i++) {
      const tt = t + i * rnd(0.09, 0.14);
      tono(tt, 0.07, { f: base * rnd(0.95, 1.1), f2: base * rnd(1.2, 1.5), vol: 0.018, glide: 0.05, out: pista ? pista.g : busMus });
    }
  }

  function tic() {
    if (!ctx || ctx.state !== 'running') return;
    const ahora = ctx.currentTime, horiz = ahora + 0.35;
    vigilarCortes(); programarMusica(ahora, horiz); ticContinuos(ahora, horiz); ticAmbiente(ahora);
    if (voces.length > 200) cargaVoces();
  }

  // Solo para pruebas con OfflineAudioContext
  S._programarHasta = function (hasta) { for (let t = 0; t < hasta; t += 0.1) { programarMusica(t, t + 0.2); ticContinuos(t, t + 0.2); } };
  S._contexto = () => ctx;
  S._muestra = (i, t, m, d, v) => muestra(i, t, m, d, v, busMus);
  S._sinte = { piano, arpa: (t, m, d, v, out) => arpa(t, m, v, out), flauta, caja, campana: (t, m, d, v, out) => campana(t, m, v, out, d), colchon };
  S._bus = () => busMus;
  S._tic = a => { programarMusica(a, a + 0.35); ticContinuos(a, a + 0.35); };

  global.Sonido = S;
})(typeof window !== 'undefined' ? window : globalThis);
