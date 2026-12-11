// Preferencias del jugador (sonido, pantalla y partida), guardadas en el
// dispositivo. Los módulos leen con pref(), cambian con setPref() y se enteran
// de los cambios con onPrefs().

const KEY = 'magicar-prefs';

export const PREF_DEFAULTS = {
  // sonido
  master: 1, // volumen general
  sfxVol: 1, // volumen de efectos
  muted: false, // silenciar todo
  // pantalla
  effects: 'high', // calidad de efectos: high | medium | low
  uiScale: 1, // tamaño del texto y los botones (0.9 – 1.3)
  vibration: true,
  reduceMotion: false,
  translate: false, // traductor de cartas en la cámara
  translateLang: 'auto', // idioma (auto: el del sistema)
  decor: 1, // decoración viva en la mesa (realidad aumentada): 0 apagada · 1 discreta · 2 normal · 3 mucha
  decorHands: true,
  playmat: 'bosque', // tapete de fondo cuando no se usa la cámara
  deckExclusive: true, // el creador de mazos no usa las cartas que ya están en tus otros mazos // que reaccione a tu mano (descarga el detector la primera vez)
  // partida
  botSpeed: 'normal', // slow | normal | fast
  expert: false, // sin avisos de aprendiz ni explicaciones largas
  autoPass: false, // pasar fases solas cuando no hay nada que hacer
  warnPass: true, // avisar antes de pasar con maná o criaturas sin usar
  muteEmotes: false, // ocultar los mensajes rápidos del rival
  turnTimer: 0, // reloj de turno en partidas online (segundos; 0 = sin reloj)
};

const VALID = {
  effects: ['high', 'medium', 'low'],
  botSpeed: ['slow', 'normal', 'fast'],
  turnTimer: [0, 60, 120, 180, 300],
  decor: [0, 1, 2, 3],
  playmat: ['arcano', 'bosque', 'oceano', 'volcan', 'pergamino', 'marmol', 'noche', 'custom'],
  translateLang: ['auto', 'es', 'en', 'fr', 'de', 'it', 'pt', 'ja', 'ko', 'ru', 'zhs', 'zht'],
};

/** Limpia valores raros (guardados por versiones antiguas o a mano). */
export function sanitize(p) {
  const out = { ...PREF_DEFAULTS };
  for (const k of Object.keys(PREF_DEFAULTS)) {
    const v = p ? p[k] : undefined;
    const d = PREF_DEFAULTS[k];
    if (v === undefined || v === null) continue;
    if (VALID[k]) { if (VALID[k].includes(v)) out[k] = v; continue; }
    if (typeof d === 'boolean') out[k] = !!v;
    else if (typeof d === 'number') { const n = Number(v); if (Number.isFinite(n)) out[k] = n; }
  }
  out.master = Math.min(1, Math.max(0, out.master));
  out.sfxVol = Math.min(1, Math.max(0, out.sfxVol));
  out.uiScale = Math.min(1.3, Math.max(0.9, out.uiScale));
  return out;
}

let prefs = PREF_DEFAULTS;
try { prefs = sanitize(JSON.parse(globalThis.localStorage?.getItem(KEY) || '{}')); } catch { prefs = { ...PREF_DEFAULTS }; }
const listeners = new Set();

export const pref = (k) => prefs[k];
export const allPrefs = () => ({ ...prefs });
export function setPref(k, v) {
  const next = sanitize({ ...prefs, [k]: v });
  if (next[k] === prefs[k]) return;
  prefs = next;
  save();
  for (const fn of listeners) fn(k, prefs[k]);
}
export function resetPrefs() {
  prefs = { ...PREF_DEFAULTS };
  save();
  for (const fn of listeners) fn('*', null);
}
export function onPrefs(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function save() { try { globalThis.localStorage?.setItem(KEY, JSON.stringify(prefs)); } catch { /* */ } }

/** Volumen final de los efectos (0 si está silenciado). */
export const sfxGain = () => (prefs.muted ? 0 : prefs.master * prefs.sfxVol);
/** Multiplicador de la música por el volumen general (0 si está silenciado). */
export const musicGain = () => (prefs.muted ? 0 : prefs.master);
/** Pausa de los golems entre jugadas (ms). */
export const botDelayFor = (speed = prefs.botSpeed) => ({ slow: 1300, normal: 750, fast: 330 }[speed] || 750);
/** ¿Efectos sencillos? (calidad baja o animaciones reducidas) */
export const lowFx = () => prefs.effects === 'low' || prefs.reduceMotion || !!(globalThis.matchMedia && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches);

/** Aplica a la página lo que depende de las preferencias (clases y escala). */
export function applyPrefsToDocument(doc = globalThis.document) {
  if (!doc) return;
  const root = doc.documentElement;
  root.classList.toggle('fx-low', prefs.effects === 'low');
  root.classList.toggle('fx-medium', prefs.effects === 'medium');
  root.classList.toggle('reduce-motion', !!prefs.reduceMotion);
  root.style.setProperty('--ui-scale', String(prefs.uiScale));
}
