// "Ojo arcano": reconocimiento continuo de cartas con la cámara.
// Lee sin parar el nombre de la carta que hay dentro del círculo de invocación
// y avisa cuando reconoce una carta con seguridad. Sin botones.

import { grabFrame, titleBar, stretchContrast, deskew, regionToVideo, videoToScreen } from './camera.js';
import { loadCardHash, cardHashReady, processFrame } from './recognize.js';
import { applyH, invertH, rectToQuad } from './homography.js';

// ------------------------------------------------ Web Worker del reconocimiento
let recWorker = null;
let workerReady = false;
let workerFailed = false;
let reqId = 0;
const pending = new Map();
function startWorker() {
  if (recWorker || workerFailed) return;
  try {
    recWorker = new Worker(new URL('./recognize.worker.js', import.meta.url), { type: 'module' });
    recWorker.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'ready') { workerReady = true; if (window.__visionDebug) window.__visionDebug({ workerReady: m.n }); }
      else if (m.type === 'error') { workerFailed = true; recWorker.terminate(); recWorker = null; loadCardHash().catch(() => {}); }
      else if (m.type === 'result') { const p = pending.get(m.id); if (p) { pending.delete(m.id); p(m); } }
    };
    recWorker.onerror = () => { workerFailed = true; workerReady = false; recWorker = null; loadCardHash().catch(() => {}); };
    recWorker.postMessage({ type: 'init', url: new URL('./cardhash.bin', document.baseURI).href });
  } catch {
    workerFailed = true;
    loadCardHash().catch(() => {});
  }
}
/** Analiza un recorte (ImageData) en el recWorker, o aquí si no hay recWorker. */
function analyze(img, opts) {
  if (workerReady && recWorker) {
    return new Promise((resolve) => {
      const id = ++reqId;
      pending.set(id, (m) => resolve(m.error ? null : m.out));
      recWorker.postMessage({ type: 'frame', id, buf: img.data.buffer, w: img.width, h: img.height, opts }, [img.data.buffer]);
    });
  }
  return loadCardHash().then((db) => processFrame(img.data, img.width, img.height, opts, db));
}
const imageReady = () => workerReady || cardHashReady();
import { LOCAL_CARDS, localCard } from './engine/cards.js';
import { findCard, knownCards } from './scryfall.js';
import { cardDbReady, candidates, recordToCard, cardByOracle, imageUrl } from './carddb.js';

let workerPromise = null;

function ocrWorker(onProgress) {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker } = await import('tesseract.js');
      const base = new URL('./ocr/', document.baseURI).href;
      const worker = await createWorker('eng', 1, {
        workerPath: base + 'worker.min.js',
        corePath: base,
        langPath: base,
        gzip: true,
        workerBlobURL: false,
        logger: (m) => onProgress && m.progress != null && onProgress(m.status, m.progress),
      });
      return worker;
    })();
    workerPromise.catch(() => { workerPromise = null; });
  }
  return workerPromise;
}

/** Precarga el OCR en segundo plano (para que la primera lectura sea rápida). */
export function preloadVision() {
  startWorker();
  ocrWorker().catch(() => {});
}

// Umbrales del reconocimiento por imagen (calibrados con el banco de pruebas).
// d: bits distintos de 660 (las dos huellas sumadas). Calibrado con el banco de pruebas:
// el 98 % de los aciertos por debajo de ~170 y los fallos por encima de ~209.
export const IMG = { present: 200, sure: 170, bigMargin: 80, instant: 110, instantMargin: 40, enclosed: 0.8, freeInstant: 140, freeInstantMargin: 60 };

/** Carta (con la imagen de SU edición) a partir del resultado del reconocimiento. */
function cardFromResult(res) {
  const base = cardByOracle(res.oracle);
  if (!base) return null;
  const url = imageUrl(res.image).replace('/front/', res.back ? '/back/' : '/front/');
  return { ...base, image: url, edition: res.image, editionSpanish: res.spanish };
}

export const norm = (s) =>
  (s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export function similarity(a, b) {
  if (!a || !b) return 0;
  const m = a.length;
  const n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return 1 - prev[n] / Math.max(m, n);
}

/** Mejor coincidencia de un nombre dentro de una línea (tolera basura alrededor). */
function bestIn(line, name) {
  let best = Math.max(similarity(line, name), similarity(line.replace(/ /g, ''), name.replace(/ /g, '')));
  if (line.length > name.length) {
    for (let i = 0; i + name.length <= line.length; i++) {
      if (i > 0 && line[i - 1] !== ' ') continue;
      for (const d of [-1, 0, 1]) {
        const w = line.slice(i, i + name.length + d);
        if (w.length > 2) best = Math.max(best, similarity(w, name));
      }
    }
  }
  return best;
}

function nameIndex() {
  const map = new Map();
  const add = (label, card) => { const k = norm(label); if (k.length >= 3 && !map.has(k)) map.set(k, card); };
  for (const c of [...LOCAL_CARDS, ...knownCards()]) {
    add(c.name, c);
    if (c.printedName) add(c.printedName, c);
  }
  return map;
}

/**
 * Busca en un texto OCR la carta que mejor encaje. Con la base de datos
 * completa cargada busca entre todas las cartas de Magic (vía trigramas);
 * si no, entre las cartas locales.
 */
export function matchKnown(text, index = null) {
  const lines = text.split('\n').map(norm).filter((l) => l.replace(/ /g, '').length >= 3);
  const useDb = !index && cardDbReady();
  if (!index && !useDb) index = nameIndex();
  let best = null;
  lines.forEach((line, li) => {
    const pool = useDb ? candidates(line).map(([k, r]) => [k, r]) : index;
    for (const [key, entry] of pool) {
      const card = useDb ? null : entry;
      const s = bestIn(line, key) - li * 0.01; // preferimos las primeras líneas (el título)
      // Con 35.000 cartas hay nombres muy parecidos: exigimos bastante parecido.
      const need = key.length >= 9 ? 0.8 : key.length >= 6 ? 0.86 : 0.99;
      if (s >= need && (!best || s > best.score)) best = { card: card || recordToCard(entry), score: s, line };
    }
  });
  return { best, lines };
}

export class CardWatcher {
  /**
   * video: <video> con la cámara. getRegion(): rect 0..1 de la zona a leer.
   * onCard(card): carta reconocida. onState({ phase, text }): estado para la UI.
   */
  constructor(video, { getRegion, getQuad, onCard, onState, onOutline, free = false }) {
    this.video = video;
    // free: sin recuadro, busca la carta en toda la imagen (cualquier sitio y giro)
    this.free = free;
    this.getQuad = getQuad || null;
    this.onOutline = onOutline || (() => {});
    this.getRegion = getRegion;
    this.onCard = onCard;
    this.onState = onState || (() => {});
    this.running = false;
    this.paused = false;
    this.last = null; // { key, count }
    this.accepted = null; // nombre aceptado que sigue en el círculo
    this.missing = 0;
    this.lastAccept = 0; // momento de la última carta aceptada
    this.recent = new Map(); // nombre -> momento en que se aceptó
    this.misses = new Set(); // candidatos que Scryfall no conoce
  }

  async start() {
    if (this.running) return;
    this.running = true;
    this.onState({ phase: 'loading', text: 'Despertando el ojo arcano…' });
    // El OCR (lento de cargar) sólo hace falta de respaldo: se carga en segundo plano y
    // el reconocimiento por imagen empieza en cuanto está la base de huellas.
    let worker = null;
    const ocr = ocrWorker((st, p) => { if (!imageReady()) this.onState({ phase: 'loading', text: `Despertando el ojo arcano… ${Math.round(p * 100)}%` }); })
      .then((w) => { worker = w; }, () => {});
    startWorker();
    while (this.running && !worker && !(imageReady() && cardDbReady())) await sleep(150);
    if (!this.running) return;
    this.onState({ phase: 'idle', text: this.idleText() });
    while (this.running) {
      if (this.paused || !this.video.videoWidth) {
        await sleep(300);
        continue;
      }
      try {
        if (!recWorker && !workerFailed) startWorker();
        if (imageReady() && cardDbReady()) {
          const t0 = performance.now();
          await this.imageTick(worker);
          this.tickMs = performance.now() - t0;
          if (window.__visionDebug) window.__visionDebug({ tickMs: this.tickMs });
          // a unos 8-12 por segundo como mucho (deja respirar al móvil)
          await sleep(Math.max(20, (this.free ? 85 : 120) - (performance.now() - t0)));
          continue;
        }
        if (!worker) { await ocr; if (!worker) { await sleep(300); continue; } }
        await this.tick(worker);
      } catch (e) {
        if (window.__visionDebug) window.__visionDebug({ error: String(e && e.stack || e) });
        await sleep(300);
      }
      await sleep(120);
    }
  }

  stop() { this.running = false; }
  setFree(v) { this.free = !!v; this.hint = null; this.hintV = null; this.track = null; this.onState({ phase: 'idle', text: this.idleText() }); }
  idleText() { return this.free ? 'Enseña una carta a la cámara' : 'Coloca una carta en el círculo'; }
  /** Zona (0..1) donde está la carta encontrada sin recuadro (para el OCR de respaldo). */
  freeRegion() {
    const f = this.lastFound;
    if (!f) return { x: 0.25, y: 0.1, w: 0.5, h: 0.8 };
    const w = f.h * 63 / 88;
    const ex = (Math.abs(Math.cos(f.ang)) * w + Math.abs(Math.sin(f.ang)) * f.h) / 2;
    const ey = (Math.abs(Math.sin(f.ang)) * w + Math.abs(Math.cos(f.ang)) * f.h) / 2;
    const { sw, sh, ck } = this.lastCrop;
    return { x: (f.cx - ex) / ck / sw, y: (f.cy - ey) / ck / sh, w: (2 * ex) / ck / sw, h: (2 * ey) / ck / sh };
  }
  pause(v) { this.paused = v; }

  /** Empieza de cero (p. ej. al pedir el comandante). La carta que siga en el círculo no se repite. */
  forget() { this.last = null; }

  /**
   * Reconocimiento por imagen: localiza la carta, la endereza y busca su huella.
   * Si la imagen no basta (carta muy nueva, reflejo fuerte…), pide ayuda al OCR.
   */
  async imageTick(worker) {
    const region = this.free ? { x: 0, y: 0, w: 1, h: 1 } : this.getRegion();
    // Zona algo mayor que el círculo (la carta puede sobresalir). Si la carta no se
    // reconoce, cada lectura prueba un encuadre distinto: con la imagen quieta,
    // repetir lo mismo daría siempre el mismo resultado.
    // [margen, alto, desplazamiento x, y, inclinación supuesta]. Las últimas «enderezan» suponiendo
    // que la cámara mira la mesa en ángulo (el lado lejano se ve más estrecho), por si no se ha
    // ajustado la perspectiva de la mesa.
    // [margen, alto, desplazamiento x, y, inclinación supuesta de la cámara (0 = cenital)]
    const V = [[0.2, 200, 0, 0, 0], [0.12, 230, 0, 0, 0], [0.3, 210, 0, 0, 0.2], [0.3, 190, 0, 0, 0], [0.2, 240, 0.03, 0.02, 0],
      [0.3, 210, 0, 0, 0.35], [0.16, 210, -0.03, -0.02, 0], [0.35, 220, 0, 0, 0.5], [0.3, 220, 0, 0.03, 0.12]];
    if (!this.hint && !this.free) this.variant = ((this.variant || 0) + 1) % V.length;
    const vv = this.free ? [0, 200, 0, 0, 0] : this.hint ? (this.hintV || V[0]) : V[this.variant];
    const [m, gh, ox, oy] = vv;
    this.curV = vv;
    // Zona a leer: con la mesa en perspectiva es un cuadrilátero (se endereza antes de reconocer).
    let q = this.getQuad && !this.free ? this.getQuad(m, ox, oy) : null;
    const tilt = vv[4] || 0;
    if (tilt && !this.perspSet) {
      // Sin perspectiva ajustada: suponemos la cámara inclinada (el fondo de la imagen se ve más
      // estrecho) y calculamos qué forma tendría ahí una carta: el rectángulo de la zona se pasa
      // al «plano de la mesa», se cuadra y se vuelve a proyectar (sale inclinado y achatado según
      // dónde esté el círculo en la imagen).
      const base = q || [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, w]) => [region.x - region.w * m + region.w * (ox + u * (1 + 2 * m)), region.y - region.h * m + region.h * (oy + w * (1 + 2 * m))]);
      const Hc = rectToQuad(1, 1, [[tilt / 2, 0], [1 - tilt / 2, 0], [1, 1], [0, 1]]);
      const Hi = invertH(Hc);
      const pl = base.map(([x, y]) => applyH(Hi, x, y));
      const cxp = pl.reduce((a, p) => a + p[0], 0) / 4;
      const cyp = pl.reduce((a, p) => a + p[1], 0) / 4;
      const wp = (Math.hypot(pl[1][0] - pl[0][0], pl[1][1] - pl[0][1]) + Math.hypot(pl[2][0] - pl[3][0], pl[2][1] - pl[3][1])) / 2;
      const aspect = (q && q.aspect) || 63 / 88;
      const hp = wp / aspect;
      q = [[cxp - wp / 2, cyp - hp / 2], [cxp + wp / 2, cyp - hp / 2], [cxp + wp / 2, cyp + hp / 2], [cxp - wp / 2, cyp + hp / 2]].map(([x, y]) => applyH(Hc, x, y));
      q.aspect = aspect;
      q.forceWarp = true;
    }
    let rect;
    if (q) {
      const xs = q.map((p) => p[0]);
      const ys = q.map((p) => p[1]);
      rect = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    } else {
      rect = { x: region.x - region.w * m + region.w * ox, y: region.y - region.h * m + region.h * oy, w: region.w * (1 + 2 * m), h: region.h * (1 + 2 * m) };
    }
    // Recorte de la zona (≤ 560 px de alto) → al worker
    const r = regionToVideo(this.video, rect);
    if (!r.sw || !r.sh) return;
    const ck = Math.min(1, (this.free ? 720 : 560) / r.sh);
    this.lastCrop = { sw: r.sw, sh: r.sh, ck };
    const crop = this.crop || (this.crop = document.createElement('canvas'));
    crop.width = Math.max(8, Math.round(r.sw * ck));
    crop.height = Math.max(8, Math.round(r.sh * ck));
    const cctx = crop.getContext('2d', { willReadFrequently: true });
    cctx.imageSmoothingQuality = 'high';
    cctx.drawImage(this.video, r.sx, r.sy, r.sw, r.sh, 0, 0, crop.width, crop.height);
    const img = cctx.getImageData(0, 0, crop.width, crop.height);
    // propuestas alternativas repartidas entre lecturas (2 por lectura)
    this.altTurn = ((this.altTurn || 0) + 2) % 8;
    // esquinas de la zona en píxeles del recorte, y proporción de la zona enderezada
    let quad = null;
    let aspect = null;
    if (q) {
      const vr = regionToVideo(this.video, { x: 0, y: 0, w: 1, h: 1 });
      quad = q.map(([x, y]) => [((vr.sx + x * vr.sw) - r.sx) * ck, ((vr.sy + y * vr.sh) - r.sy) * ck]);
      aspect = q.aspect || 63 / 88;
      // ¿hay perspectiva de verdad? (si es casi un rectángulo, no hace falta enderezar)
      const skew = Math.abs(quad[0][1] - quad[1][1]) + Math.abs(quad[3][1] - quad[2][1]) + Math.abs(quad[0][0] - quad[3][0]) + Math.abs(quad[1][0] - quad[2][0]);
      if (skew < 4 && !q.forceWarp) quad = null;
    }
    const out = await analyze(img, {
      gh, hint: this.hint, acceptedI: this.acceptedI ?? null, altFrom: this.hint ? 0 : this.altTurn, altCount: this.hint ? 0 : 2, encAbove: IMG.instant, quad, aspect, debug: !!window.__visionDebugImg,
      ...(this.free ? { find: true, maxAng: 50, track: this.track || null, flip: !this.track && (this.flipTurn = ((this.flipTurn || 0) + 1) % 3) === 0 } : {}),
    });
    if (out && out.dbg && window.__visionDebugImg) window.__visionDebugImg({ ...out.dbg, v: vv, quad });
    if (!out) { this.onOutline(null); return; }
    const { loc, k, enclosed, hq } = out;
    const res0 = out.res;
    // del recorte a píxeles del vídeo
    const res = res0 && res0.loc
      ? { ...res0, loc: { ...res0.loc, cx: r.sx + res0.loc.cx / ck, cy: r.sy + res0.loc.cy / ck, h: res0.loc.h / ck } }
      : res0;
    if (window.__visionDebug) window.__visionDebug({ image: true, loc, res });
    const present = res && res.d <= IMG.present;
    // ¿es la carta ya aceptada? Misma carta y, si se aceptó por la imagen, misma ilustración:
    // dos Bosques con ilustraciones distintas son dos cartas (el mismo Bosque en inglés o en
    // español, no).
    const isAccepted = !!(res && this.accepted && res.oracle === this.acceptedOracle && (this.acceptedI == null || res.sameArt !== false));
    if (this.free) this.lastFound = out.found || null;
    let sure = present && (res.d <= IMG.sure || (res.d <= IMG.present && res.margin >= IMG.bigMargin));
    // ¿lo encontrado es sólo la ilustración de una carta mayor? (p. ej. parece una tierra de arte completo)
    // (con un margen grande sobre la siguiente carta no hay confusión posible)
    if (sure && !this.free && res.d > IMG.instant && res.margin < 80 && enclosed > IMG.enclosed) sure = false;
    // contorno de la carta en pantalla (esquinas en coordenadas relativas)
    if (present && res.loc) {
      // esquinas de la carta en la imagen analizada (enderezada si hay perspectiva) → vídeo → pantalla
      const { cx, cy, h, ang } = res0.loc;
      const w = h * 63 / 88;
      const c = Math.cos(ang);
      const sn = Math.sin(ang);
      const pts = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]
        .map(([x, y]) => {
          let px = cx + x * c - y * sn;
          let py = cy + x * sn + y * c;
          if (hq) [px, py] = applyH(hq, px, py);
          return videoToScreen(this.video, r.sx + px / ck, r.sy + py / ck);
        });
      this.onOutline({ pts, oracle: res.oracle, state: isAccepted ? 'found' : sure ? 'sure' : 'reading' });
    } else this.onOutline(null);
    // la próxima lectura busca cerca del encuadre ajustado (mucho más rápido)
    // (sólo si está segura: si no, conviene seguir probando encuadres y propuestas distintas)
    const tracking = sure || (present && isAccepted);
    if (this.free) {
      // sigue la carta reconocida desde su encuadre exacto (la próxima lectura es casi gratis)
      this.track = tracking && res0.loc ? res0.loc : null;
    }
    if (tracking && !this.hint) this.hintV = vv;
    if (!tracking) this.hintV = null;
    this.hint = tracking && res0.loc && !this.free
      ? { cx: res0.loc.cx / k - 0.5, cy: res0.loc.cy / k - 0.5, h: res0.loc.h / k, ang: res0.loc.ang, score: loc.score }
      : null;

    // ¿Sigue en el círculo la carta ya aceptada?
    if (this.accepted) {
      if (present && isAccepted) { this.missing = 0; return; }
      if (sure && !isAccepted) this.missing = 3; // otra carta distinta (u otra ilustración)
      else if (++this.missing < 4) return;
      this.accepted = null;
      this.acceptedOracle = null;
      this.acceptedI = null;
      this.onState({ phase: 'idle', text: this.idleText() });
    }
    if (Date.now() - this.lastAccept < (this.free ? 700 : 1200)) return;
    if (!present) {
      this.last = null;
      this.ocrHelp = 0;
      this.seenSince = 0;
      this.onState({ phase: 'idle', text: this.idleText() });
      return;
    }
    // Si lleva un rato viendo una carta sin reconocerla, damos una pista.
    this.seenSince ||= Date.now();
    const stuck = Date.now() - this.seenSince > 4000;
    const readingText = stuck ? (this.free ? 'No la veo bien: acércala un poco, evita reflejos o búscala en el grimorio' : 'No la veo bien: céntrala, evita reflejos o búscala en el grimorio') : 'Leyendo…';
    if (sure) {
      const key = res.oracle;
      const count = this.last && this.last.key === key ? this.last.count + 1 : 1;
      this.last = { key, count };
      const again = Date.now() - (this.recent.get(key) || 0) < 2500;
      // muy clara: a la primera; si no, dos lecturas seguidas iguales
      const instant = this.free
        ? res.d <= IMG.freeInstant && res.margin >= IMG.freeInstantMargin
        : res.d <= IMG.instant && res.margin >= IMG.instantMargin;
      if ((count >= 2 || instant) && !again) {
        const card = cardFromResult(res);
        if (card) { this.accept(card, key); this.acceptedI = res.i; return; }
      }
      this.onState({ phase: 'reading', text: readingText });
      return;
    }
    // Hay carta pero la imagen duda: el OCR del nombre decide (cada pocas lecturas).
    this.onState({ phase: 'reading', text: readingText });
    // (la imagen casi siempre basta: el OCR sólo entra si tras ~1,5 s sigue sin saberse,
    // p. ej. una carta más nueva que la base de huellas)
    // (sin recuadro el OCR es lento y frena la imagen: sólo si lleva ~3 s sin saberse)
    this.ocrHelp = (this.ocrHelp || 0) + 1;
    if (!worker) return;
    if (this.free ? (Date.now() - this.seenSince > 3000 && this.ocrHelp % 8 === 0) : (this.ocrHelp > 10 && this.ocrHelp % 4 === 0)) await this.tick(worker);
  }

  async tick(worker) {
    // 1º la franja del nombre (una línea, rápido y fiable); 2º la mitad superior.
    const region = this.free ? this.freeRegion() : this.getRegion();
    // La carta puede ser más pequeña que el círculo (cámara lejos): cada lectura
    // prueba también un encuadre centrado más pequeño, hasta dar con ella.
    const SCALES = [1, 0.78, 0.62];
    this.n = (this.n || 0) + 1;
    const sc = this.accepted ? (this.acceptScale || 1) : (this.scale && this.hold > 0 ? this.scale : SCALES[this.n % SCALES.length]);
    const r = { x: region.x + (region.w * (1 - sc)) / 2, y: region.y + (region.h * (1 - sc)) / 2, w: region.w * sc, h: region.h * sc };
    let text = '';
    let best = null;
    let lines = [];
    let canvas = null;
    // Pasadas: la barra del título detectada; la franja del nombre; la mitad superior.
    // Con la carta quieta, cada intento usa un encuadre algo distinto (como si
    // la movieras un poco): así no se queda atascado en un recorte que no lee.
    const J = [[0, 0, 1], [0, 0.04, 1], [0.03, -0.02, 0.94], [-0.03, 0.02, 0.94], [0, 0.07, 0.9], [0.02, 0.01, 1.06]];
    const [jx, jy, js] = J[(this.jitter = (Math.floor(this.n / SCALES.length)) % J.length)];
    const PASSES = [
      { x: 0, w: 1, y: 0, h: 0.3, psm: '7', bar: true },
      { x: 0.07, w: 0.8, y: 0.02, h: 0.2, psm: '6' },
      { x: 0, w: 1, y: 0, h: 0.55, psm: '3' },
    ];
    for (const pass of PASSES) {
      const w = r.w * pass.w * js;
      const hgt = r.h * pass.h * js;
      const x = r.x + r.w * pass.x + r.w * jx + (r.w * pass.w - w) / 2;
      const y = r.y + r.h * pass.y + r.h * jy;
      canvas = grabFrame(this.video, { x, y, w, h: hgt });
      if (!canvas) return;
      stretchContrast(canvas);
      canvas = deskew(canvas);
      if (pass.bar) {
        canvas = titleBar(canvas);
        if (!canvas) continue;
      }
      if (this.psm !== pass.psm) { await worker.setParameters({ tessedit_pageseg_mode: pass.psm }); this.psm = pass.psm; }
      const { data } = await worker.recognize(canvas);
      text = data.text || '';
      ({ best, lines } = matchKnown(text));
      if (window.__visionDebug) window.__visionDebug({ canvas: canvas.toDataURL(), text, best, pass: PASSES.indexOf(pass) });
      if (best) break;
    }

    // ¿La carta aceptada sigue en el círculo? Mientras siga, no se vuelve a jugar.
    // Hace falta no verla en 3 lecturas seguidas para dar el círculo por vacío.
    if (this.accepted) {
      const still = best ? norm(best.card.name) === this.accepted : lines.some((l) => bestIn(l, this.accepted) > 0.6);
      if (still) { this.missing = 0; return; }
      if (++this.missing < 3) return;
      this.accepted = null;
      this.onState({ phase: 'idle', text: this.idleText() });
    }
    if (this.hold > 0) this.hold--;
    // Pausa mínima entre dos cartas.
    if (Date.now() - this.lastAccept < 2000) return;

    if (best) {
      this.scale = sc; this.hold = 2; // confirmamos con el mismo encuadre
      const key = norm(best.card.name);
      const count = this.last && this.last.key === key ? this.last.count + 1 : 1;
      this.last = { key, count };
      // La misma carta no se acepta otra vez hasta pasados unos segundos.
      const again = Date.now() - (this.recent.get(key) || 0) < 6000;
      // Lectura muy clara: se acepta a la primera; si hay dudas, se espera a una segunda igual.
      const clear = best.score >= 0.94 && key.replace(/ /g, '').length >= 4;
      if ((count >= 2 || clear) && !again) return this.accept(best.card);
      this.onState({ phase: 'reading', text: 'Leyendo… ' + (best.card.printedName || best.card.name) });
      return;
    }

    // Carta desconocida: si leemos lo mismo dos veces, preguntamos a Scryfall.
    const cand = lines.find((l) => l.replace(/ /g, '').length >= 5 && l.split(' ').every((w) => w.length >= 2));
    if (!cand) {
      this.last = null;
      this.onState({ phase: 'idle', text: this.idleText() });
      return;
    }
    const count = this.last && similarity(this.last.key, cand) > 0.85 ? this.last.count + 1 : 1;
    this.last = { key: cand, count };
    this.onState({ phase: 'reading', text: 'Leyendo…' });
    if (count < 2 || this.misses.has(cand)) return;
    const card = await findCard(cand).catch(() => null);
    if (card && Math.max(similarity(norm(card.name), cand), similarity(norm(card.printedName), cand)) > 0.7) {
      this.accept(card);
    } else {
      this.misses.add(cand);
    }
  }

  accept(card, oracle = null) {
    this.seenSince = 0;
    this.acceptScale = this.scale || 1;
    this.accepted = norm(card.name);
    this.acceptedOracle = oracle || card.id || null;
    this.acceptedI = null; // (lo pone el reconocimiento por imagen)
    this.missing = 0;
    this.last = null;
    this.lastAccept = Date.now();
    this.recent.set(this.accepted, this.lastAccept);
    this.onState({ phase: 'found', text: card.printedName || card.name });
    if (window.__visionDebug) window.__visionDebug({ accepted: card.name, image: card.image });
    this.onCard(card);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export { localCard };
