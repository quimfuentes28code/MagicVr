import { rectToQuad, applyH } from './homography.js';
// Reconocimiento de cartas por imagen (sin OCR):
//  1) localiza el rectángulo de la carta dentro del círculo por sus bordes,
//  2) la endereza,
//  3) calcula su huella (330 bits: tras un paso alto, si cada zona es más clara que la de su derecha),
//  4) la compara con la huella de las ~50.000 ilustraciones de Magic (public/cardhash.bin).
// Identifica la ilustración exacta, así que también da la edición (en español si existe).
// Los mismos cálculos están en scripts/build-cardhash.py (deben coincidir).

export const ASPECT = 63 / 88;
// Región interior de la carta (sin el borde) y rejilla de la huella.
const INNER = [0.055, 0.04, 0.945, 0.96];
const GW = 16;
const GH = 22;
const NW = 128; // tamaño normalizado del interior (bloques de 8x8)
const NH = 176;
export const BITS = (GW - 1) * GH; // 330
export const WORDS = Math.ceil(BITS / 32); // 11

// ------------------------------------------------------------- localizar

function sobel(g, W, H) {
  const gx = new Float32Array(W * H);
  const gy = new Float32Array(W * H);
  const at = (x, y) => g[Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      gx[i] = (at(x + 1, y) - at(x - 1, y)) * 2 + (at(x + 1, y - 1) - at(x - 1, y - 1)) + (at(x + 1, y + 1) - at(x - 1, y + 1));
      gy[i] = (at(x, y + 1) - at(x, y - 1)) * 2 + (at(x - 1, y + 1) - at(x - 1, y - 1)) + (at(x + 1, y + 1) - at(x + 1, y - 1));
    }
  }
  return { gx, gy };
}

function bil(img, W, H, x, y) {
  if (x < 0) x = 0; else if (x > W - 1.001) x = W - 1.001;
  if (y < 0) y = 0; else if (y > H - 1.001) y = H - 1.001;
  const x0 = x | 0;
  const y0 = y | 0;
  const fx = x - x0;
  const fy = y - y0;
  const i = y0 * W + x0;
  return img[i] * (1 - fx) * (1 - fy) + img[i + 1] * fx * (1 - fy) + img[i + W] * (1 - fx) * fy + img[i + W + 1] * fx * fy;
}

const tsamples = (n) => Array.from({ length: n }, (_, i) => 0.12 + (0.76 * i) / (n - 1));
const T20 = tsamples(20);
const T10 = tsamples(10);
const BAND3 = [0.005, 0.0115, 0.018];
const BAND1 = [0.0115];
// lados: punto medio relativo, dirección, longitud (w/h), hacia dentro
const SIDES = [
  [0, -0.5, 1, 0, 'w', 0, 1],
  [0, 0.5, 1, 0, 'w', 0, -1],
  [-0.5, 0, 0, 1, 'h', 1, 0],
  [0.5, 0, 0, 1, 'h', -1, 0],
];

// muestreo al píxel más cercano (para la búsqueda gruesa, mucho más barata)
function nn(img, W, H, x, y) {
  let xi = (x + 0.5) | 0;
  let yi = (y + 0.5) | 0;
  if (xi < 0) xi = 0; else if (xi >= W) xi = W - 1;
  if (yi < 0) yi = 0; else if (yi >= H) yi = H - 1;
  return img[yi * W + xi];
}

function rectScore(F, cx, cy, h, ang, T = T20, BAND = BAND3, fast = false) {
  const { gx, gy, gm, W, H } = F;
  const NT = T.length;
  const sample = fast ? nn : bil;
  const w = h * ASPECT;
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  let logSum = 0;
  let bandSum = 0;
  for (const [mx, my, ax, ay, L, inx, iny] of SIDES) {
    const len = L === 'w' ? w : h;
    const nx = -ay;
    const ny = ax;
    const NX = nx * c - ny * s;
    const NY = nx * s + ny * c;
    let edge = 0;
    let band = 0;
    for (let k = 0; k < NT; k++) {
      const tt = (T[k] - 0.5) * len;
      const px = mx * w + ax * tt;
      const py = my * h + ay * tt;
      const X = cx + px * c - py * s;
      const Y = cy + px * s + py * c;
      edge += Math.abs(sample(gx, W, H, X, Y) * NX + sample(gy, W, H, X, Y) * NY);
      // franja lisa por dentro del borde (el marco de la carta)
      for (const f of BAND) {
        const d = f * h;
        const qx = px + inx * d;
        const qy = py + iny * d;
        band += sample(gm, W, H, cx + qx * c - qy * s, cy + qx * s + qy * c);
      }
    }
    edge /= NT;
    logSum += Math.log(edge + 1e-3);
    bandSum += band / (NT * BAND.length);
  }
  const e = Math.exp(logSum / 4);
  const b = bandSum / 4;
  return e / (1 + b / (e + 1e-3));
}

/**
 * Búsqueda gruesa rápida (misma puntuación que rectScore con T10/BAND1, al píxel
 * más cercano): para cada ángulo precalcula la imagen de «borde en esa dirección».
 * cands: [cx, cy, h, ang] en píxeles de F. Devuelve las puntuaciones.
 */
function coarseScores(F, cands) {
  const { gx, gy, gm, W, H } = F;
  const n = W * H;
  const out = new Float64Array(cands.length);
  const byAng = new Map();
  cands.forEach((p, i) => { const k = p[3].toFixed(5); if (!byAng.has(k)) byAng.set(k, []); byAng.get(k).push(i); });
  for (const idxs of byAng.values()) {
    const ang = cands[idxs[0]][3];
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    // |gradiente · normal| para lados arriba/abajo y izquierda/derecha
    const Dtb = new Float32Array(n);
    const Dlr = new Float32Array(n);
    for (let i = 0; i < n; i++) { Dtb[i] = Math.abs(-s * gx[i] + c * gy[i]); Dlr[i] = Math.abs(c * gx[i] + s * gy[i]); }
    const offCache = new Map();
    for (const ci of idxs) {
      const [cx, cy, h] = cands[ci];
      let off = offCache.get(h);
      if (!off) {
        // desplazamientos de las muestras (borde y franja interior) para este tamaño
        const w = h * ASPECT;
        off = SIDES.map(([mx, my, ax, ay, L, inx, iny]) => {
          const len = L === 'w' ? w : h;
          const e = [];
          const b = [];
          for (const t of T10) {
            const tt = (t - 0.5) * len;
            const px = mx * w + ax * tt;
            const py = my * h + ay * tt;
            e.push(px * c - py * s, px * s + py * c);
            const d = BAND1[0] * h;
            const qx = px + inx * d;
            const qy = py + iny * d;
            b.push(qx * c - qy * s, qx * s + qy * c);
          }
          return { e, b, D: ay === 0 ? Dtb : Dlr };
        });
        offCache.set(h, off);
      }
      let logSum = 0;
      let bandSum = 0;
      const W1 = W - 1;
      const H1 = H - 1;
      for (const { e, b, D } of off) {
        let es = 0;
        let bs = 0;
        for (let k = 0; k < e.length; k += 2) {
          let xi = (cx + e[k] + 0.5) | 0;
          let yi = (cy + e[k + 1] + 0.5) | 0;
          xi = xi < 0 ? 0 : xi > W1 ? W1 : xi;
          yi = yi < 0 ? 0 : yi > H1 ? H1 : yi;
          es += D[yi * W + xi];
          xi = (cx + b[k] + 0.5) | 0;
          yi = (cy + b[k + 1] + 0.5) | 0;
          xi = xi < 0 ? 0 : xi > W1 ? W1 : xi;
          yi = yi < 0 ? 0 : yi > H1 ? H1 : yi;
          bs += gm[yi * W + xi];
        }
        es /= e.length / 2;
        logSum += Math.log(es + 1e-3);
        bandSum += bs / (b.length / 2);
      }
      const ee = Math.exp(logSum / 4);
      const bb = bandSum / 4;
      out[ci] = ee / (1 + bb / (ee + 1e-3));
    }
  }
  return out;
}

/**
 * Localiza la carta en una imagen en gris (Float32Array W×H, ~200 px de alto).
 * hint: { cx, cy, h, ang } de la lectura anterior (búsqueda local, más rápida).
 * Devuelve { cx, cy, h, ang, score } en píxeles de esa imagen.
 */
export function locateCard(g, W, H, hint = null) {
  const { gx, gy } = sobel(g, W, H);
  const gm = new Float32Array(W * H);
  for (let i = 0; i < gm.length; i++) gm[i] = Math.hypot(gx[i], gy[i]);
  const F = { gx, gy, gm, W, H };
  // versión a media resolución para la búsqueda gruesa (mucho más rápida)
  const W2 = W >> 1;
  const H2 = H >> 1;
  const g2 = new Float32Array(W2 * H2);
  for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) {
    const i = 2 * y * W + 2 * x;
    g2[y * W2 + x] = (g[i] + g[i + 1] + g[i + W] + g[i + W + 1]) / 4;
  }
  const s2 = sobel(g2, W2, H2);
  const gm2 = new Float32Array(W2 * H2);
  for (let i = 0; i < gm2.length; i++) gm2[i] = Math.hypot(s2.gx[i], s2.gy[i]);
  const F2 = { gx: s2.gx, gy: s2.gy, gm: gm2, W: W2, H: H2 };
  let cands = [];
  if (hint) {
    for (let da = -2; da <= 2; da++) for (let dh = -2; dh <= 2; dh++) for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) {
      cands.push([hint.cx + dx * 2.5, hint.cy + dy * 2.5, hint.h * (1 + dh * 0.025), hint.ang + (da * 1.5 * Math.PI) / 180]);
    }
  } else {
    for (let a = -12; a <= 12; a += 3) {
      const ang = (a * Math.PI) / 180;
      for (let hf = 0.3; hf < 0.92; hf += 0.04) {
        for (let cyf = 0.3; cyf < 0.711; cyf += 0.025) {
          for (let cxf = 0.3; cxf < 0.711; cxf += 0.025) cands.push([cxf * W, cyf * H, hf * H, ang]);
        }
      }
    }
  }
  let scored = hint
    ? cands.map((p) => [rectScore(F, ...p), p])
    : (() => {
      const half = cands.map((p) => [p[0] / 2, p[1] / 2, p[2] / 2, p[3]]);
      const sc = coarseScores(F2, half);
      return cands.map((p, i) => [sc[i], p]);
    })();
  const max = Math.max(...scored.map((x) => x[0]));
  const starts = [];
  if (hint) {
    starts.push(scored.sort((a, b) => b[0] - a[0]).slice(0, 4).map((x) => x[1]));
  } else {
    // 1) el rectángulo más grande con buena puntuación (el borde exterior, no el marco de la ilustración)
    const ok = scored.filter((x) => x[0] >= 0.72 * max);
    ok.sort((a, b) => Math.round(b[1][2] / (0.04 * H)) - Math.round(a[1][2] / (0.04 * H)) || b[0] - a[0]);
    starts.push(ok.slice(0, 8).map((x) => x[1]));
    // 2) otras propuestas distintas, de mejor a peor puntuación (por si el grande era otra cosa)
    scored.sort((a, b) => b[0] - a[0]);
    const picked = [];
    for (const [, p] of scored) {
      if (picked.length >= 7) break;
      // misma posición y tamaño = mismo «sitio»; como mucho 2 variantes (giros) por sitio
      const samePlace = (q) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= 0.06 * H && Math.abs(p[2] - q[2]) <= 0.08 * q[2];
      const all = [starts[0][0], ...picked];
      const twins = all.filter(samePlace);
      if (twins.length >= 2 || twins.some((q) => Math.abs(p[3] - q[3]) <= 0.05)) continue;
      picked.push(p);
    }
    for (const p of picked) starts.push([p]);
  }
  const results = starts.map((top, si) => {
    let sc = null;
    // la propuesta principal se ajusta a fondo; las alternativas, más por encima (más rápido)
    const stages = si === 0 ? [[4, 0.02, 1.5], [1.5, 0.008, 0.5], [0.6, 0.003, 0.2]] : [[3, 0.015, 1.2], [1, 0.005, 0.4]];
    for (const [dp, dhf, da] of stages) {
      const dh = dhf * H;
      const rad = (da * Math.PI) / 180;
      const cs = [];
      for (const [cx, cy, h, ang] of top) {
        for (let ax = -1; ax <= 1; ax++) for (let ay = -1; ay <= 1; ay++) for (let ah = -1; ah <= 1; ah++) for (let aa = -1; aa <= 1; aa++) {
          cs.push([cx + ax * dp, cy + ay * dp, h + ah * dh, ang + aa * rad]);
        }
      }
      sc = cs.map((p) => [rectScore(F, ...p), p]).sort((a, b) => b[0] - a[0]);
      top = sc.slice(0, 4).map((x) => x[1]);
    }
    const [cx, cy, h, ang] = top[0];
    return { cx, cy, h, ang, score: sc[0][0] };
  });
  const best = results[0];
  best.alts = results.slice(1).filter((r) => Math.abs(r.h - best.h) > 0.03 * H || Math.hypot(r.cx - best.cx, r.cy - best.cy) > 0.03 * H || Math.abs(r.ang - best.ang) > 0.035);
  return best;
}

/**
 * Busca una carta en TODA la imagen (cualquier posición, tamaño y giro), sin
 * recuadro. g: gris W×H (~240 px de alto). hint: { cx, cy, h, ang } anterior.
 * Devuelve [{ cx, cy, h, ang, score }] de mejor a peor (propuestas distintas).
 */
export function findCards(g, W, H, hint = null, { maxAng = 90 } = {}) {
  const { gx, gy } = sobel(g, W, H);
  const gm = new Float32Array(W * H);
  for (let i = 0; i < gm.length; i++) gm[i] = Math.hypot(gx[i], gy[i]);
  const F = { gx, gy, gm, W, H };
  const W2 = W >> 1;
  const H2 = H >> 1;
  const g2 = new Float32Array(W2 * H2);
  for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) {
    const i = 2 * y * W + 2 * x;
    g2[y * W2 + x] = (g[i] + g[i + 1] + g[i + W] + g[i + W + 1]) / 4;
  }
  const s2 = sobel(g2, W2, H2);
  const gm2 = new Float32Array(W2 * H2);
  for (let i = 0; i < gm2.length; i++) gm2[i] = Math.hypot(s2.gx[i], s2.gy[i]);
  const F2 = { gx: s2.gx, gy: s2.gy, gm: gm2, W: W2, H: H2 };
  const cands = [];
  const D = Math.PI / 180;
  const minDim = Math.min(W, H);
  const push = (cx, cy, h, ang) => {
    // la carta tiene que verse casi entera
    const w = h * ASPECT;
    const ex = (Math.abs(Math.cos(ang)) * w + Math.abs(Math.sin(ang)) * h) / 2;
    const ey = (Math.abs(Math.sin(ang)) * w + Math.abs(Math.cos(ang)) * h) / 2;
    if (cx - ex < -0.06 * ex || cx + ex > W + 0.06 * ex || cy - ey < -0.06 * ey || cy + ey > H + 0.06 * ey) return;
    cands.push([cx, cy, h, ang]);
  };
  // Búsqueda gruesa propia: los ángulos salen del histograma de orientaciones de
  // los bordes (los lados de una carta dan un pico claro), y los mapas de borde
  // se suavizan para que una cuadrícula espaciada no «se salte» la carta.
  const n2 = W2 * H2;
  const angles = [];
  if (hint) for (let da = -2; da <= 2; da++) angles.push(hint.ang + da * 3 * D);
  else {
    const hist = new Float32Array(90);
    let mean = 0;
    for (let i = 0; i < n2; i++) mean += gm2[i];
    mean /= n2;
    for (let i = 0; i < n2; i++) {
      if (gm2[i] < 1.5 * mean) continue;
      let a = (Math.atan2(s2.gy[i], s2.gx[i]) / D) % 90;
      if (a < 0) a += 90;
      hist[Math.floor(a) % 90] += gm2[i];
    }
    const sm = new Float32Array(90);
    for (let i = 0; i < 90; i++) for (let d = -3; d <= 3; d++) sm[i] += hist[(i + d + 90) % 90] * (4 - Math.abs(d));
    const peaks = [];
    for (let i = 0; i < 90; i++) if (sm[i] >= sm[(i + 89) % 90] && sm[i] > sm[(i + 1) % 90]) peaks.push([sm[i], i]);
    peaks.sort((x, y) => y[0] - x[0]);
    const top = peaks.length ? peaks[0][0] : 0;
    for (const [v, i] of peaks.slice(0, 3)) {
      if (v < 0.35 * top) break;
      // normal del borde a i° → la carta puede estar a i° o a i−90° (vertical u horizontal)
      for (const base of [i, i - 90, i + 90]) for (const d of [-2.5, 2.5]) if (Math.abs(base + d) <= maxAng) angles.push((base + d) * D);
    }
    if (!angles.length) for (let a = -maxAng; a <= maxAng; a += 10) angles.push(a * D);
  }
  // integral para suavizar (caja de radio r)
  const blur = (src, r) => {
    const I = new Float64Array((W2 + 1) * (H2 + 1));
    for (let y = 0; y < H2; y++) { let row = 0; for (let x = 0; x < W2; x++) { row += src[y * W2 + x]; I[(y + 1) * (W2 + 1) + x + 1] = I[y * (W2 + 1) + x + 1] + row; } }
    const out = new Float32Array(n2);
    for (let y = 0; y < H2; y++) {
      const y0 = Math.max(0, y - r); const y1 = Math.min(H2, y + r + 1);
      for (let x = 0; x < W2; x++) {
        const x0 = Math.max(0, x - r); const x1 = Math.min(W2, x + r + 1);
        out[y * W2 + x] = (I[y1 * (W2 + 1) + x1] - I[y0 * (W2 + 1) + x1] - I[y1 * (W2 + 1) + x0] + I[y0 * (W2 + 1) + x0]) / ((y1 - y0) * (x1 - x0));
      }
    }
    return out;
  };
  const scored = [];
  let max = 0;
  const T = T10;
  for (const ang of angles) {
    const c = Math.cos(ang);
    const sn = Math.sin(ang);
    const Dtb = new Float32Array(n2);
    const Dlr = new Float32Array(n2);
    for (let i = 0; i < n2; i++) { Dtb[i] = Math.abs(-sn * s2.gx[i] + c * s2.gy[i]); Dlr[i] = Math.abs(c * s2.gx[i] + sn * s2.gy[i]); }
    const maps = { 1: [blur(Dtb, 1), blur(Dlr, 1)], 2: [blur(Dtb, 2), blur(Dlr, 2)] };
    const sizes = hint ? [-2, -1, 0, 1, 2].map((d) => hint.h * (1 + d * 0.04)) : (() => { const o = []; for (let hf = 0.22; hf <= 1.02; hf *= 1.12) o.push(hf * minDim); return o; })();
    for (const h of sizes) {
      const h2 = h / 2;
      const w2 = h2 * ASPECT;
      const r = h2 > 45 ? 2 : 1;
      const [MT, ML] = maps[r];
      // posiciones de las muestras de los 4 lados respecto al centro (en media resolución)
      const offs = SIDES.map(([mx, my, ax, ay, L]) => {
        const len = L === 'w' ? w2 : h2;
        const o = [];
        for (const t of T) { const tt = (t - 0.5) * len; const px = mx * w2 + ax * tt; const py = my * h2 + ay * tt; o.push(px * c - py * sn, px * sn + py * c); }
        return { o, M: ay === 0 ? MT : ML };
      });
      const step = hint ? 0.03 * h2 : Math.max(1.5, (r === 2 ? 0.09 : 0.075) * h2);
      const pts = [];
      if (hint) { for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) pts.push([hint.cx / 2 + dx * step, hint.cy / 2 + dy * step]); }
      else for (let y = step / 2; y < H2; y += step) for (let x = step / 2; x < W2; x += step) pts.push([x, y]);
      for (const [x, y] of pts) {
        if (!hint) {
          const ex = (Math.abs(c) * w2 + Math.abs(sn) * h2) / 2;
          const ey = (Math.abs(sn) * w2 + Math.abs(c) * h2) / 2;
          if (x - ex < -0.06 * ex || x + ex > W2 + 0.06 * ex || y - ey < -0.06 * ey || y + ey > H2 + 0.06 * ey) continue;
        }
        let logSum = 0;
        for (const { o, M } of offs) {
          let e = 0;
          for (let k = 0; k < o.length; k += 2) {
            let xi = (x + o[k] + 0.5) | 0; let yi = (y + o[k + 1] + 0.5) | 0;
            xi = xi < 0 ? 0 : xi >= W2 ? W2 - 1 : xi; yi = yi < 0 ? 0 : yi >= H2 ? H2 - 1 : yi;
            e += M[yi * W2 + xi];
          }
          logSum += Math.log(e / (o.length / 2) + 1e-3);
        }
        const v = Math.exp(logSum / 4);
        if (v > max) max = v;
        scored.push([v, [x * 2, y * 2, h, ang]]);
      }
    }
  }
  if (globalThis.__findDbg) globalThis.__findDbg({ n: scored.length, max, angles: angles.map((a) => Math.round(a / D)), fine: (p) => rectScore(F, ...p, T20, BAND3, true) });
  const thr = 0.5 * max;
  const kept = scored.filter((x) => x[0] >= thr).sort((x, y) => y[0] - x[0]);
  scored.length = 0;
  scored.push(...kept);
  // propuestas distintas: la mejor y otras en otro sitio; entre las buenas, se prefiere la más grande
  const good = scored.filter((x) => x[0] >= 0.62 * max).sort((a, b) => b[1][2] - a[1][2] || b[0] - a[0]);
  const starts = [];
  const same = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.25 * Math.max(p[2], q[2]) && Math.abs(p[2] / q[2] - 1) < 0.2;
  // 1ª: la más grande de las buenas (el borde de la carta, no su ilustración); luego, las de mejor puntuación
  for (const list of [good.slice(0, 1), scored.slice(0, 400), good.slice(0, 60)]) {
    for (const [, p] of list) {
      if (starts.length >= 4) break;
      if (starts.some((q) => same(p, q))) continue;
      starts.push(p);
    }
  }
  const out = starts.map((p0) => {
    let top = [p0];
    let best = null;
    for (const [dp, dhf, da] of [[0.03, 0.04, 3], [0.012, 0.015, 1.2], [0.005, 0.006, 0.5]]) {
      const cs = [];
      for (const [cx, cy, h, ang] of top) {
        const d = dp * h;
        for (let ax = -1; ax <= 1; ax++) for (let ay = -1; ay <= 1; ay++) for (let ah = -1; ah <= 1; ah++) for (let aa = -1; aa <= 1; aa++) {
          cs.push([cx + ax * d, cy + ay * d, h * (1 + ah * dhf), ang + aa * da * D]);
        }
      }
      const r = cs.map((p) => [rectScore(F, ...p, T20, BAND3, true), p]).sort((a, b) => b[0] - a[0]);
      top = r.slice(0, 3).map((x) => x[1]);
      best = r[0];
    }
    const [cx, cy, h, ang] = best[1];
    return { cx, cy, h, ang, score: best[0] };
  });
  // con pista: si la carta ya no está ahí, búsqueda completa
  if (hint && hint.score && (!out[0] || out[0].score < 0.55 * hint.score)) return findCards(g, W, H, null, { maxAng });
  return out;
}

// ------------------------------------------------------------- huella

/** Huella a partir del interior normalizado de la carta (gris NW×NH). */
export function hashFromInner(gray, NWg = NW, NHg = NH) {
  const bw = NWg / GW;
  const bh = NHg / GH;
  const cell = new Float32Array(GW * GH);
  for (let gyi = 0; gyi < GH; gyi++) {
    for (let gxi = 0; gxi < GW; gxi++) {
      let s = 0;
      for (let y = gyi * bh; y < (gyi + 1) * bh; y++) for (let x = gxi * bw; x < (gxi + 1) * bw; x++) s += gray[y * NWg + x];
      cell[gyi * GW + gxi] = s;
    }
  }
  // Paso alto: a cada zona le restamos la media de su entorno 3x3. Así los cambios
  // suaves de luz (reflejos de la funda, sombras, luz amarilla) no cambian la huella.
  const hp = new Float32Array(GW * GH);
  for (let y = 0; y < GH; y++) {
    for (let x = 0; x < GW; x++) {
      let s = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = Math.min(GH - 1, Math.max(0, y + dy));
        for (let dx = -1; dx <= 1; dx++) s += cell[yy * GW + Math.min(GW - 1, Math.max(0, x + dx))];
      }
      hp[y * GW + x] = cell[y * GW + x] - s / 9;
    }
  }
  // Dos huellas: [0..10] clásica (tolera mejor un encuadre imperfecto) y
  // [11..21] de paso alto (tolera la luz). Se usan juntas.
  const out = new Uint32Array(2 * WORDS);
  [cell, hp].forEach((src, k) => {
    let b = 0;
    for (let y = 0; y < GH; y++) {
      for (let x = 0; x < GW - 1; x++, b++) {
        if (src[y * GW + x + 1] > src[y * GW + x]) out[k * WORDS + (b >> 5)] |= 1 << (b & 31);
      }
    }
  });
  return out;
}

/**
 * Endereza la carta localizada (en coordenadas de `source`) y devuelve su
 * interior en gris NW×NH. dx, dy, ds: pequeños desplazamientos (fracción) para tolerar errores.
 */
export function innerGray(source, cx, cy, h, ang, dx = 0, dy = 0, ds = 1, ax = 1) {
  if (source && source.g) return innerGraySampled(source, cx, cy, h, ang, dx, dy, ds, ax);
  const w = h * ASPECT * ax;
  const c = document.createElement('canvas');
  c.width = NW;
  c.height = NH;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  // del lienzo (interior normalizado) a la imagen: centro → rotación → escala
  const iw = (INNER[2] - INNER[0]) * w * ds;
  const ih = (INNER[3] - INNER[1]) * h * ds;
  const ox = ((INNER[0] + INNER[2]) / 2 - 0.5) * w + dx * w;
  const oy = ((INNER[1] + INNER[3]) / 2 - 0.5) * h + dy * h;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.translate(NW / 2, NH / 2);
  ctx.scale(NW / iw, NH / ih);
  ctx.translate(-ox, -oy);
  ctx.rotate(-ang);
  ctx.translate(-cx, -cy);
  ctx.drawImage(source, 0, 0);
  const d = ctx.getImageData(0, 0, NW, NH).data;
  const g = new Float32Array(NW * NH);
  for (let i = 0; i < g.length; i++) g[i] = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;
  return g;
}

/**
 * Igual que innerGray pero muestreando a mano una imagen en gris { g, W, H }
 * (sin canvas: sirve dentro de un Web Worker y es más rápido). 2x2 muestras por píxel.
 */
function half(g, W, H) {
  const W2 = W >> 1;
  const H2 = H >> 1;
  const out = new Float32Array(W2 * H2);
  for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) {
    const i = 2 * y * W + 2 * x;
    out[y * W2 + x] = (g[i] + g[i + 1] + g[i + W] + g[i + W + 1]) / 4;
  }
  return { g: out, W: W2, H: H2 };
}

const SS = 1;
// densidad del muestreo propio: 8x8 muestras por zona de la huella (128x176)
export const SW = 128;
export const SH = 176;
export function innerGraySampled(src0, cx, cy, h, ang, dx = 0, dy = 0, ds = 1, ax = 1, sh = 0) {
  // pirámide: muestreamos del nivel en el que la carta mide entre 1 y 2 veces la huella
  // (si no, el muestreo simple «pierde» detalle de forma irregular)
  let src = src0;
  let f = 1;
  const need = ((INNER[3] - INNER[1]) * h * ds) / SH;
  src0.levels ||= [src0];
  let li = 0;
  while (need / f >= 2 && src.W >= 64) {
    li++;
    if (!src0.levels[li]) src0.levels[li] = half(src0.levels[li - 1].g, src0.levels[li - 1].W, src0.levels[li - 1].H);
    src = src0.levels[li];
    f *= 2;
  }
  if (f > 1) { cx /= f; cy /= f; h /= f; }
  const { g, W, H } = src;
  const w = h * ASPECT * ax;
  const iw = (INNER[2] - INNER[0]) * w * ds;
  const ih = (INNER[3] - INNER[1]) * h * ds;
  const ox = ((INNER[0] + INNER[2]) / 2 - 0.5) * w + dx * w;
  const oy = ((INNER[1] + INNER[3]) / 2 - 0.5) * h + dy * h;
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const out = new Float32Array(SW * SH);
  const su = iw / SW;
  const sv = ih / SH;
  for (let v = 0; v < SH; v++) {
    for (let u = 0; u < SW; u++) {
      let acc = 0;
      for (let k = 0; k < SS * SS; k++) {
        // posición en la carta (centrada) → rotación → imagen (SS×SS muestras por píxel)
        const py = ((v + (1 + 2 * Math.floor(k / SS)) / (2 * SS)) * sv) - ih / 2 + oy;
        // sh: lados inclinados (carta vista en ángulo, a un lado de la imagen)
        const px = ((u + (1 + 2 * (k % SS)) / (2 * SS)) * su) - iw / 2 + ox + sh * py;
        // (coordenadas de imagen: el centro del píxel i está en i + 0,5)
        acc += bil(g, W, H, cx + px * c - py * s - 0.5, cy + px * s + py * c - 0.5);
      }
      out[v * SW + u] = acc / (SS * SS);
    }
  }
  return out;
}

/** RGBA (ImageData) → gris. */
export function grayFromRGBA(data, W, H) {
  const g = new Float32Array(W * H);
  for (let i = 0; i < g.length; i++) g[i] = data[i * 4] * 0.299 + data[i * 4 + 1] * 0.587 + data[i * 4 + 2] * 0.114;
  return g;
}

/** Reduce una imagen en gris a `H2` de alto promediando por áreas. */
export function downscaleGray(g, W, H, H2) {
  const k = H / H2;
  const W2 = Math.max(8, Math.round(W / k));
  const out = new Float32Array(W2 * H2);
  for (let y = 0; y < H2; y++) {
    const y0 = Math.floor(y * k);
    const y1 = Math.max(y0 + 1, Math.floor((y + 1) * k));
    for (let x = 0; x < W2; x++) {
      const x0 = Math.floor(x * k);
      const x1 = Math.max(x0 + 1, Math.min(W, Math.floor((x + 1) * k)));
      let sum = 0;
      for (let yy = y0; yy < y1 && yy < H; yy++) for (let xx = x0; xx < x1; xx++) sum += g[yy * W + xx];
      out[y * W2 + x] = sum / ((Math.min(y1, H) - y0) * (x1 - x0));
    }
  }
  return { g: out, W: W2, H: H2 };
}

// --------------------------------------------------------------- búsqueda

const POP = new Uint8Array(65536);
for (let i = 1; i < 65536; i++) POP[i] = POP[i >> 1] + (i & 1);
const pop32 = (v) => POP[v & 0xffff] + POP[v >>> 16];

export const STRIDE = 2 * WORDS;

/**
 * Las k entradas más parecidas a la huella q (distancia de Hamming).
 * mode 'base': sólo la huella clásica (0..330); 'sum': las dos sumadas (0..660).
 * db: { hashes: Uint32Array (N×STRIDE), n }.
 */
export function nearest(db, q, k = 8, mode = 'sum') {
  const { hashes, n } = db;
  const words = mode === 'base' ? WORDS : STRIDE;
  const best = [];
  let worst = Infinity;
  for (let i = 0, o = 0; i < n; i++, o += STRIDE) {
    let d = 0;
    for (let w = 0; w < words; w++) {
      d += pop32(hashes[o + w] ^ q[w]);
      if (d >= worst) break;
    }
    if (d < worst || best.length < k) {
      best.push([d, i]);
      best.sort((a, b) => a[0] - b[0]);
      if (best.length > k) best.pop();
      worst = best.length === k ? best[k - 1][0] : Infinity;
    }
  }
  return best;
}

// ------------------------------------------------------- base de huellas

let hashDb = null;
let hashLoading = null;

const hex = (bytes, o) => {
  let s = '';
  for (let i = 0; i < 16; i++) s += bytes[o + i].toString(16).padStart(2, '0');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
};

/** Carga public/cardhash.bin (una vez). */
export function loadCardHash() {
  if (hashDb) return Promise.resolve(hashDb);
  hashLoading ||= (async () => {
    const res = await fetch(new URL('./cardhash.bin', document.baseURI).href);
    if (!res.ok) throw new Error('sin cardhash.bin');
    const buf = await res.arrayBuffer();
    hashDb = parseCardHash(buf);
    return hashDb;
  })();
  hashLoading.catch(() => { hashLoading = null; });
  return hashLoading;
}

export function parseCardHash(buf) {
  const dv = new DataView(buf);
  const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (magic !== 'MVH2') throw new Error('cardhash.bin no válido');
  const n = dv.getUint32(4, true);
  const words = dv.getUint32(8, true);
  const nor = dv.getUint32(12, true);
  if (words !== WORDS) throw new Error('cardhash.bin de otra versión');
  let o = 16;
  const hashes = new Uint32Array(buf.slice(o, o + n * 2 * words * 4));
  o += n * 2 * words * 4;
  const oracleIdx = new Uint16Array(buf.slice(o, o + n * 2));
  o += n * 2;
  const imageIds = new Uint8Array(buf, o, n * 16);
  o += n * 16;
  const flags = new Uint8Array(buf, o, n);
  o += n;
  const oracles = new Uint8Array(buf, o, nor * 16);
  return {
    n, hashes, oracleIdx, flags,
    oracle: (i) => hex(oracles, oracleIdx[i] * 16),
    image: (i) => hex(imageIds, i * 16),
    back: (i) => !!(flags[i] & 1),
    spanish: (i) => !!(flags[i] & 2),
    fullArt: (i) => !!(flags[i] & 4),
  };
}

export const cardHashReady = () => !!hashDb;

// Hipótesis de encuadre. El localizador suele quedarse con el marco interior de
// la carta (dentro del borde negro): ~10 % más pequeño y algo más arriba, porque
// el borde de abajo es más grueso. [escala, desplazamiento x (fracción del ancho), y (del alto)]
const HYP = [
  [1.0, 0, 0],
  [1.11, 0, 0.025],
  [1.08, 0, 0.018],
  [1.145, 0, 0.032],
  [1.04, 0, 0.008],
  [0.95, 0, 0], // con funda: el borde exterior es algo mayor que la carta
  [0.925, 0, 0],
  [0.97, 0, 0],
  // marcos antiguos (borde negro grueso y marco biselado): lo encontrado puede ser
  // sólo el bloque interior de la carta
  [1.22, 0, 0.03],
  [1.32, 0, 0.035],
  [1.45, 0, 0.04],
];

const hashAt = (source, p) => (source && source.g
  ? hashFromInner(innerGraySampled(source, p[0], p[1], p[2], p[3], 0, 0, 1, p[4] ?? 1, p[5] || 0), SW, SH)
  : hashFromInner(innerGray(source, p[0], p[1], p[2], p[3], 0, 0, 1, p[4] ?? 1)));

function hamming(db, i, q, words = WORDS) {
  let d = 0;
  const o = i * STRIDE;
  for (let w = 0; w < words; w++) d += pop32(db.hashes[o + w] ^ q[w]);
  return d;
}

/**
 * Identifica la carta de una imagen ya localizada.
 * source: vídeo o canvas; loc (o loc.alts) en píxeles de source: { cx, cy, h, ang }.
 * 1) busca en toda la base con 3 tamaños; 2) ajusta el encuadre (giro, tamaño,
 * posición) para que la huella encaje mejor con las candidatas; 3) búsqueda final.
 * Devuelve { i, d, d2, margin, oracle, loc } o null.
 */
export function identify(source, loc, db = hashDb, { refine = true, altFrom = 0, altCount = 99 } = {}) {
  if (!db) return null;
  const starts = [loc, ...(loc.alts || []).slice(altFrom, altFrom + altCount)];
  let bestRun = null;
  for (const st of starts) {
    // si ya hay una coincidencia clara, no hace falta probar más propuestas
    if (bestRun && bestRun.d <= 60) break;
    const short = new Map();
    let bestP = null;
    let bestD = Infinity;
    const c0 = Math.cos(st.ang);
    const s0 = Math.sin(st.ang);
    for (let hi = 0; hi < HYP.length; hi++) {
      // con las dos primeras hipótesis suele bastar
      if (hi >= 2 && bestD <= 45) break;
      const [ds, ex, ey] = HYP[hi];
      const h = st.h * ds;
      const w = h * ASPECT;
      const p = [st.cx + ex * w * c0 - ey * h * s0, st.cy + ex * w * s0 + ey * h * c0, h, st.ang, 1, 0];
      const q = hashAt(source, p);
      for (const [d, i] of nearest(db, q, 12, 'base')) {
        if (!short.has(i)) short.set(i, true);
        if (d < bestD) { bestD = d; bestP = p; }
      }
    }
    // carta vista en ángulo: lados inclinados (sólo si lo normal no ha dado algo claro)
    if (bestD > 70 && source && source.g) {
      for (const shv of [-0.14, 0.14, -0.26, 0.26]) {
        for (const [ds, ex, ey] of HYP.slice(0, 2)) {
          const h = st.h * ds;
          const w = h * ASPECT;
          const p = [st.cx + ex * w * c0 - ey * h * s0, st.cy + ex * w * s0 + ey * h * c0, h, st.ang, 1, shv];
          for (const [d, i] of nearest(db, hashAt(source, p), 12, 'base')) {
            if (!short.has(i)) short.set(i, true);
            if (d < bestD) { bestD = d; bestP = p; }
          }
        }
      }
    }
    const cand = [...short.keys()];
    const score = (p) => {
      const q = hashAt(source, p);
      let m = Infinity;
      for (const i of cand) { const d = hamming(db, i, q); if (d < m) m = d; }
      return m;
    };
    let p = bestP;
    let d = bestD;
    if (refine) {
      // descenso por coordenadas con pasos cada vez más finos
      for (const k of [1, 0.5, 0.25]) {
        let improved = true;
        let guard = 0;
        while (improved && guard++ < 4) {
          improved = false;
          const w = p[2] * ASPECT;
          const steps = [
            [0.012 * w * k, 0, 0, 0], [-0.012 * w * k, 0, 0, 0],
            [0, 0.012 * p[2] * k, 0, 0], [0, -0.012 * p[2] * k, 0, 0],
            [0, 0, 0.02 * p[2] * k, 0], [0, 0, -0.02 * p[2] * k, 0],
            [0, 0, 0, 0.035 * k], [0, 0, 0, -0.035 * k],
            [0, 0, 0, 0, 0, 0.05 * k], [0, 0, 0, 0, 0, -0.05 * k], // lados inclinados
          ];
          for (const st2 of steps) {
            const p2 = [p[0] + st2[0], p[1] + st2[1], p[2] + st2[2], p[3] + st2[3], p[4] + (st2[4] || 0), (p[5] || 0) + (st2[5] || 0)];
            if (Math.abs(p2[4] - 1) > 0.08 || Math.abs(p2[5]) > 0.4) continue;
            // sin alejarse demasiado del punto de partida (evita «derivar» hacia otra cosa)
            if (Math.hypot(p2[0] - bestP[0], p2[1] - bestP[1]) > 0.08 * bestP[2] || Math.abs(p2[2] / bestP[2] - 1) > 0.12 || Math.abs(p2[3] - bestP[3]) > 0.1) continue;
            const d2 = score(p2);
            if (d2 < d) { d = d2; p = p2; improved = true; }
          }
        }
      }
    }
    if (!bestRun || d < bestRun.d) bestRun = { d, p };
  }
  // búsqueda final en toda la base con el mejor encuadre y las dos huellas
  const q = hashAt(source, bestRun.p);
  const list = nearest(db, q, 24, 'sum');
  const [d, i] = list[0];
  const o = db.oracleIdx[i];
  const other = list.find(([, j]) => db.oracleIdx[j] !== o);
  const d2 = other ? other[0] : 2 * BITS;
  const [cx, cy, h, ang, ax, sh] = bestRun.p;
  return { i, d, d2, margin: d2 - d, oracle: db.oracle(i), loc: { cx, cy, h, ang, ax, sh } };
}

// Encuadres a probar alrededor de un rectángulo encontrado sin recuadro: el buscador
// suele quedarse con el marco interior (≈ 10 % más pequeño y algo más arriba).
// [escala, desplazamiento y (fracción del alto), desplazamiento x]
const QHYP = [[1.11, 0.025, 0], [1.0, 0, 0], [1.2, 0.03, 0], [1.06, 0.012, 0]];

/**
 * Reconocimiento rápido (modo sin recuadro): parte de los rectángulos que ha
 * encontrado findCards (en píxeles de source) y prueba pocos encuadres, con un
 * ajuste fino corto. Unas 3 veces más rápido que identify().
 * flip: prueba también la carta del revés.
 */
export function identifyQuick(source, locs, db = hashDb, { flip = false, exact = false } = {}) {
  if (!db || !locs.length) return null;
  const short = new Set();
  let bestP = null;
  let bestD = Infinity;
  const tryP = (p) => {
    for (const [d, i] of nearest(db, hashAt(source, p), 8, 'base')) {
      short.add(i);
      if (d < bestD) { bestD = d; bestP = p; }
    }
  };
  const at = (L, ds, ey, ex, a) => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    const h = L.h * ds;
    const wx = ex * h;
    return [L.cx + wx * c - ey * h * s, L.cy + wx * s + ey * h * c, h, a, 1, 0];
  };
  for (const L of locs) {
    for (const fl of flip ? [0, Math.PI] : [0]) {
      for (const [ds, ey, ex] of exact ? [[1, 0, 0]] : QHYP) {
        tryP(at(L, ds, ey, ex, L.ang + fl));
        if (bestD <= 60) break;
      }
      if (bestD <= 60) break;
    }
    if (bestD <= 60) break;
  }
  // sin nada claro: el giro encontrado puede estar algo desviado
  if (bestD > 75) {
    const b = bestP;
    for (const da of [0.045, -0.045]) tryP([b[0], b[1], b[2], b[3] + da, 1, 0]);
  }
  const cand = [...short];
  const score = (p) => {
    const q = hashAt(source, p);
    let m = Infinity;
    for (const i of cand) { const d = hamming(db, i, q); if (d < m) m = d; }
    return m;
  };
  let p = bestP;
  let d = bestD;
  for (const k of [1, 0.5]) {
    let improved = true;
    let guard = 0;
    while (improved && guard++ < 3 && d > 70) {
      improved = false;
      const w = p[2] * ASPECT;
      const steps = [
        [0.015 * w * k, 0, 0, 0], [-0.015 * w * k, 0, 0, 0],
        [0, 0.015 * p[2] * k, 0, 0], [0, -0.015 * p[2] * k, 0, 0],
        [0, 0, 0.025 * p[2] * k, 0], [0, 0, -0.025 * p[2] * k, 0],
        [0, 0, 0, 0.03 * k], [0, 0, 0, -0.03 * k],
      ];
      for (const st of steps) {
        const p2 = [p[0] + st[0], p[1] + st[1], p[2] + st[2], p[3] + st[3], 1, 0];
        const d2 = score(p2);
        if (d2 < d) { d = d2; p = p2; improved = true; }
      }
    }
  }
  const list = nearest(db, hashAt(source, p), 24, 'sum');
  const [d0, i] = list[0];
  const o = db.oracleIdx[i];
  const other = list.find(([, j]) => db.oracleIdx[j] !== o);
  const d2 = other ? other[0] : 2 * BITS;
  const [cx, cy, h, ang] = p;
  return { i, d: d0, d2, margin: d2 - d0, oracle: db.oracle(i), loc: { cx, cy, h, ang, ax: 1, sh: 0 } };
}

try {
  if (localStorage.getItem('mtgvr-debug')) window.__rec = { locateCard, identify, loadCardHash, hashFromInner, innerGray, nearest, enclosedRatio, processFrame };
} catch { /* */ }

/**
 * ¿Hay un rectángulo de carta claro alrededor de `loc` (en píxeles de g)?
 * Si lo hay, lo encontrado podría ser sólo la ilustración de otra carta.
 * Devuelve la puntuación del mejor rectángulo mayor dividida por la de `loc`.
 */
export function enclosedRatio(g, W, H, loc) {
  const { gx, gy } = sobel(g, W, H);
  const gm = new Float32Array(W * H);
  for (let i = 0; i < gm.length; i++) gm[i] = Math.hypot(gx[i], gy[i]);
  const F = { gx, gy, gm, W, H };
  const own = rectScore(F, loc.cx, loc.cy, loc.h, loc.ang);
  let best = 0;
  const c = Math.cos(loc.ang);
  const s = Math.sin(loc.ang);
  for (const sc of [1.2, 1.3, 1.4, 1.5, 1.6]) {
    for (const ey of [-0.06, -0.03, 0, 0.03, 0.06]) {
      for (const ex of [-0.04, 0, 0.04]) {
        const h = loc.h * sc;
        const cx = loc.cx + ex * h * c - ey * h * s;
        const cy = loc.cy + ex * h * s + ey * h * c;
        best = Math.max(best, rectScore(F, cx, cy, h, loc.ang));
      }
    }
  }
  return own > 0 ? best / own : 0;
}

/**
 * Todo el reconocimiento de un fotograma (sirve en el Web Worker y, si no hay
 * worker, en el hilo principal). rgba: píxeles del recorte de la zona (w×h).
 * opts: { gh (alto para localizar), hint, altFrom, altCount, encAbove }.
 * Devuelve { res, loc, k, enclosed } — res.loc en píxeles del recorte; loc y
 * hint en píxeles de la imagen pequeña (k: de la pequeña al recorte).
 */
/**
 * En una carta de arte completo (tierras básicas sobre todo) la ilustración parece una
 * carta más pequeña y el localizador a veces se queda con ella. Si la huella no encaja,
 * se prueba también un encuadre algo mayor alrededor (como la carta entera) y se
 * queda el mejor.
 */
const GROW_ABOVE = 150;
// [escala, desplazamiento vertical (en altos de carta)]: algo mayor y un poco movido
// [escala, desplazamiento vertical (en altos de carta), giro (rad)]
const GROW = [[1, 0.045, 0], [1.15, 0.03, 0], [1, -0.045, 0], [1.07, 0.02, 0], [1.25, 0.04, 0], [1, 0, 0.05],
  [1.07, -0.02, 0], [1.15, 0, 0], [1, 0, -0.05], [1.25, 0.01, 0], [0.94, 0, 0], [1.15, 0, 0.05],
  // sin borde (planeswalkers, cartas «borderless»): el localizador se pasa de grande o de giro
  [0.94, 0, -0.09], [0.9, 0.01, 0], [0.94, 0, 0.09], [0.86, 0, 0], [0.94, -0.02, -0.05], [0.94, 0.02, 0.05]];
// cada fotograma prueba sólo unos pocos encuadres de la lista (van rotando): así no se
// frena la cámara y en pocas lecturas se han probado todos
let growTurn = 0;
const GROW_PER_FRAME = 3;
function growRetry(res, run) {
  if (!res || !res.loc || res.d <= GROW_ABOVE) return res;
  const { cx, cy, h, ang } = res.loc;
  let best = res;
  for (let j = 0; j < GROW_PER_FRAME; j++) {
    const [sc, dy, da] = GROW[(growTurn++) % GROW.length];
    const r = run({ cx: cx - Math.sin(ang) * dy * h, cy: cy + Math.cos(ang) * dy * h, h: h * sc, ang: ang + da });
    if (r && r.d < best.d) best = r;
    if (best.d <= 110) break;
  }
  return best;
}

/** Distancia entre las huellas de dos entradas de la base (misma ilustración: pequeña). */
export function entryDistance(db, a, b) {
  let d = 0;
  for (let w = 0, oa = a * STRIDE, ob = b * STRIDE; w < WORDS; w++) d += pop32(db.hashes[oa + w] ^ db.hashes[ob + w]);
  return d;
}
// Por debajo de esto dos entradas son la misma ilustración (inglés/español: p99 = 82; ilustraciones
// distintas de un Bosque: sólo un 5 % baja de 96). P. ej. la impresión inglesa y la
// española, u otro marco); por encima, ilustraciones distintas de la misma carta (tierras básicas).
export const SAME_ART = 100;

function markSameArt(out, opts, db) {
  const r = out && out.res;
  if (r && opts.acceptedI != null && r.i != null && opts.acceptedI < db.n) r.sameArt = entryDistance(db, opts.acceptedI, r.i) < SAME_ART;
  return out;
}

export function processFrame(rgba, w, h, opts, db = hashDb) {
  return markSameArt(processFrame0(rgba, w, h, opts, db), opts, db);
}

function processFrame0(rgba, w, h, opts, db = hashDb) {
  const T0 = Date.now();
  let full = { g: grayFromRGBA(rgba, w, h), W: w, H: h };
  // Mesa en perspectiva: enderezamos la zona (cuadrilátero → rectángulo) antes de nada.
  let hq = null;
  let found = null;
  if (opts.find) {
    // Sin recuadro: se busca la carta en toda la imagen y se reconoce directamente
    // en la imagen a resolución completa (sin enderezar ni volver a localizar).
    // siguiendo una carta ya reconocida: se parte de su encuadre exacto (mucho más rápido)
    if (opts.track) {
      const res = identifyQuick(full, [opts.track], db, { exact: true });
      if (res && res.d <= 200) {
        res.image = db.image(res.i);
        res.back = db.back(res.i);
        res.spanish = db.spanish(res.i);
        res.fullArt = db.fullArt(res.i);
        return { dbg: null, res, loc: null, k: 1, enclosed: 0, hq: null, found: { ...res.loc, n: 1 }, times: [0, 0, Date.now() - T0] };
      }
    }
    const s0 = downscaleGray(full.g, w, h, 240);
    const kk = h / s0.H;
    const fh = opts.findHint ? { cx: opts.findHint.cx / kk - 0.5, cy: opts.findHint.cy / kk - 0.5, h: opts.findHint.h / kk, ang: opts.findHint.ang, score: opts.findHint.score } : null;
    const list = findCards(s0.g, s0.W, s0.H, fh, { maxAng: opts.maxAng ?? 90 });
    const T1 = Date.now();
    if (!list.length) return { res: null, loc: null, k: 1, enclosed: 0, hq: null, found: null, times: [T1 - T0, 0, 0] };
    const toFull = (f) => ({ cx: (f.cx + 0.5) * kk, cy: (f.cy + 0.5) * kk, h: f.h * kk, ang: f.ang, score: f.score });
    const locs = list.slice(0, opts.findN || 2).map(toFull);
    const res = growRetry(identifyQuick(full, locs, db, { flip: !!opts.flip }), (l) => identifyQuick(full, [l], db, { exact: true }));
    if (res) {
      res.image = db.image(res.i);
      res.back = db.back(res.i);
      res.spanish = db.spanish(res.i);
      res.fullArt = db.fullArt(res.i);
    }
    // el rectángulo que se sigue en la próxima lectura: el del encuadre reconocido
    const best = res ? locs.reduce((a, l) => (Math.hypot(l.cx - res.loc.cx, l.cy - res.loc.cy) < Math.hypot(a.cx - res.loc.cx, a.cy - res.loc.cy) ? l : a)) : locs[0];
    found = { ...best, n: list.length };
    const T3 = Date.now();
    return { dbg: null, res, loc: null, k: 1, enclosed: 0, hq: null, found, times: [T1 - T0, 0, T3 - T1] };
  }
  if (opts.quad) {
    const q = opts.quad;
    const side = (a, b) => Math.hypot(q[a][0] - q[b][0], q[a][1] - q[b][1]);
    const Ho = Math.round(Math.max(160, Math.min(560, (side(0, 3) + side(1, 2)) / 2)));
    const Wo = Math.max(16, Math.round(Ho * (opts.aspect || 63 / 88)));
    hq = rectToQuad(Wo, Ho, q);
    const out = new Float32Array(Wo * Ho);
    for (let y = 0; y < Ho; y++) {
      for (let x = 0; x < Wo; x++) {
        const [u, v] = applyH(hq, x + 0.5, y + 0.5);
        out[y * Wo + x] = bil(full.g, w, h, u - 0.5, v - 0.5);
      }
    }
    full = { g: out, W: Wo, H: Ho };
    w = Wo;
    h = Ho;
  }
  const dbg = opts.debug ? { g: Array.from(full.g.filter((_, i) => (i % w) % 2 === 0 && Math.floor(i / w) % 2 === 0)).map(Math.round), w: Math.ceil(w / 2), h: Math.ceil(h / 2) } : null;
  const small = downscaleGray(full.g, w, h, opts.gh || 200);
  // suavizado ligero (como el reescalado de calidad del navegador, con el que se ajustó el localizador)
  {
    const { g, W, H } = small;
    const t = new Float32Array(g.length);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const xm = Math.max(0, x - 1), xp = Math.min(W - 1, x + 1);
      t[y * W + x] = (g[y * W + xm] + 2 * g[y * W + x] + g[y * W + xp]) / 4;
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const ym = Math.max(0, y - 1), yp = Math.min(H - 1, y + 1);
      g[y * W + x] = (t[ym * W + x] + 2 * t[y * W + x] + t[yp * W + x]) / 4;
    }
  }
  const k = h / small.H;
  const T1 = Date.now();
  // sin recuadro ya sabemos dónde está: centrada y derecha en el recorte (búsqueda local, rápida)
  const findHint = found && !opts.hint ? { cx: small.W / 2 - 0.5, cy: small.H / 2 - 0.5, h: small.H / 1.44, ang: 0 } : null;
  let loc = locateCard(small.g, small.W, small.H, opts.hint || findHint);
  if (opts.hint && loc.score < opts.hint.score * 0.6) loc = locateCard(small.g, small.W, small.H, null);
  const T2 = Date.now();
  // el localizador usa centros de píxel en enteros; la imagen, en i + 0,5
  const toFull = (l) => ({ cx: (l.cx + 0.5) * k, cy: (l.cy + 0.5) * k, h: l.h * k, ang: l.ang });
  const alts = (loc.alts || []).map(toFull);
  // sin recuadro la carta puede estar del revés: también se prueba girada 180°
  if (opts.find) alts.unshift({ ...toFull(loc), ang: loc.ang + Math.PI });
  const res = growRetry(
    identify(full, { ...toFull(loc), alts }, db, { altFrom: opts.find ? 0 : (opts.altFrom || 0), altCount: opts.find ? 3 : (opts.altCount ?? 99) }),
    (l) => identifyQuick(full, [l], db, { exact: true }),
  );
  let enclosed = 0;
  if (res) {
    res.image = db.image(res.i);
    res.back = db.back(res.i);
    res.spanish = db.spanish(res.i);
    res.fullArt = db.fullArt(res.i);
    // sólo una carta de arte completo puede confundirse con la ilustración de otra carta
    if (res.fullArt && res.loc && res.d > (opts.encAbove ?? Infinity)) {
      enclosed = enclosedRatio(small.g, small.W, small.H, { cx: res.loc.cx / k - 0.5, cy: res.loc.cy / k - 0.5, h: res.loc.h / k, ang: res.loc.ang });
    }
  }
  const T3 = Date.now();
  return { dbg, res, loc: { cx: loc.cx, cy: loc.cy, h: loc.h, ang: loc.ang, score: loc.score }, k, enclosed, hq, found, times: [T1 - T0, T2 - T1, T3 - T2] };
}
