// Textos de una carta en otro idioma (para el traductor de la cámara).
// Se usan las traducciones oficiales: el español y el inglés vienen en la base
// de cartas de la app (sin conexión); el resto de idiomas se piden a Scryfall
// (una impresión de la carta en ese idioma) y se guardan en caché.

export const LANGS = {
  auto: 'Idioma del sistema',
  es: 'Español',
  en: 'English',
  fr: 'Français',
  de: 'Deutsch',
  it: 'Italiano',
  pt: 'Português',
  ja: '日本語',
  ko: '한국어',
  ru: 'Русский',
  zhs: '简体中文',
  zht: '繁體中文',
};

/** Idioma de cartas que mejor encaja con el del sistema (o el inglés). */
export function systemLang(list = (typeof navigator !== 'undefined' && (navigator.languages || [navigator.language])) || []) {
  for (const raw of list) {
    const l = String(raw || '').toLowerCase();
    if (/^zh-(tw|hk|mo|hant)/.test(l)) return 'zht';
    if (l.startsWith('zh')) return 'zhs';
    const two = l.slice(0, 2);
    if (two !== 'au' && LANGS[two]) return two;
  }
  return 'en';
}
export const resolveLang = (l) => (!l || l === 'auto' || !LANGS[l] ? systemLang() : l);

const API = 'https://api.scryfall.com';
const LS_KEY = 'mtgvr-tr-v1';
const TTL = 30 * 24 * 3600 * 1000;
const cache = new Map(); // `${oracle}|${lang}` -> { t, v } (v null: no existe en ese idioma)
try { for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem(LS_KEY) || '{}'))) if (Date.now() - v.t < TTL) cache.set(k, v); } catch { /* */ }
let saveT = null;
const persist = () => {
  clearTimeout(saveT);
  saveT = setTimeout(() => { try { localStorage.setItem(LS_KEY, JSON.stringify(Object.fromEntries([...cache.entries()].slice(-1500)))); } catch { /* */ } }, 400);
};
const pending = new Map();

let last = 0;
async function call(path) {
  const wait = Math.max(0, last + 110 - Date.now()); // Scryfall pide < 10 peticiones/s
  last = Date.now() + wait;
  if (wait) await new Promise((r) => setTimeout(r, wait));
  const res = await fetch(API + path, { headers: { Accept: 'application/json' } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('scryfall ' + res.status);
  return res.json();
}

/** Texto en inglés (oráculo) de una carta de la app. */
export const englishText = (card) => ({ name: card.name, type: card.typeLine || '', text: card.oracle || '', lang: 'en' });

/** Elige de una lista de impresiones de Scryfall la que trae el texto traducido. */
export function pickPrint(list) {
  // algunas impresiones recientes vienen sin tipo o sin texto: se completan con otras
  const out = { name: '', type: '', text: '', lang: null };
  for (const c of list || []) {
    const f = c.card_faces && c.card_faces[0];
    const name = c.printed_name || (f && f.printed_name);
    if (!name) continue;
    if (!out.name) { out.name = name; out.lang = c.lang; }
    out.type ||= (f && f.printed_type_line) || c.printed_type_line || '';
    out.text ||= (f && f.printed_text) || c.printed_text || '';
    if (out.type && out.text) break;
  }
  return out.name ? out : null;
}

// Tipos principales en español (por si la base no trae la línea de tipo impresa y no hay conexión)
const TYPE_ES = {
  Legendary: 'legendario', Basic: 'básica', Snow: 'nevado', World: 'mundial', Token: 'ficha',
  Creature: 'Criatura', Instant: 'Instantáneo', Sorcery: 'Conjuro', Artifact: 'Artefacto', Enchantment: 'Encantamiento',
  Land: 'Tierra', Planeswalker: 'Planeswalker', Battle: 'Batalla', Kindred: 'Tribal', Tribal: 'Tribal',
};
/** «Legendary Creature — Angel» → «Criatura legendaria — Angel» (sólo los tipos principales). */
export function typeEs(line) {
  if (!line) return '';
  const [main, sub] = line.split(/\s+—\s+/);
  const words = main.split(/\s+/);
  const types = words.filter((w) => /^[A-Z]/.test(TYPE_ES[w] || '')).map((w) => TYPE_ES[w]);
  const supers = words.filter((w) => TYPE_ES[w] && !/^[A-Z]/.test(TYPE_ES[w])).map((w) => TYPE_ES[w]);
  const unknown = words.filter((w) => !TYPE_ES[w]);
  if (!types.length) return line;
  // como en las cartas impresas: «Criatura artefacto», «Tierra artefacto»
  types.sort((x, y) => (y === 'Criatura') - (x === 'Criatura') || (y === 'Tierra') - (x === 'Tierra'));
  const fem = /^(Criatura|Tierra|Batalla)$/.test(types[0]);
  const sup = supers.map((x) => (fem ? x.replace(/o$/, 'a') : x.replace(/a$/, 'o')));
  const out = [types[0], ...types.slice(1).map((x) => x.toLowerCase()), ...sup, ...unknown].join(' ');
  return sub ? `${out} — ${sub}` : out;
}

/** Textos impresos en `lang` sacados de Scryfall (con caché). undefined: sin conexión. */
async function onlineText(card, lang) {
  const key = `${card.id}|${lang}`;
  const hit = cache.get(key);
  if (hit) return hit.v;
  if (!pending.has(key)) {
    pending.set(key, (async () => {
      try {
        const q = encodeURIComponent(`oracleid:${card.id} lang:${lang}`);
        const r = await call(`/cards/search?q=${q}&unique=prints&include_multilingual=true&order=released`);
        const v = r ? pickPrint(r.data) : null;
        cache.set(key, { t: Date.now(), v });
        persist();
        return v;
      } catch {
        return undefined; // sin conexión: se vuelve a intentar más tarde
      } finally {
        pending.delete(key);
      }
    })());
  }
  return pending.get(key);
}

/**
 * Textos de la carta en `lang`: { name, type, text, lang, fallback? }.
 * Si la carta no se imprimió en ese idioma (o no hay conexión), devuelve el
 * texto en inglés con fallback: true.
 */
export async function cardText(card, lang) {
  if (!card) return null;
  if (lang === 'en') return englishText(card);
  if (lang === 'es' && card.printedName) {
    const t = { name: card.printedName, type: card.printedType || '', text: card.printedText || '', lang: 'es' };
    if (!t.type || !t.text) {
      const o = cache.has(`${card.id}|es`) || (typeof navigator === 'undefined' || navigator.onLine !== false) ? await onlineText(card, 'es') : null;
      t.type ||= (o && o.type) || typeEs(card.typeLine);
      t.text ||= (o && o.text) || card.oracle || '';
    }
    return t;
  }
  const v = await onlineText(card, lang);
  return v || { ...englishText(card), fallback: true };
}
