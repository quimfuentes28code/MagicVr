// Posición de la mesa respecto a la cámara, sacada de las cartas que se ven.
//
// Una carta de Magic mide siempre 63 × 88 mm. Con sus 4 esquinas en la imagen se
// calcula la homografía mesa → imagen y, de ella, el plano de la mesa en 3D: a qué
// distancia está, cuánto se inclina y (si la carta se ve en perspectiva) la
// distancia focal de la cámara. Todo se ajusta solo: no hay que configurar ángulos.
//
// El «mundo» de la decoración no depende de dónde esté la carta: su origen es el
// punto de la mesa al que apunta el centro de la cámara, Y es la vertical (hacia la
// cámara) y X la dirección «derecha» de la imagen sobre la mesa. Así, mover una
// carta no mueve la decoración; sólo mover el móvil la recoloca.
//
// Coordenadas de imagen: píxeles del vídeo, centrados (0,0 = centro de lo que se
// ve), x a la derecha, y hacia abajo. Cámara estilo OpenCV: z hacia delante.

import { homography } from './homography.js';

export const CARD_W = 63;
export const CARD_H = 88;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => Math.hypot(a[0], a[1], a[2]);
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const unit = (a) => scale(a, 1 / (norm(a) || 1));

/** Focal por defecto (píxeles) para un campo de visión horizontal típico de móvil (~66°). */
export function defaultFocal(frameW, frameH, zoom = 1) {
  return (0.5 * Math.max(frameW, frameH) / Math.tan((66 / 2) * Math.PI / 180)) * zoom;
}

/**
 * Homografía carta (mm, origen en su centro) → imagen (píxeles centrados).
 * quad: 4 esquinas en orden arriba-izq, arriba-der, abajo-der, abajo-izq de la carta.
 */
export function cardHomography(quad) {
  const w = CARD_W / 2, h = CARD_H / 2;
  return homography([[-w, -h], [w, -h], [w, h], [-w, h]], quad);
}

/**
 * Focal deducida de la propia perspectiva de la carta (restricciones de Zhang con
 * el centro óptico en el centro de la imagen). null si la carta se ve casi de
 * frente (entonces no se puede saber).
 */
export function focalFromH(H) {
  const [h11, h12, , h21, h22, , h31, h32] = H;
  const est = [];
  const d1 = h31 * h32;
  if (Math.abs(d1) > 1e-12) { const f2 = -(h11 * h12 + h21 * h22) / d1; if (f2 > 0) est.push(f2); }
  const d2 = h31 * h31 - h32 * h32;
  if (Math.abs(d2) > 1e-12) { const f2 = -(h11 * h11 + h21 * h21 - h12 * h12 - h22 * h22) / d2; if (f2 > 0) est.push(f2); }
  if (!est.length) return null;
  // la inclinación tiene que ser apreciable para fiarse
  const tilt = Math.hypot(h31, h32) * Math.sqrt(est[0]);
  if (tilt < 0.12) return null;
  return Math.sqrt(est.reduce((a, b) => a + b, 0) / est.length);
}

/**
 * Pose de la carta: { R: [r1, r2, r3] (columnas, ejes de la carta en la cámara),
 * t (centro de la carta en mm, en la cámara), n (normal de la mesa hacia la cámara) }.
 */
export function poseFromH(H, f) {
  const k = (col) => [H[col] / f, H[3 + col] / f, H[6 + col]];
  let a = k(0), b = k(1), c = k(2);
  const lam = 2 / (norm(a) + norm(b));
  let r1 = scale(a, lam), r2 = scale(b, lam), t = scale(c, lam);
  if (t[2] < 0) { r1 = scale(r1, -1); r2 = scale(r2, -1); t = scale(t, -1); }
  // ortonormalizar r1, r2 de forma simétrica
  const p = unit(add(r1, r2)), q = unit(sub(r1, r2));
  r1 = unit(add(p, q)); r2 = unit(sub(p, q));
  const r3 = cross(r1, r2); // hacia dentro de la mesa (lejos de la cámara)
  return { R: [r1, r2, r3], t, n: scale(r3, -1) };
}

/**
 * Mundo de la decoración a partir del plano de la mesa (normal n hacia la cámara,
 * un punto p de la mesa). Devuelve { M (columnas X, Y, Z del mundo en la cámara), O }.
 */
export function worldFromPlane(n, p) {
  n = unit(n);
  const d = dot(n, p);
  const s = d / n[2]; // donde el eje óptico corta la mesa
  const O = [0, 0, s];
  const X = unit(sub([1, 0, 0], scale(n, n[0])));
  const Y = n;
  const Z = cross(X, Y);
  return { M: [X, Y, Z], O, n, d };
}

/** Punto del mundo (mm) → cámara. */
export function worldToCam(W, P) {
  const [X, Y, Z] = W.M;
  return add(W.O, add(scale(X, P[0]), add(scale(Y, P[1]), scale(Z, P[2]))));
}
/** Punto de la cámara → mundo. */
export function camToWorld(W, C) {
  const v = sub(C, W.O);
  return [dot(v, W.M[0]), dot(v, W.M[1]), dot(v, W.M[2])];
}
/** Cámara → píxel centrado (null si queda detrás). */
export function project(f, C) {
  if (C[2] <= 1) return null;
  return [f * C[0] / C[2], f * C[1] / C[2]];
}
/** Píxel centrado → punto de la mesa (mundo, y = h mm por encima). null si no corta. */
export function pixelToTable(W, f, u, v, h = 0) {
  const dir = unit([u / f, v / f, 1]);
  const n = W.n;
  const denom = dot(n, dir);
  if (Math.abs(denom) < 1e-6) return null;
  const s = (W.d + h) / denom; // n·X = d + h  (h hacia la cámara)
  if (s <= 0) return null;
  return camToWorld(W, scale(dir, s));
}
/** Rayo de un píxel en coordenadas del mundo: { o, dir }. */
export function pixelRay(W, f, u, v) {
  const dirC = unit([u / f, v / f, 1]);
  const o = camToWorld(W, [0, 0, 0]);
  const [X, Y, Z] = W.M;
  return { o, dir: [dot(dirC, X), dot(dirC, Y), dot(dirC, Z)] };
}

/** ¿Tiene sentido la pose? (distancia y ángulo razonables para un móvil mirando una mesa) */
export function plausible(pose) {
  const dist = norm(pose.t);
  const facing = -pose.n[2]; // 1 = mesa de frente a la cámara
  return dist > 120 && dist < 2500 && facing > 0.17;
}

/**
 * Sigue el plano de la mesa con las cartas que van apareciendo y calcula la focal
 * sola. Si el móvil se mueve (el plano cambia mucho), salta a la nueva posición;
 * si no, suaviza para que la decoración no tiemble.
 */
export class TablePose {
  constructor({ frameW = 1280, frameH = 720, zoom = 1, focal = null } = {}) {
    this.frameW = frameW; this.frameH = frameH; this.zoom = zoom;
    this.focals = focal ? [focal] : [];
    this.world = null;
    this.n = null; this.d = null;
    this.cards = []; // centros de cartas vistas (mundo) con su momento
    this.seen = 0;
  }
  setFrame(frameW, frameH, zoom = 1) {
    if (frameW === this.frameW && frameH === this.frameH && zoom === this.zoom) return;
    const k = zoom / (this.zoom || 1);
    this.focals = this.focals.map((f) => f * k * (Math.max(frameW, frameH) / Math.max(this.frameW, this.frameH)));
    this.frameW = frameW; this.frameH = frameH; this.zoom = zoom;
    if (this.n) this.world = worldFromPlane(this.n, scale(this.n, this.d));
  }
  get focal() {
    if (this.focals.length < 3) return defaultFocal(this.frameW, this.frameH, this.zoom);
    const s = [...this.focals].sort((a, b) => a - b);
    return s[s.length >> 1];
  }
  /** Una carta vista: quad en píxeles centrados. Devuelve true si se ha usado. */
  observe(quad, now = Date.now()) {
    const H = cardHomography(quad);
    if (!H) return false;
    const fz = focalFromH(H);
    const def = defaultFocal(this.frameW, this.frameH, this.zoom);
    if (fz && fz > def * 0.45 && fz < def * 2.6) { this.focals.push(fz); if (this.focals.length > 40) this.focals.shift(); }
    const pose = poseFromH(H, this.focal);
    if (!plausible(pose)) return false;
    const n = pose.n, d = dot(n, pose.t);
    if (!this.n) { this.n = n; this.d = d; }
    else {
      const ang = Math.acos(Math.min(1, dot(n, this.n)));
      const jump = ang > 0.25 || Math.abs(d - this.d) > Math.abs(this.d) * 0.25;
      const k = jump ? 1 : 0.25; // el móvil se ha movido: salto; si no, suavizado
      this.n = unit(add(scale(this.n, 1 - k), scale(n, k)));
      this.d = this.d * (1 - k) + d * k;
      if (jump) this.cards = [];
    }
    this.world = worldFromPlane(this.n, scale(this.n, this.d));
    const c = camToWorld(this.world, pose.t);
    this.cards = this.cards.filter((x) => now - x.t < 60000 && Math.hypot(x.p[0] - c[0], x.p[2] - c[2]) > 30);
    this.cards.push({ p: c, t: now });
    this.seen++;
    return true;
  }
  /** Para guardar entre sesiones (si el móvil sigue en su sitio, ya está colocado). */
  toJSON() { return this.n ? { n: this.n, d: this.d, focals: this.focals.slice(-20), frameW: this.frameW, frameH: this.frameH, zoom: this.zoom } : null; }
  static from(j, frame) {
    const p = new TablePose(frame);
    if (j && j.n && j.d) {
      p.focals = (j.focals || []).map((f) => f * (Math.max(frame.frameW, frame.frameH) / Math.max(j.frameW || frame.frameW, j.frameH || frame.frameH)) * ((frame.zoom || 1) / (j.zoom || 1)));
      p.n = j.n; p.d = j.d; p.world = worldFromPlane(p.n, scale(p.n, p.d));
    }
    return p;
  }
}
