import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TablePose, cardHomography, focalFromH, poseFromH, worldToCam, project, pixelToTable, defaultFocal, CARD_W, CARD_H } from '../src/arpose.js';

// Cámara sintética: mira la mesa inclinada `tiltDeg` desde `dist` mm, focal f.
function camera(tiltDeg, dist, f) {
  const a = tiltDeg * Math.PI / 180;
  // ejes de la mesa en la cámara: x a la derecha; y (hacia el jugador) gira con la inclinación
  const ex = [1, 0, 0];
  const ey = [0, Math.cos(a), -Math.sin(a)];
  const center = [0, 0, dist];
  const toCam = (x, y) => [center[0] + ex[0] * x + ey[0] * y, center[1] + ex[1] * x + ey[1] * y, center[2] + ex[2] * x + ey[2] * y];
  const px = (x, y) => { const c = toCam(x, y); return [f * c[0] / c[2], f * c[1] / c[2]]; };
  return { toCam, px };
}
const cardQuad = (cam, cx, cy, rot = 0) => {
  const c = Math.cos(rot), s = Math.sin(rot);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => { const x = sx * CARD_W / 2, y = sy * CARD_H / 2; return cam.px(cx + x * c - y * s, cy + x * s + y * c); });
};

test('focal y distancia salen de una carta vista en perspectiva', () => {
  const f = 1100;
  const cam = camera(40, 450, f);
  const H = cardHomography(cardQuad(cam, 20, -30, 0.3));
  const fz = focalFromH(H);
  assert.ok(Math.abs(fz - f) / f < 0.02, `focal ${fz}`);
  const pose = poseFromH(H, fz);
  const dist = Math.hypot(...pose.t);
  assert.ok(Math.abs(dist - Math.hypot(...cam.toCam(20, -30))) < 3, `dist ${dist}`);
  // la normal de la mesa apunta hacia la cámara y se inclina 40°
  const ang = Math.acos(-pose.n[2]) * 180 / Math.PI;
  assert.ok(Math.abs(ang - 40) < 1.5, `ángulo ${ang}`);
});

test('de frente no se puede saber la focal (y no se inventa)', () => {
  const cam = camera(0, 400, 1000);
  assert.equal(focalFromH(cardHomography(cardQuad(cam, 0, 0))), null);
});

test('el mundo no se mueve al mover la carta, y proyecta bien', () => {
  const f = 1000;
  const cam = camera(35, 500, f);
  const tp = new TablePose({ frameW: 1280, frameH: 720, focal: f });
  tp.focals = [f, f, f];
  assert.ok(tp.observe(cardQuad(cam, 0, 0)));
  const w1 = JSON.stringify(tp.world.O.map((x) => Math.round(x)));
  assert.ok(tp.observe(cardQuad(cam, 120, 60, 1.1)));
  assert.equal(JSON.stringify(tp.world.O.map((x) => Math.round(x))), w1);
  // un punto de la mesa: mundo → píxel → mundo
  const P = [80, 0, -40];
  const uv = project(tp.focal, worldToCam(tp.world, P));
  const back = pixelToTable(tp.world, tp.focal, uv[0], uv[1], 0);
  assert.ok(Math.hypot(back[0] - P[0], back[1], back[2] - P[2]) < 0.5);
  // 30 mm por encima de la mesa
  const up = project(tp.focal, worldToCam(tp.world, [80, 30, -40]));
  const backUp = pixelToTable(tp.world, tp.focal, up[0], up[1], 30);
  assert.ok(Math.hypot(backUp[0] - 80, backUp[2] + 40) < 0.5);
  // las cartas vistas quedan apuntadas (para no poner nada encima)
  assert.equal(tp.cards.length, 2);
});

test('se calibra sola la focal con varias cartas y salta si se mueve el móvil', () => {
  const f = 1250;
  const tp = new TablePose({ frameW: 1280, frameH: 720 });
  const def = defaultFocal(1280, 720);
  const cam = camera(45, 420, f);
  for (let i = 0; i < 6; i++) tp.observe(cardQuad(cam, i * 15 - 40, i * 10 - 20, i * .4));
  assert.ok(Math.abs(tp.focal - f) / f < 0.03, `focal ${tp.focal} (por defecto ${def})`);
  const d1 = tp.d;
  const cam2 = camera(45, 800, f); // el móvil se ha alejado
  tp.observe(cardQuad(cam2, 0, 0));
  assert.ok(Math.abs(tp.d) > Math.abs(d1) * 1.5);
});

test('descarta poses absurdas', () => {
  const tp = new TablePose({ frameW: 1280, frameH: 720 });
  // una carta minúscula (estaría a decenas de metros)
  assert.equal(tp.observe([[0, 0], [1, 0], [1, 1.4], [0, 1.4]]), false);
});
