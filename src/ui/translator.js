// Traductor en la cámara: tapa el texto de la carta que estás enseñando con el
// mismo texto en otro idioma, pegado a la carta (sigue su posición, giro y
// perspectiva). Se activa en Ajustes → Pantalla o desde el escáner.

import { h, setText } from './dom.js';
import { pref, setPref, onPrefs } from '../settings.js';
import { cardByOracle } from '../carddb.js';
import { cardText, resolveLang, LANGS } from '../translate.js';
import { rectToQuad } from '../homography.js';

// Tamaño de la carta «de referencia» (px) y zonas de texto de un marco moderno (fracciones).
const CW = 630;
const CH = 880;
const ZONES = {
  name: [0.075, 0.042, 0.74, 0.058], // x, y, ancho, alto (deja ver el coste de maná)
  type: [0.075, 0.56, 0.76, 0.047], // (deja ver el símbolo de la edición)
  text: [0.08, 0.625, 0.84, 0.27],
};
const SYM = { W: '#f8f3d6', U: '#a9d7f2', B: '#bcb2ad', R: '#f4a58a', G: '#9fd3a8', C: '#d8d2cc' };

const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** Texto de reglas con los símbolos de maná ({T}, {2}, {G/U}…) dibujados como círculos. */
export function rulesHtml(text) {
  return esc(text)
    .split('\n')
    .map((line) => line.replace(/\{([^}]{1,5})\}/g, (_, s) => {
      const k = s.toUpperCase();
      const bg = SYM[k[0]] || '#d8d2cc';
      const label = k === 'T' ? '↷' : k === 'Q' ? '↶' : k.replace('/', '');
      return `<span class="tr-sym" style="background:${bg}">${label}</span>`;
    }))
    .map((l) => `<p>${l}</p>`)
    .join('');
}

/** Reduce la letra hasta que el texto quepa en su caja. */
function fit(el, max, min) {
  let fs = max;
  el.style.fontSize = fs + 'px';
  while (fs > min && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)) {
    fs -= 1;
    el.style.fontSize = fs + 'px';
  }
}

/** CSS matrix3d que lleva el rectángulo CW×CH a los 4 puntos (en px del contenedor). */
function matrix(quad) {
  const m = rectToQuad(CW, CH, quad);
  if (!m) return null;
  const [a, b, c, d, e, f, g, hh, i] = m;
  return `matrix3d(${a},${d},0,${g},${b},${e},0,${hh},0,0,1,0,${c},${f},0,${i})`;
}

export const translatorOn = () => !!pref('translate');
export const translatorLang = () => resolveLang(pref('translateLang'));

/**
 * Capa del traductor dentro de `screen` (encima de `video`).
 * update(o): el contorno que da el lector ({ pts en 0..1 del vídeo, oracle, state }) o null.
 */
export function createTranslator(screen, video) {
  const nameEl = h('div', { class: 'tr-zone tr-name' });
  const typeEl = h('div', { class: 'tr-zone tr-type' });
  const textEl = h('div', { class: 'tr-zone tr-text' });
  const badge = h('div', { class: 'tr-badge' });
  const el = h('div', { class: 'tr-card', style: { width: CW + 'px', height: CH + 'px' } }, nameEl, typeEl, textEl, badge);
  for (const [k, z] of [['name', nameEl], ['type', typeEl], ['text', textEl]]) {
    const [x, y, w, hgt] = ZONES[k];
    Object.assign(z.style, { left: x * CW + 'px', top: y * CH + 'px', width: w * CW + 'px', height: hgt * CH + 'px' });
  }
  screen.append(el);
  let key = null; // carta + idioma que se está mostrando
  let ready = false;
  let shownOracle = null; // última carta reconocida con seguridad
  let hideT = null;
  let req = 0;

  const hide = () => { el.classList.remove('show'); };
  const paint = async (oracle, lang) => {
    const k = oracle + '|' + lang;
    if (k === key) return;
    key = k;
    ready = false;
    el.classList.remove('ready');
    const card = cardByOracle(oracle);
    const my = ++req;
    const t = card ? await cardText(card, lang) : null;
    if (my !== req || !t) return;
    nameEl.textContent = t.name;
    typeEl.textContent = t.type;
    textEl.innerHTML = rulesHtml(t.text);
    setText(badge, `🌐 ${LANGS[t.lang] || t.lang}${t.fallback ? ' · sin traducción oficial' : ''}`);
    // medir con la capa visible pero transparente
    el.classList.add('measuring');
    fit(nameEl, 40, 18);
    fit(typeEl, 31, 14);
    fit(textEl, 34, 12);
    el.classList.remove('measuring');
    ready = true;
    el.classList.add('ready');
  };

  // Sólo se traduce la carta que estás enseñando: si deja de reconocerse con
  // seguridad, si se aleja (se ve mucho más pequeña que cuando la acercaste) o si el
  // lector deja de dar noticias, el texto se quita.
  const GRACE = 600; // ms que se aguanta sin una lectura segura (sin parpadeos)
  const SHRINK = 0.7; // más pequeña que esto (respecto a lo más cerca que estuvo) → apartada
  let lastSure = 0;
  let peak = 0; // tamaño máximo de la carta mostrada (px de alto en pantalla)
  let watchdog = null;
  // (el plazo NO se reinicia con cada fotograma: antes, mientras el lector siguiera
  // mandando lecturas dudosas, se aplazaba sin fin y el texto no se iba nunca)
  const soon = () => { if (!hideT) hideT = setTimeout(() => { hideT = null; hide(); }, 450); };
  const keep = () => { clearTimeout(hideT); hideT = null; };
  const reset = () => { shownOracle = null; peak = 0; lastSure = 0; };

  function update(o) {
    if (!translatorOn()) { hide(); key = null; return; }
    clearTimeout(watchdog);
    if (!o || !o.oracle || !o.pts) {
      soon();
      if (Date.now() - lastSure > GRACE) reset();
      return;
    }
    const strong = o.state === 'sure' || o.state === 'found';
    const now = Date.now();
    if (strong) {
      if (o.oracle !== shownOracle) { shownOracle = o.oracle; peak = 0; }
      lastSure = now;
    }
    // otra carta (sin reconocer aún) o demasiado tiempo sin una lectura segura
    if (o.oracle !== shownOracle || now - lastSure > GRACE) { soon(); return; }
    const v = video.getBoundingClientRect();
    const sr = screen.getBoundingClientRect();
    const quad = o.pts.map((p) => [v.left - sr.left + p.x * v.width, v.top - sr.top + p.y * v.height]);
    const size = (Math.hypot(quad[3][0] - quad[0][0], quad[3][1] - quad[0][1]) + Math.hypot(quad[2][0] - quad[1][0], quad[2][1] - quad[1][1])) / 2;
    peak = Math.max(peak, size);
    if (size < peak * SHRINK) { soon(); return; } // la has apartado hacia el fondo
    keep();
    const m = matrix(quad);
    if (!m) return;
    el.style.transform = m;
    paint(o.oracle, translatorLang());
    el.classList.add('show');
    // si el lector deja de avisar (se para, falla una lectura…), no se queda colgado
    watchdog = setTimeout(() => { hide(); reset(); }, 1200);
  }
  const off = onPrefs((k) => { if (k === 'translate' && !translatorOn()) hide(); if (k === 'translateLang') key = null; });
  return { update, destroy: () => { off(); clearTimeout(watchdog); clearTimeout(hideT); el.remove(); }, get ready() { return ready; } };
}

/** Botón «🌐 Traducir» + idioma (para el escáner). */
export function translatorControls() {
  const btn = h('button', { class: 'act small tr-toggle' });
  const sel = h('select', { class: 'field-input tr-lang', title: 'Idioma de la traducción', onChange: (e) => setPref('translateLang', e.target.value) },
    Object.entries(LANGS).map(([k, l]) => h('option', { value: k, selected: (pref('translateLang') || 'auto') === k }, k === 'auto' ? `${l} (${LANGS[resolveLang('auto')]})` : l)));
  const paintBtn = () => {
    setText(btn, translatorOn() ? '🌐 Traductor: activado' : '🌐 Traductor: desactivado');
    btn.classList.toggle('on', translatorOn());
    sel.hidden = !translatorOn();
  };
  btn.addEventListener('click', () => { setPref('translate', !translatorOn()); paintBtn(); });
  paintBtn();
  return h('div', { class: 'tr-controls' }, btn, sel);
}
