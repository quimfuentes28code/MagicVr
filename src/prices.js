// Precios de las cartas: el precio de tendencia de Cardmarket (en euros) que
// publica Scryfall para cada impresión, actualizado una vez al día. Cardmarket
// no ofrece una API pública abierta, así que este es el dato fiable más
// reciente que se puede leer desde la app. Se guarda en caché unas horas.

const API = 'https://api.scryfall.com';
const LS_KEY = 'mtgvr-prices-v1';
const TTL = 12 * 3600 * 1000;
const cache = new Map(); // scryfallId -> { t, p }
try { for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem(LS_KEY) || '{}'))) if (Date.now() - v.t < TTL) cache.set(k, v); } catch { /* */ }
let saveT = null;
const persist = () => {
  clearTimeout(saveT);
  saveT = setTimeout(() => { try { localStorage.setItem(LS_KEY, JSON.stringify(Object.fromEntries([...cache.entries()].slice(-3000)))); } catch { /* */ } }, 400);
};

let last = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(path, init, tries = 4) {
  // Scryfall pide < 10 peticiones/s (y menos en /cards/collection y búsquedas)
  const gap = /^\/cards\/(collection|search|named)/.test(path) ? 520 : 110;
  const wait = Math.max(0, last + gap - Date.now());
  last = Date.now() + wait;
  if (wait) await sleep(wait);
  let res;
  try {
    res = await fetch(API + path, { ...init, headers: { Accept: 'application/json', ...(init && init.body ? { 'Content-Type': 'application/json' } : {}) } });
  } catch (err) {
    // red caída un momento: se reintenta
    if (tries > 1) { await sleep(800 * (5 - tries)); return call(path, init, tries - 1); }
    throw err;
  }
  // demasiadas peticiones o fallo del servidor: se espera y se reintenta, en vez de quedarse sin precio
  if ((res.status === 429 || res.status >= 500) && tries > 1) { await sleep(1000 * (5 - tries)); return call(path, init, tries - 1); }
  if (!res.ok) { const e = new Error('scryfall ' + res.status); e.status = res.status; throw e; }
  return res.json();
}

/** Identificador de la impresión (sale de la URL de la imagen de Scryfall). */
export function printIdOf(x) {
  if (!x) return null;
  const m = /\/front\/[0-9a-f]\/[0-9a-f]\/([0-9a-f-]{36})\.jpg/.exec(x.image || '') || /\/front\/[0-9a-f]\/[0-9a-f]\/([0-9a-f-]{36})\.jpg/.exec(x.imageEn || '');
  return m ? m[1] : null;
}

const num = (v) => (v == null || v === '' ? null : +v);
function priceOf(c) {
  const p = c.prices || {};
  return {
    eur: num(p.eur), eurFoil: num(p.eur_foil), usd: num(p.usd), usdFoil: num(p.usd_foil),
    url: (c.purchase_uris && c.purchase_uris.cardmarket) || null, set: c.set_name || c.set, lang: c.lang,
  };
}
const hasPrice = (p) => p && (p.eur != null || p.eurFoil != null || p.usd != null);

const pending = new Map();
/** Precio de una carta o entrada de la biblioteca. Devuelve null si no se puede saber. */
export function getPrice(x) {
  const id = printIdOf(x);
  const key = id || 'name:' + (x && x.name);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < TTL) return Promise.resolve(hit.p);
  if (pending.has(key)) return pending.get(key);
  const job = (async () => {
    let p = null;
    try {
      let c = id ? await call(`/cards/${id}`) : await call(`/cards/named?exact=${encodeURIComponent(x.name)}`);
      p = priceOf(c);
      // las impresiones en español no suelen tener precio propio: se usa la misma edición en inglés
      if (!hasPrice(p) && c.lang !== 'en') { try { c = await call(`/cards/${c.set}/${encodeURIComponent(c.collector_number)}/en`); p = priceOf(c); } catch { /* */ } }
      if (!hasPrice(p)) { try { c = await call(`/cards/named?exact=${encodeURIComponent(c.name)}`); const q = priceOf(c); if (hasPrice(q)) p = { ...q, other: true }; } catch { /* */ } }
    } catch { p = null; }
    if (p) { cache.set(key, { t: Date.now(), p }); persist(); }
    pending.delete(key);
    return p;
  })();
  pending.set(key, job);
  return job;
}

/** Precios de muchas cartas a la vez (75 por petición). Devuelve Map(scryfallId -> precio). */
// las peticiones grandes van de una en una: la segunda ya encuentra los precios en caché
let pricesQueue = Promise.resolve();
export function getPrices(list, onProgress) {
  const job = pricesQueue.then(() => fetchPrices(list, onProgress));
  pricesQueue = job.catch(() => {});
  return job;
}

async function fetchPrices(list, onProgress) {
  const out = new Map();
  const ids = [...new Set(list.map(printIdOf).filter(Boolean))];
  const todo = [];
  for (const id of ids) { const hit = cache.get(id); if (hit && Date.now() - hit.t < TTL) out.set(id, hit.p); else todo.push(id); }
  let done = ids.length - todo.length;
  for (let i = 0; i < todo.length; i += 75) {
    const chunk = todo.slice(i, i + 75);
    try {
      const r = await call('/cards/collection', { method: 'POST', body: JSON.stringify({ identifiers: chunk.map((id) => ({ id })) }) });
      const retry = [];
      for (const c of r.data || []) {
        const p = priceOf(c);
        if (hasPrice(p)) { out.set(c.id, p); cache.set(c.id, { t: Date.now(), p }); } else if (c.lang !== 'en') retry.push(c);
      }
      if (retry.length) {
        const r2 = await call('/cards/collection', { method: 'POST', body: JSON.stringify({ identifiers: retry.map((c) => ({ set: c.set, collector_number: c.collector_number })) }) });
        const bySet = new Map((r2.data || []).map((c) => [c.set + '/' + c.collector_number, c]));
        for (const c of retry) { const en = bySet.get(c.set + '/' + c.collector_number); if (en) { const p = priceOf(en); out.set(c.id, p); cache.set(c.id, { t: Date.now(), p }); } }
      }
    } catch { /* sin conexión: lo que haya */ }
    done += chunk.length;
    onProgress && onProgress(done / ids.length);
  }
  persist();
  return out;
}

/** «1,25 €» */
export const euros = (v) => (v == null ? '—' : v.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €');
/** Precio a mostrar de una carta (normal; si no hay, el foil; si no, el de EE. UU. en $). */
export function mainPrice(p) {
  if (!p) return null;
  if (p.eur != null) return { v: p.eur, txt: euros(p.eur) };
  if (p.eurFoil != null) return { v: p.eurFoil, txt: euros(p.eurFoil) + ' (foil)' };
  if (p.usd != null) return { v: null, txt: p.usd.toLocaleString('es-ES', { minimumFractionDigits: 2 }) + ' $' };
  return null;
}
/** Precio de una copia normal y de una foil (si falta uno, se usa el otro). */
export function unitPrices(p) {
  if (!p) return { normal: null, foil: null };
  const normal = p.eur != null ? p.eur : p.eurFoil != null ? p.eurFoil : null;
  const foil = p.eurFoil != null ? p.eurFoil : normal;
  return { normal, foil };
}
/** Copias foil de una entrada de la biblioteca (entre 0 y n). */
export const foilCount = (e) => Math.max(0, Math.min(e && e.n != null ? e.n : 1, Math.floor((e && e.foil) || 0)));
/** Valor en euros de una entrada { n, foil }: las foil al precio foil. null si no hay precio. */
export function entryValue(e, p) {
  const { normal, foil } = unitPrices(p);
  if (normal == null) return null;
  const n = e && e.n != null ? e.n : 1;
  const f = foilCount(e);
  return (n - f) * normal + f * foil;
}
/** Precio de una copia de la entrada (si todas son foil, el foil; si hay de las dos, la media). */
export function entryUnit(e, p) {
  const v = entryValue({ ...e, n: e && e.n > 0 ? e.n : 1 }, p);
  return v == null ? null : v / (e && e.n > 0 ? e.n : 1);
}
export const PRICE_NOTE = 'Precio de tendencia de Cardmarket (vía Scryfall), se actualiza una vez al día.';

// ------------------------------------------------ edición de cada impresión
// (para las estadísticas y el álbum por ediciones). No cambia nunca: se guarda siempre.
const PI_KEY = 'mtgvr-prints-v1';
const printInfo = new Map();
try { for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem(PI_KEY) || '{}'))) printInfo.set(k, v); } catch { /* */ }
const persistPI = () => { try { localStorage.setItem(PI_KEY, JSON.stringify(Object.fromEntries([...printInfo.entries()].slice(-20000)))); } catch { /* */ } };

/** Edición, número y rareza de cada impresión. Devuelve Map(scryfallId -> { set, setName, num, rarity }). */
export async function getPrintInfo(list, onProgress) {
  const ids = [...new Set(list.map(printIdOf).filter(Boolean))];
  const todo = ids.filter((id) => !printInfo.has(id));
  for (let i = 0; i < todo.length; i += 75) {
    const chunk = todo.slice(i, i + 75);
    try {
      const r = await call('/cards/collection', { method: 'POST', body: JSON.stringify({ identifiers: chunk.map((id) => ({ id })) }) });
      for (const c of r.data || []) printInfo.set(c.id, { set: c.set, setName: c.set_name, num: c.collector_number, rarity: c.rarity });
    } catch { break; } // sin conexión: lo que haya
    onProgress && onProgress((ids.length - todo.length + i + chunk.length) / ids.length);
  }
  if (todo.length) persistPI();
  return new Map(ids.filter((id) => printInfo.has(id)).map((id) => [id, printInfo.get(id)]));
}

const SETS_KEY = 'mtgvr-sets-v1';
/** Ediciones de Magic: Map(código -> { name, size, icon, released }). Se guarda una semana. */
export async function getSets() {
  try {
    const c = JSON.parse(localStorage.getItem(SETS_KEY) || 'null');
    if (c && Date.now() - c.t < 7 * 86400e3) return new Map(c.sets);
  } catch { /* */ }
  try {
    const r = await call('/sets');
    const sets = (r.data || []).map((s) => [s.code, { name: s.name, size: s.printed_size || s.card_count || 0, icon: s.icon_svg_uri, released: s.released_at || '' }]);
    try { localStorage.setItem(SETS_KEY, JSON.stringify({ t: Date.now(), sets })); } catch { /* */ }
    return new Map(sets);
  } catch { return new Map(); }
}
