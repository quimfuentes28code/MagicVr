// Decoración viva en la mesa (realidad aumentada): plantas, setas, mariposas,
// luciérnagas o una fuente que crecen en los huecos libres de tu mesa, a escala
// real, y reaccionan a tu dedo.
//
// Cómo se funde con la mesa de verdad, sin configurar nada:
//   · Tamaño e inclinación: de las cartas que ve la cámara (63 × 88 mm), con
//     src/arpose.js. La focal de la cámara también se calcula sola.
//   · Sitio: sólo en zonas de la mesa que se ven, lejos de tus cartas y del círculo.
//   · Luz: brillo y color sacados de la imagen de la cámara; sombras sobre la mesa.
//   · Tu mano: la tapa (está más cerca de la cámara) y la punta del índice la toca.
// Cada partida sale un ambiente distinto (y de noche, si la habitación está oscura).

import { pref, onPrefs } from '../settings.js';
import { TablePose, project, worldToCam, pixelRay } from '../arpose.js';
import { fitScale, videoToScreen } from '../camera.js';
import { loadHands, detectHands, HAND_BONES, PALM } from '../hands.js';
import { tipSeen, markSeen } from './guide.js';
import { toast } from './dom.js';

const POSE_KEY = 'mtgvr-ar-pose';

/** Partes de la imagen de la cámara (en píxeles del vídeo) que se ven en el elemento. */
function frameOf(video) {
  const vw = video.videoWidth, vh = video.videoHeight, ew = video.clientWidth, eh = video.clientHeight;
  if (!vw || !ew) return null;
  const s = fitScale(video, ew, eh, vw, vh);
  return { visW: ew / s, visH: eh / s, vw, vh };
}

export function createDiorama(screen, video, { summonRect = () => null, zoom = () => 1 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'ar-decor';
  video.after(canvas);
  const g2 = canvas.getContext('2d');
  let level = () => (pref('reduceMotion') ? 0 : Number(pref('decor')) || 0);
  let pose = null; // TablePose
  let engine = null; // escena 3D (se carga al hacer falta)
  let loadingEngine = null;
  let raf = 0, alive = true, lastFrame = 0;
  let hands = [], handDet = null, lastHands = 0;
  const touch = { on: false, x: 0, y: 0, t: 0 };

  // ---- si mueves el móvil, la mesa ya no está donde la vimos: la decoración se
  // desvanece hasta volver a ver una carta (y no se queda flotando en otro sitio)
  const ORIENT_KEY = 'mtgvr-ar-orient';
  let orient = null; // { b, g } inclinación actual del móvil
  let anchorOrient = null; // la del momento en que se vio la última carta
  let drift = false;
  try { anchorOrient = JSON.parse(localStorage.getItem(ORIENT_KEY) || 'null'); } catch { /* */ }
  const onOrient = (e) => {
    if (e.beta == null) return;
    orient = { b: e.beta, g: e.gamma };
    if (anchorOrient && Math.max(Math.abs(orient.b - anchorOrient.b), Math.abs(orient.g - anchorOrient.g)) > 4) drift = true;
  };
  const onMotion = (e) => {
    const r = e.rotationRate; if (!r) return;
    if (Math.hypot(r.alpha || 0, r.beta || 0, r.gamma || 0) > 25) drift = true; // giro brusco (grados/s)
  };
  window.addEventListener('deviceorientation', onOrient);
  window.addEventListener('devicemotion', onMotion);
  let fade = 1;

  function frameNow() { const f = frameOf(video); if (f && pose) pose.setFrame(f.visW, f.visH, zoom()); return f; }

  function ensurePose() {
    if (pose) return pose;
    const f = frameOf(video) || { visW: 1280, visH: 720 };
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(POSE_KEY) || 'null'); } catch { /* */ }
    pose = TablePose.from(saved, { frameW: f.visW, frameH: f.visH, zoom: zoom() });
    return pose;
  }
  let saveT = 0;
  const savePose = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(POSE_KEY, JSON.stringify(pose.toJSON())); } catch { /* */ } }, 1500); };

  /** Carta vista por el lector (o.pts: esquinas 0..1 del vídeo en pantalla). */
  function observe(o) {
    if (!o || !o.pts || !(o.state === 'sure' || o.state === 'found') || !level()) return;
    const f = frameNow(); if (!f) return;
    ensurePose();
    const quad = o.pts.map((p) => [(p.x - 0.5) * f.visW, (p.y - 0.5) * f.visH]);
    // la mesa se acaba de ver: lo que se haya movido el móvil ya no importa
    drift = false;
    if (orient) { anchorOrient = orient; try { localStorage.setItem(ORIENT_KEY, JSON.stringify(orient)); } catch { /* */ } }
    if (pose.observe(quad)) { savePose(); start(); engine && engine.replaceSoon(); }
  }

  let handTried = false;
  async function start() {
    if (!alive || !level()) return;
    if (!engine) {
      if (!loadingEngine) loadingEngine = import('three').then((T) => {
        engine = makeEngine(T); engine.setLevel(level());
        // la primera vez, un aviso corto de qué es (sin interrumpir la partida)
        if (!tipSeen('decor')) { markSeen('decor'); setTimeout(() => toast('🌿 Decoración viva: crece sobre tu mesa y reacciona si la tocas con el dedo. Se cambia o se quita en Ajustes → Pantalla.', 'info', 7000), 1500); }
      }).catch((e) => { console.warn('Decoración no disponible:', e); });
      await loadingEngine;
      if (!engine) return;
    }
    // el detector de manos pesa ~20 MB: no se descarga con «ahorro de datos» ni con conexión lenta
    const conn = navigator.connection || {};
    const slow = conn.saveData || /(^|-)2g|3g/.test(conn.effectiveType || '');
    if (pref('decorHands') !== false && !handDet && !slow && !handTried) { handTried = true; loadHands().then((d) => { handDet = d; }).catch(() => {}); }
    if (!raf) raf = requestAnimationFrame(loop);
  }

  // ------------------------------------------------------------------ dedo
  function onPointer(e) {
    if (e.type === 'pointerup' || e.type === 'pointercancel') { touch.on = false; return; }
    if (e.type === 'pointermove' && !touch.on) return;
    touch.on = true; touch.x = e.clientX; touch.y = e.clientY; touch.t = performance.now();
  }
  for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) screen.addEventListener(ev, onPointer, { passive: true, capture: true });

  // ------------------------------------------------------------------ bucle
  function loop(now) {
    raf = 0;
    if (!alive) return;
    if (!level() || !pose || !pose.world || document.hidden || !video.videoWidth) { g2.clearRect(0, 0, canvas.width, canvas.height); canvas.hidden = true; raf = requestAnimationFrame(loop); return; }
    // unas 30 imágenes por segundo bastan (y gastan la mitad)
    if (now - lastFrame < 31) { raf = requestAnimationFrame(loop); return; }
    const dt = Math.min(0.05, (now - lastFrame) / 1000); lastFrame = now;
    canvas.hidden = false;
    // se desvanece si el móvil se ha movido desde la última carta vista
    fade += ((drift ? 0 : 1) - fade) * Math.min(1, dt * 6);
    canvas.style.opacity = fade.toFixed(2);
    if (fade < 0.02) { raf = requestAnimationFrame(loop); return; }
    const f = frameNow();
    const v = video.getBoundingClientRect(), sr = screen.getBoundingClientRect();
    // el lienzo ocupa exactamente lo que ocupa el vídeo
    const dpr = Math.min(pref('effects') === 'low' ? 1 : 1.5, devicePixelRatio || 1);
    const W = Math.round(v.width * dpr), H = Math.round(v.height * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    Object.assign(canvas.style, { left: `${v.left - sr.left}px`, top: `${v.top - sr.top}px`, width: `${v.width}px`, height: `${v.height}px` });
    // manos (unas 12 veces por segundo)
    if (handDet && now - lastHands > 80) {
      lastHands = now;
      hands = detectHands(handDet, video, now).map((hd) => ({ ...hd, pts: hd.pts.map((p) => videoToScreen(video, p.x * f.vw, p.y * f.vh)), tip: videoToScreen(video, hd.tip.x * f.vw, hd.tip.y * f.vh) }));
    }
    // el dedo: la punta del índice, o un toque en la pantalla
    let fingerPx = null;
    if (hands.length) fingerPx = [(hands[0].tip.x - 0.5) * f.visW, (hands[0].tip.y - 0.5) * f.visH];
    else if (touch.on && now - touch.t < 3000) fingerPx = [((touch.x - v.left) / v.width - 0.5) * f.visW, ((touch.y - v.top) / v.height - 0.5) * f.visH];
    const ray = fingerPx ? pixelRay(pose.world, pose.focal, fingerPx[0], fingerPx[1]) : null;
    const toScreen = (P) => { const uv = project(pose.focal, worldToCam(pose.world, P)); if (!uv) return null; const nx = uv[0] / f.visW + 0.5, ny = uv[1] / f.visH + 0.5; return [v.left - sr.left + nx * v.width, v.top - sr.top + ny * v.height]; };
    const sumR = summonRect();
    // ¿hay algo de la interfaz (opaco) en ese punto de la pantalla? Ahí no se pone nada.
    const covered = (x, y) => {
      for (const el of document.elementsFromPoint(sr.left + x, sr.top + y)) {
        if (el === video || el === canvas || el === screen || el.classList.contains('cam-shade')) return false;
        if (/^(IMG|BUTTON|INPUT|SELECT|TEXTAREA|CANVAS|VIDEO)$/.test(el.tagName)) return true;
        const cs = getComputedStyle(el);
        if (cs.backgroundImage !== 'none') return true;
        const m = /rgba?\(([^)]+)\)/.exec(cs.backgroundColor);
        if (m) { const a = m[1].split(',').map(Number); if ((a.length < 4 ? 1 : a[3]) > 0.35) return true; }
      }
      return false;
    };
    engine.frame({ video, dt, now, pose, frame: f, W, H, ray, toScreen, covered, screenRect: { w: sr.width, h: sr.height }, summon: sumR && { x: sumR.left - sr.left, y: sumR.top - sr.top, w: sumR.width, h: sumR.height } });
    // componer: la escena 3D y, encima, tu mano la tapa
    g2.clearRect(0, 0, W, H);
    g2.drawImage(engine.canvas, 0, 0, W, H);
    if (hands.length) {
      g2.save(); g2.globalCompositeOperation = 'destination-out'; g2.lineCap = 'round'; g2.lineJoin = 'round';
      for (const hd of hands) {
        const P = hd.pts.map((p) => [p.x * W, p.y * H]);
        const palmW = Math.hypot(P[5][0] - P[17][0], P[5][1] - P[17][1]);
        g2.lineWidth = Math.max(8, palmW * 0.42);
        g2.beginPath(); for (const [a, b] of HAND_BONES) { g2.moveTo(...P[a]); g2.lineTo(...P[b]); } g2.stroke();
        g2.beginPath(); PALM.forEach((i, k) => (k ? g2.lineTo(...P[i]) : g2.moveTo(...P[i]))); g2.closePath(); g2.fill();
        // el antebrazo: desde la muñeca, alejándose de los dedos
        const dx = P[0][0] - P[9][0], dy = P[0][1] - P[9][1];
        g2.lineWidth = palmW * 1.1; g2.beginPath(); g2.moveTo(...P[0]); g2.lineTo(P[0][0] + dx * 4, P[0][1] + dy * 4); g2.stroke();
      }
      g2.restore();
    }
    raf = requestAnimationFrame(loop);
  }

  const offPrefs = onPrefs(() => {
    if (!level()) { canvas.hidden = true; if (engine) engine.setLevel(0); return; }
    if (engine) engine.setLevel(level());
    if (pose && pose.world) start();
  });
  // si el móvil ya estaba colocado en otra partida, se usa lo guardado hasta ver una carta
  // (si el móvil está inclinado distinto que entonces, «drift» la deja oculta hasta ver una carta)
  if (level()) { ensurePose(); if (pose.world) setTimeout(start, 1500); }

  return {
    observe,
    destroy() {
      alive = false; cancelAnimationFrame(raf); offPrefs(); canvas.remove();
      window.removeEventListener('deviceorientation', onOrient); window.removeEventListener('devicemotion', onMotion);
      for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) screen.removeEventListener(ev, onPointer, { capture: true });
      engine && engine.dispose();
    },
  };
}

// ====================================================================== motor 3D
function makeEngine(T) {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true });
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.outputColorSpace = T.SRGBColorSpace; renderer.toneMapping = T.ACESFilmicToneMapping;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(50, 1, 20, 6000);
  const hemi = new T.HemisphereLight(0xffffff, 0x3a2a1c, 2); scene.add(hemi);
  const sun = new T.DirectionalLight(0xfff0dc, 3); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -700, right: 700, top: 700, bottom: -700, near: 10, far: 3000 }); sun.shadow.radius = 5; sun.shadow.bias = -0.0005;
  scene.add(sun, sun.target);
  // la sombra cae sobre tu mesa real (un plano invisible que sólo pinta sombra)
  const catcher = new T.Mesh(new T.PlaneGeometry(4000, 4000), new T.ShadowMaterial({ opacity: 0.32 }));
  catcher.rotation.x = -Math.PI / 2; catcher.receiveShadow = true; scene.add(catcher);
  const deco = new T.Group(); scene.add(deco);
  const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
  const tmp = new T.Vector3();
  const finger = { p: new T.Vector3(0, -9999, 0), v: new T.Vector3(), on: false, r: 8.5 };
  const toFinger = (p) => (finger.on ? p.distanceTo(finger.p) : 1e9);
  const parts = makeParts(T, { rnd, finger, toFinger, tmp });

  let level = 1, biome = null, things = [], bugs = [], perches = [];
  let light = { L: 0.5, color: new T.Color(1, 1, 1) }, lastLight = 0;
  let placeAt = 0, dirty = true;
  const sample = document.createElement('canvas'); sample.width = 32; sample.height = 18;
  const sctx = sample.getContext('2d', { willReadFrequently: true });

  function build() {
    deco.clear(); things = []; bugs = []; perches = [];
    if (!level) return;
    // el ambiente sale al azar en cada partida; de noche si la habitación está oscura
    const dark = light.L < 0.22;
    biome = dark ? (Math.random() < 0.7 ? 'noche' : 'bosque') : ['bosque', 'manantial', 'bosque', 'noche'][(Math.random() * 4) | 0];
    const add = (o) => { o.rotation.y = rnd(6.28); o.visible = false; o.userData.grow = 0; deco.add(o); things.push(o); return o; };
    if (biome === 'bosque') {
      add(parts.plant(0.28, rnd(0.9, 1.15), true)); add(parts.mushroom(false, rnd(0.9, 1.2)));
      if (level > 1) add(parts.plant(0.33, rnd(0.7, 0.9), false));
      if (level > 2) { add(parts.mushroom(false, 0.8)); add(parts.plant(0.25, 1, true)); }
    } else if (biome === 'manantial') {
      add(parts.fountain(rnd(0.85, 1.05)));
      if (level > 1) add(parts.plant(0.3, 0.85, true));
      if (level > 2) add(parts.mushroom(false, 0.8));
    } else {
      add(parts.mushroom(true, rnd(1, 1.2)));
      if (level > 1) add(parts.mushroom(true, 0.85));
      if (level > 2) add(parts.plant(0.45, 0.9, false));
    }
    dirty = true;
  }
  function addBugs() {
    for (const b of bugs) deco.remove(b);
    bugs = [];
    perches = things.filter((t) => t.visible).map((t) => t.userData.goal);
    if (!perches.length) return;
    if (biome === 'noche') { const ff = parts.fireflies(perches[0], level * 10); deco.add(ff); bugs.push(ff); }
    else for (let i = 0; i < level; i++) { const b = parts.butterfly(rnd()); const p0 = perches[i % perches.length]; b.position.set(p0.x + rnd(-40, 40), 50, p0.z + rnd(-40, 40)); b.userData.pickTarget(perches); deco.add(b); bugs.push(b); }
  }

  /** Busca huecos: en la mesa que se ve, lejos del círculo, de las cartas y de los bordes. */
  function place(ctx) {
    const { pose, toScreen, screenRect, summon, covered } = ctx;
    const mx = screenRect.w * 0.06, my = screenRect.h * 0.08;
    const cand = [];
    for (let x = -700; x <= 700; x += 22) for (let z = -600; z <= 600; z += 22) {
      const s = toScreen([x, 0, z]); if (!s) continue;
      if (s[0] < mx || s[0] > screenRect.w - mx || s[1] < my || s[1] > screenRect.h - my) continue;
      let freeCard = Infinity;
      for (const c of pose.cards) freeCard = Math.min(freeCard, Math.hypot(c.p[0] - x, c.p[2] - z) - 55);
      // la mesa de verdad está alrededor de las cartas: ni pegado a ellas ni muy lejos
      // (más allá puede acabarse la mesa); y mejor en la mitad de abajo de la imagen,
      // que seguro es mesa, que arriba, donde puede verse la pared
      const near = pose.cards.length ? Math.min(...pose.cards.map((c) => Math.hypot(c.p[0] - x, c.p[2] - z))) : Math.hypot(x, z);
      if (near > 420) continue;
      const score = -Math.abs(near - 170) / 170 + (s[1] / screenRect.h) * 0.8;
      cand.push({ x, z, s, freeCard, score });
    }
    cand.sort((a, b) => b.score - a.score);
    const taken = [];
    for (const th of things) {
      const r = th.userData.radius || 20, hgt = th.userData.height || 40;
      const ok = cand.find((c) => {
        if (c.freeCard < r + 10) return false;
        if (!taken.every((t) => Math.hypot(t.x - c.x, t.z - c.z) > t.r + r + 15)) return false;
        // toda su silueta tiene que verse y no tapar el círculo de invocación
        const pts = [[c.x - r, 0, c.z], [c.x + r, 0, c.z], [c.x, hgt, c.z], [c.x, 0, c.z - r], [c.x, 0, c.z + r]].map(toScreen);
        if (pts.some((p) => !p || p[0] < mx * 0.5 || p[0] > screenRect.w - mx * 0.5 || p[1] < my * 0.5 || p[1] > screenRect.h - my * 0.5)) return false;
        if (summon && pts.some((p) => p[0] > summon.x - 60 && p[0] < summon.x + summon.w + 60 && p[1] > summon.y - 60 && p[1] < summon.y + summon.h + 60)) return false;
        // ni debajo de botones, contadores o montones de cartas de la interfaz
        if (covered && pts.some((p) => covered(p[0], p[1]))) return false;
        return true;
      });
      if (!ok) { th.userData.want = false; continue; }
      taken.push({ x: ok.x, z: ok.z, r });
      const goal = new T.Vector3(ok.x, 0, ok.z);
      if (!th.visible || !th.userData.goal) { th.userData.goal = goal; th.position.copy(goal); th.visible = true; th.userData.grow = 0; }
      else if (th.userData.goal.distanceTo(goal) > 120) { th.userData.next = goal; } // lejos: desaparece y crece en el nuevo sitio
      else th.userData.goal = goal;
      th.userData.want = true;
    }
    addBugs();
  }

  function estimateLight(video) {
    try {
      sctx.drawImage(video, 0, 0, 32, 18);
      const d = sctx.getImageData(0, 0, 32, 18).data;
      let r = 0, g = 0, b = 0;
      for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
      const n = d.length / 4; r /= n * 255; g /= n * 255; b /= n * 255;
      const L = 0.299 * r + 0.587 * g + 0.114 * b;
      light.L = light.L * 0.7 + L * 0.3;
      const m = Math.max(r, g, b, 0.01);
      light.color.setRGB(0.6 + 0.4 * r / m, 0.6 + 0.4 * g / m, 0.6 + 0.4 * b / m);
    } catch { /* vídeo aún sin datos */ }
    // la luz de la escena imita la de la habitación
    const k = Math.min(1.6, Math.max(0.25, light.L * 2.2));
    hemi.color.copy(light.color); hemi.intensity = 1.4 * k;
    sun.color.copy(light.color); sun.intensity = 2.6 * k;
    renderer.toneMappingExposure = 0.9 + light.L * 0.4;
  }

  function setCamera(pose, frame, W, H) {
    const w = pose.world, f = pose.focal;
    const [X, Y, Z] = w.M, O = w.O;
    // vista: mundo → cámara (OpenCV) y de ahí a la de three (y arriba, z hacia atrás)
    const view = new T.Matrix4().set(
      X[0], Y[0], Z[0], O[0],
      -X[1], -Y[1], -Z[1], -O[1],
      -X[2], -Y[2], -Z[2], -O[2],
      0, 0, 0, 1);
    const world = view.clone().invert();
    world.decompose(camera.position, camera.quaternion, camera.scale);
    camera.updateMatrixWorld(true);
    const n = camera.near, fa = camera.far;
    camera.projectionMatrix.set(
      2 * f / frame.visW, 0, 0, 0,
      0, 2 * f / frame.visH, 0, 0,
      0, 0, -(fa + n) / (fa - n), -2 * fa * n / (fa - n),
      0, 0, -1, 0);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    if (renderer.domElement.width !== W || renderer.domElement.height !== H) renderer.setSize(W, H, false);
    // el sol, arriba y algo detrás de la cámara (como una lámpara de techo)
    const camPos = camera.position;
    sun.position.set(camPos.x * 0.4 - 250, Math.max(500, camPos.y * 1.4), camPos.z * 0.4 + 150);
    sun.target.position.set(0, 0, 0);
  }

  return {
    canvas: renderer.domElement,
    setLevel(l) { if (l === level && biome) return; level = l; build(); },
    replaceSoon() { dirty = true; },
    frame(ctx) {
      const { video, dt, now, pose, frame, W, H, ray } = ctx;
      if (!biome) build();
      if (now - lastLight > 1500) { lastLight = now; estimateLight(video); }
      setCamera(pose, frame, W, H);
      // se recoloca al cambiar la mesa y, cada pocos segundos, por si la interfaz ha cambiado
      if ((dirty && now - placeAt > 1200) || now - placeAt > 5000) { dirty = false; placeAt = now; place(ctx); }
      // el dedo: donde el rayo pasa por un objeto (lo «tocas»); si no, rozando la mesa
      finger.on = !!ray;
      if (ray) {
        const o = new T.Vector3(...ray.o), d = new T.Vector3(...ray.dir);
        let best = null;
        for (const th of things) {
          if (!th.visible) continue;
          const c = th.position, r = (th.userData.radius || 20) + 8, hgt = th.userData.height || 40;
          // punto del rayo a la altura media del objeto
          for (const yy of [hgt * 0.8, hgt * 0.4, 6]) {
            const s = (yy - o.y) / d.y; if (s <= 0) continue;
            const p = o.clone().addScaledVector(d, s);
            if (Math.hypot(p.x - c.x, p.z - c.z) < r) { best = p; break; }
          }
          if (best) break;
        }
        if (!best) { const s = (finger.r - o.y) / d.y; best = s > 0 ? o.clone().addScaledVector(d, s) : null; }
        if (best) { finger.v.copy(best).sub(finger.p).divideScalar(Math.max(dt, 0.016)).clampLength(0, 800); finger.p.copy(best); }
        else finger.on = false;
      } else finger.v.multiplyScalar(0.8);
      for (const th of things) {
        if (!th.visible) continue;
        const u = th.userData;
        if (u.next || !u.want) { // se va: encoge y reaparece en su nuevo sitio
          u.grow = Math.max(0, u.grow - dt * 2);
          if (u.grow === 0) { if (u.next) { u.goal = u.next; th.position.copy(u.next); u.next = null; } else th.visible = false; }
        } else if (u.grow < 1) u.grow = Math.min(1, u.grow + dt * 1.2);
        if (u.goal && !u.next) th.position.lerp(u.goal, Math.min(1, dt * 3));
        const k = 1 - (1 - u.grow) ** 3; th.scale.setScalar(Math.max(0.001, k));
        th.updateMatrixWorld();
        u.update && u.update(dt, now / 1000, biome === 'manantial' ? 1 : 0.6);
      }
      for (const b of bugs) b.userData.update(dt, now / 1000, 0.6, perches);
      renderer.render(scene, camera);
    },
    dispose() { renderer.dispose(); },
  };
}

// ====================================================================== seres
function makeParts(T, { rnd, finger, toFinger, tmp }) {
  const tex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; };
  const glowTex = tex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); });
  const leafMat = (h) => new T.MeshStandardMaterial({ color: new T.Color().setHSL(h, 0.5, 0.3), roughness: 0.65, side: T.DoubleSide });
  const leafGeo = (() => { const s = new T.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(4, 6, 0, 16); s.quadraticCurveTo(-4, 6, 0, 0); const g = new T.ShapeGeometry(s, 6); g.rotateX(-Math.PI / 2); return g; })();

  function plant(hue = 0.3, size = 1, flowers = false) {
    const g = new T.Group(); const stems = [];
    const pot = new T.Mesh(new T.CylinderGeometry(14 * size, 10 * size, 18 * size, 20), new T.MeshStandardMaterial({ color: 0xa65a35, roughness: 0.8 }));
    pot.position.y = 9 * size; pot.castShadow = true; g.add(pot);
    const soil = new T.Mesh(new T.CircleGeometry(13 * size, 20), new T.MeshStandardMaterial({ color: 0x2b1b10, roughness: 1 })); soil.rotation.x = -Math.PI / 2; soil.position.y = 17.5 * size; g.add(soil);
    for (let i = 0; i < 7; i++) {
      const root = new T.Group(); root.position.set(rnd(-4, 4) * size, 17 * size, rnd(-4, 4) * size);
      const dir = new T.Vector2(Math.cos(i / 7 * 6.28 + rnd(0.3)), Math.sin(i / 7 * 6.28 + rnd(0.3))).multiplyScalar(rnd(0.25, 0.55));
      const segs = []; let parent = root; const L = rnd(7, 10) * size;
      for (let k = 0; k < 6; k++) {
        const s = new T.Group(); s.position.y = k ? L : 0; parent.add(s);
        const stem = new T.Mesh(new T.CylinderGeometry(0.6 * size, 0.8 * size, L, 5), leafMat(hue - 0.03)); stem.position.y = L / 2; stem.castShadow = true; s.add(stem);
        if (k > 0) for (const side of [-1, 1]) { const lf = new T.Mesh(leafGeo, leafMat(hue + rnd(-0.03, 0.03))); lf.scale.setScalar(size * (1.1 - k * 0.08)); lf.position.y = L * 0.7; lf.rotation.set(-0.5, side * 1.3 + rnd(-0.3, 0.3), 0); lf.castShadow = true; s.add(lf); }
        if (k === 5 && flowers && i % 2 === 0) { const f = new T.Mesh(new T.SphereGeometry(2.6 * size, 10, 8), new T.MeshStandardMaterial({ color: 0xe98ac0, emissive: 0x401030, roughness: 0.5 })); f.position.y = L + 1; s.add(f); s.userData.flower = f; }
        segs.push(s); parent = s;
      }
      stems.push({ segs, rest: dir, bend: dir.clone(), vel: new T.Vector2(), tip: new T.Vector3() });
      g.add(root);
    }
    g.userData.update = (dt, t, wind) => {
      for (const st of stems) {
        const tip = st.segs[5].getWorldPosition(st.tip);
        const d = toFinger(tip);
        const force = new T.Vector2((st.rest.x - st.bend.x) * 40, (st.rest.y - st.bend.y) * 40);
        force.x += Math.sin(t * 1.4 + st.rest.x * 9) * wind * 2;
        if (d < finger.r + 16 * size) force.add(new T.Vector2(tip.x - finger.p.x, tip.z - finger.p.z).normalize().multiplyScalar((finger.r + 16 * size - d) * 12).rotateAround(new T.Vector2(), g.rotation.y));
        st.vel.addScaledVector(force, dt).multiplyScalar(0.9); st.bend.addScaledVector(st.vel, dt * 3); st.bend.clampLength(0, 1.4);
        st.segs.forEach((s, k) => { s.rotation.x = st.bend.y * (0.18 + k * 0.03); s.rotation.z = -st.bend.x * (0.18 + k * 0.03); });
        const fl = st.segs[5].userData.flower; if (fl) fl.material.emissive.setHex(d < finger.r + 30 ? 0xff6ab8 : 0x401030);
      }
    };
    g.userData.radius = 26 * size; g.userData.height = 75 * size; return g;
  }

  function sporeCloud(color) {
    const N = 60, pos = new Float32Array(N * 3), vel = [], life = new Float32Array(N);
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    const pts = new T.Points(geo, new T.PointsMaterial({ color, size: 3, map: glowTex, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
    pts.frustumCulled = false;
    for (let i = 0; i < N; i++) { vel.push(new T.Vector3()); pos[i * 3 + 1] = -999; }
    let k = 0;
    return { pts, puff(at, h) { for (let i = 0; i < 14; i++) { const j = k++ % N; pos[j * 3] = at.x; pos[j * 3 + 1] = h; pos[j * 3 + 2] = at.z; vel[j].set(rnd(-12, 12), rnd(8, 22), rnd(-12, 12)); life[j] = rnd(1.5, 3); } },
      update(dt) { for (let i = 0; i < N; i++) { if (life[i] <= 0) { pos[i * 3 + 1] = -999; continue; } life[i] -= dt; vel[i].y -= 3 * dt; vel[i].multiplyScalar(0.985); pos[i * 3] += vel[i].x * dt; pos[i * 3 + 1] += vel[i].y * dt; pos[i * 3 + 2] += vel[i].z * dt; } geo.attributes.position.needsUpdate = true; } };
  }

  function mushroom(glow = false, size = 1) {
    const g = new T.Group();
    const stemM = new T.MeshStandardMaterial({ color: 0xe8dcc4, roughness: 0.7 });
    const capM = glow ? new T.MeshStandardMaterial({ color: 0x4fd6c8, emissive: 0x1a8f86, emissiveIntensity: 0.9, roughness: 0.4 }) : new T.MeshStandardMaterial({ color: 0xb8321f, roughness: 0.55 });
    const ps = [];
    for (let i = 0; i < 3; i++) {
      const s = (i ? rnd(0.55, 0.8) : 1) * size, m = new T.Group();
      const stem = new T.Mesh(new T.CylinderGeometry(2.4 * s, 3 * s, 14 * s, 10), stemM); stem.position.y = 7 * s; stem.castShadow = true; m.add(stem);
      const cap = new T.Mesh(new T.SphereGeometry(8 * s, 18, 10, 0, 6.29, 0, 1.5), capM); cap.position.y = 13 * s; cap.scale.y = 0.7; cap.castShadow = true; m.add(cap);
      if (!glow) for (let d = 0; d < 6; d++) { const dot = new T.Mesh(new T.SphereGeometry(1 * s, 6, 4), new T.MeshStandardMaterial({ color: 0xfff6e8 })); const a = rnd(6.28), r = rnd(2, 6) * s; dot.position.set(Math.cos(a) * r, 13 * s + Math.sqrt(Math.max(0, 64 * s * s - r * r)) * 0.66, Math.sin(a) * r); m.add(dot); }
      m.position.set(i ? rnd(-10, 10) * size : 0, 0, i ? rnd(-10, 10) * size : 0); g.add(m);
      ps.push({ m, sq: 1, v: 0, cap, h: 14 * s });
    }
    if (glow) { const l = new T.PointLight(0x4fd6c8, 3, 120 * size, 0); l.position.y = 16 * size; g.add(l); g.userData.light = l; }
    const spores = sporeCloud(glow ? 0x9ffff2 : 0xfff0c8); g.add(spores.pts);
    g.userData.update = (dt) => {
      for (const p of ps) {
        const d = toFinger(p.cap.getWorldPosition(tmp));
        const target = d < finger.r + 9 * size ? 0.55 : 1;
        if (target < 1 && p.sq > 0.9) spores.puff(p.m.position, p.h);
        p.v += (target - p.sq) * 300 * dt; p.v *= 0.82; p.sq += p.v * dt;
        p.m.scale.set(1 + (1 - p.sq) * 0.5, p.sq, 1 + (1 - p.sq) * 0.5);
      }
      spores.update(dt);
      if (g.userData.light) g.userData.light.intensity = 2.5 + Math.sin(performance.now() / 600);
    };
    g.userData.radius = 20 * size; g.userData.height = 18 * size; return g;
  }

  function butterfly(hue) {
    const g = new T.Group();
    const wingTex = tex(64, 64, (c) => { const gr = c.createRadialGradient(10, 32, 2, 20, 32, 40); gr.addColorStop(0, `hsl(${hue * 360} 90% 70%)`); gr.addColorStop(0.7, `hsl(${hue * 360} 80% 45%)`); gr.addColorStop(1, '#1a0f05'); c.fillStyle = gr; c.beginPath(); c.ellipse(26, 22, 26, 20, -0.3, 0, 7); c.ellipse(22, 46, 18, 14, 0.3, 0, 7); c.fill(); });
    const wm = new T.MeshStandardMaterial({ map: wingTex, transparent: true, alphaTest: 0.2, side: T.DoubleSide, roughness: 0.6 });
    const wg = new T.PlaneGeometry(12, 12); wg.translate(6, 0, 0); wg.rotateX(-Math.PI / 2);
    const L = new T.Mesh(wg, wm), R = new T.Mesh(wg, wm); R.scale.x = -1; L.castShadow = R.castShadow = true;
    const body = new T.Mesh(new T.CylinderGeometry(0.8, 0.6, 8, 6), new T.MeshStandardMaterial({ color: 0x1a1008 })); body.rotation.x = Math.PI / 2;
    g.add(L, R, body); g.scale.setScalar(1.1);
    const st = { vel: new T.Vector3(), target: new T.Vector3(), rest: 0, ph: rnd(6) };
    g.userData.pickTarget = (pts) => { const p = pts[(Math.random() * pts.length) | 0] || new T.Vector3(); st.target.set(p.x + rnd(-10, 10), p.y + rnd(30, 60), p.z + rnd(-10, 10)); };
    g.userData.update = (dt, t, wind, perches) => {
      const d = toFinger(g.position);
      if (d < finger.r + 45) { st.rest = 0; st.vel.addScaledVector(g.position.clone().sub(finger.p).setY(0).normalize(), 900 * dt); st.vel.y += 300 * dt; if (Math.random() < 0.03) g.userData.pickTarget(perches); }
      if (st.rest > 0) { st.rest -= dt; L.rotation.z = 0.9 + Math.sin(t * 2 + st.ph) * 0.2; R.rotation.z = -L.rotation.z; if (st.rest <= 0) g.userData.pickTarget(perches); return; }
      const to = st.target.clone().sub(g.position);
      if (to.length() < 6) { if (Math.random() < 0.5) { st.rest = rnd(2, 5); st.vel.set(0, 0, 0); g.position.y = Math.max(1, st.target.y - 30); } g.userData.pickTarget(perches); }
      st.vel.addScaledVector(to.normalize(), 160 * dt); st.vel.y += Math.sin(t * 7 + st.ph) * 60 * dt; st.vel.multiplyScalar(0.96);
      // no se aleja de la decoración (se quedaría fuera de la imagen)
      if (perches.length) { const home = perches[0]; const far = Math.hypot(g.position.x - home.x, g.position.z - home.z); if (far > 220) st.vel.add(new T.Vector3(home.x - g.position.x, 0, home.z - g.position.z).multiplyScalar(dt)); }
      g.position.addScaledVector(st.vel, dt); g.position.y = Math.max(4, Math.min(160, g.position.y));
      g.rotation.y = Math.atan2(st.vel.x, st.vel.z);
      const flap = Math.sin(t * 28 + st.ph) * 0.9; L.rotation.z = flap; R.rotation.z = -flap;
    };
    return g;
  }

  function fireflies(center, n = 20) {
    const pos = new Float32Array(n * 3), base = [], ph = [], off = [];
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    const pts = new T.Points(geo, new T.PointsMaterial({ color: 0xd8ff6a, size: 9, map: glowTex, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
    pts.frustumCulled = false;
    for (let i = 0; i < n; i++) { base.push(new T.Vector3(center.x + rnd(-70, 70), rnd(12, 60), center.z + rnd(-55, 55))); off.push(new T.Vector3()); ph.push(rnd(6.28)); }
    const p = new T.Vector3();
    pts.userData.update = (dt, t) => {
      for (let i = 0; i < n; i++) {
        const b = base[i], o = off[i];
        p.set(b.x + Math.sin(t * 0.5 + ph[i]) * 14 + o.x, b.y + Math.sin(t * 0.8 + ph[i] * 2) * 6 + o.y, b.z + Math.cos(t * 0.4 + ph[i]) * 14 + o.z);
        const d = toFinger(p);
        if (d < finger.r + 30) o.add(p.clone().sub(finger.p).normalize().multiplyScalar((finger.r + 30 - d) * 0.5));
        o.multiplyScalar(0.985);
        pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      }
      pts.material.opacity = 0.75 + 0.25 * Math.sin(t * 3);
      geo.attributes.position.needsUpdate = true;
    };
    return pts;
  }

  function fountain(size = 1) {
    const g = new T.Group(); const s = size;
    const stone = new T.MeshStandardMaterial({ color: 0x9a907e, roughness: 0.85 });
    const bowl = new T.Mesh(new T.LatheGeometry([[0, 0], [44, 0], [48, 4], [46, 16], [50, 20], [47, 22], [40, 8], [0, 8]].map(([x, y]) => new T.Vector2(x * s, y * s)), 48), stone); bowl.castShadow = bowl.receiveShadow = true; g.add(bowl);
    const col = new T.Mesh(new T.CylinderGeometry(5 * s, 7 * s, 40 * s, 20), stone); col.position.y = 20 * s; col.castShadow = true; g.add(col);
    const top = new T.Mesh(new T.LatheGeometry([[0, 0], [14, 0], [16, 3], [13, 5], [0, 4]].map(([x, y]) => new T.Vector2(x * s, y * s)), 32), stone); top.position.y = 40 * s; top.castShadow = true; g.add(top);
    const water = new T.Mesh(new T.CircleGeometry(43 * s, 48), new T.MeshStandardMaterial({ color: 0x3f7f96, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.82 }));
    water.rotation.x = -Math.PI / 2; water.position.y = 17 * s; g.add(water);
    const rings = [];
    for (let i = 0; i < 10; i++) { const r = new T.Mesh(new T.RingGeometry(0.92, 1, 32), new T.MeshBasicMaterial({ color: 0xdff4ff, transparent: true, opacity: 0, depthWrite: false })); r.rotation.x = -Math.PI / 2; r.position.y = 17.2 * s; g.add(r); rings.push({ r, a: 0 }); }
    let ri = 0;
    const N = 420, pos = new Float32Array(N * 3), vel = [];
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    const drops = new T.Points(geo, new T.PointsMaterial({ color: 0xbfe6ff, size: 3.4 * s, map: glowTex, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
    drops.frustumCulled = false; g.add(drops);
    for (let i = 0; i < N; i++) { vel.push(new T.Vector3()); pos[i * 3] = rnd(-30, 30) * s; pos[i * 3 + 1] = 17 * s; pos[i * 3 + 2] = rnd(-30, 30) * s; }
    const local = new T.Vector3(), fl = new T.Vector3(), nrm = new T.Vector3(), inv = new T.Matrix4();
    g.userData.update = (dt, t, flow) => {
      inv.copy(g.matrixWorld).invert();
      const fIn = finger.on ? fl.copy(finger.p).applyMatrix4(inv) : null;
      for (let k = 0; k < Math.round(5 * flow); k++) { const i = (Math.random() * N) | 0; if (vel[i].lengthSq() < 1) { pos[i * 3] = 0; pos[i * 3 + 1] = 44 * s; pos[i * 3 + 2] = 0; const a = rnd(6.28), out = rnd(14, 22) * s; vel[i].set(Math.cos(a) * out, rnd(95, 110) * Math.sqrt(s), Math.sin(a) * out); } }
      for (let i = 0; i < N; i++) {
        const v = vel[i]; if (v.lengthSq() < 1) continue;
        local.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
        v.y -= 600 * dt; local.addScaledVector(v, dt);
        if (fIn) { const d = local.distanceTo(fIn); if (d < finger.r + 1.5) { nrm.copy(local).sub(fIn).normalize(); local.copy(fIn).addScaledVector(nrm, finger.r + 1.5); const vn = v.dot(nrm); if (vn < 0) v.addScaledVector(nrm, -vn * 1.5); v.addScaledVector(finger.v, 0.4); } }
        if (local.y < 17 * s && Math.hypot(local.x, local.z) < 43 * s) { if (v.y < -60 && Math.random() < 0.12) { const R = rings[ri++ % rings.length]; R.r.position.x = local.x; R.r.position.z = local.z; R.a = 1; R.r.scale.setScalar(1); } local.y = 17 * s; v.set(0, 0, 0); }
        else if (local.y < 0) { local.set(rnd(-30, 30) * s, 17 * s, rnd(-30, 30) * s); v.set(0, 0, 0); }
        pos[i * 3] = local.x; pos[i * 3 + 1] = local.y; pos[i * 3 + 2] = local.z;
      }
      geo.attributes.position.needsUpdate = true;
      for (const R of rings) if (R.a > 0) { R.a -= dt * 0.9; R.r.scale.addScalar(dt * 22 * s); R.r.material.opacity = R.a * 0.7; }
    };
    g.userData.radius = 52 * s; g.userData.height = 70 * s; return g;
  }

  return { plant, mushroom, butterfly, fireflies, fountain };
}
