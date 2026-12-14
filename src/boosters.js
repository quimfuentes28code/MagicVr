// Sobres de la tienda: qué ediciones hay, cómo se reparte un sobre y cuánto oro cuesta.
// La lógica es pura (sin red ni DOM) para poder probarla; la red va en loadSetPool().

import { normProgress } from './progress.js';

export const PACK_PRICE = 200;
export const BUNDLE = { n: 3, price: 540 };
export const PACK_SIZE = 13;

const API = 'https://api.scryfall.com';
const RARITIES = ['common', 'uncommon', 'rare', 'mythic'];

/** ¿Puede pagar n sobres? Devuelve el precio total (o null si no llega). */
export function packCost(n) {
  return n === BUNDLE.n ? BUNDLE.price : n * PACK_PRICE;
}

/** Cobra los sobres: progreso nuevo o null si no hay oro suficiente. */
export function payPacks(progress, n) {
  const p = normProgress(progress);
  const cost = packCost(n);
  if (p.gold < cost) return null;
  return { ...p, gold: p.gold - cost };
}

/** Ediciones que se pueden comprar: las grandes de papel ya publicadas, de la más nueva a la más vieja. */
export function pickSets(sets, today = new Date().toISOString().slice(0, 10), max = 12) {
  return sets
    .filter((s) => (s.set_type === 'expansion' || s.set_type === 'core') && !s.digital
      && s.released_at && s.released_at <= today && (s.card_count || 0) >= 150)
    .sort((a, b) => (a.released_at < b.released_at ? 1 : -1))
    .slice(0, max)
    .map((s) => ({ code: s.code, name: s.name, released: s.released_at, icon: s.icon_svg_uri || null }));
}

/** Agrupa las cartas de una edición por rareza (las especiales cuentan como míticas). */
export function poolByRarity(cards) {
  const pool = { common: [], uncommon: [], rare: [], mythic: [] };
  for (const c of cards) (pool[c.rarity] || pool.mythic).push(c);
  return pool;
}

/** Rareza al azar para el comodín y la foil: sobre todo comunes, alguna rara. */
function wildRarity(rng) {
  const r = rng();
  return r < 0.55 ? 'common' : r < 0.85 ? 'uncommon' : r < 0.96 ? 'rare' : 'mythic';
}

/** La rareza pedida, o la más cercana que tenga cartas. */
function fromPool(pool, rarity, rng, taken) {
  const order = [rarity, ...RARITIES.filter((r) => r !== rarity)];
  for (const r of order) {
    const list = pool[r] || [];
    if (!list.length) continue;
    const fresh = list.filter((c) => !taken.has(c.id));
    const src = fresh.length ? fresh : list;
    const c = src[Math.floor(rng() * src.length)];
    taken.add(c.id);
    return c;
  }
  return null;
}

/**
 * Un sobre de 13 cartas: 7 comunes, 3 infrecuentes, 1 rara (mítica 1 de cada 8),
 * 1 comodín de cualquier rareza y 1 foil. Ordenado como se abre: la rara al final.
 */
export function openPack(pool, rng = Math.random) {
  const taken = new Set();
  const out = [];
  const take = (rarity, foil = false) => {
    const c = fromPool(pool, rarity, rng, taken);
    if (c) out.push({ ...c, foil, slot: rarity });
  };
  for (let i = 0; i < 7; i++) take('common');
  for (let i = 0; i < 3; i++) take('uncommon');
  take(wildRarity(rng));
  take(wildRarity(rng), true);
  take(rng() < 1 / 8 ? 'mythic' : 'rare');
  return out;
}

/** Lo más llamativo del sobre (para el resumen): míticas, raras y foils. */
export function highlights(cards) {
  const rank = { mythic: 3, rare: 2, uncommon: 1, common: 0 };
  return cards.filter((c) => c.foil || rank[c.rarity] >= 2)
    .sort((a, b) => (rank[b.rarity] - rank[a.rarity]) || (b.foil - a.foil));
}

/** Carta de Scryfall → lo que guarda la tienda (en español si la hay). */
export function slimCard(c) {
  const face = c.card_faces?.[0] || {};
  const img = (c.image_uris || face.image_uris || {});
  const clean = (u) => (u ? u.split('?')[0] : null);
  return {
    id: c.oracle_id || face.oracle_id,
    name: c.name,
    printedName: c.printed_name || face.printed_name || null,
    image: clean(img.normal),
    art: clean(img.art_crop),
    typeLine: c.type_line || face.type_line || '',
    cmc: c.cmc || 0,
    colors: c.colors || face.colors || [],
    rarity: c.rarity,
    isLegendary: /Legendary/.test(c.type_line || ''),
    isCreature: /Creature/.test(c.type_line || ''),
  };
}

// ------------------------------------------------------------ red (Scryfall)
const SETS_KEY = 'mtgvr-shop-sets';
const POOL_KEY = (code) => 'mtgvr-shop-pool-' + code;
let last = 0;
async function get(url) {
  const wait = Math.max(0, last + 120 - Date.now());
  last = Date.now() + wait;
  if (wait) await new Promise((r) => setTimeout(r, wait));
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error('scryfall ' + res.status);
  return res.json();
}
const readLS = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const writeLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* lleno */ } };

/** Ediciones a la venta (se guardan un día). */
export async function loadSets() {
  const cached = readLS(SETS_KEY);
  if (cached && Date.now() - cached.t < 864e5) return cached.sets;
  try {
    const sets = pickSets((await get(API + '/sets')).data || []);
    writeLS(SETS_KEY, { t: Date.now(), sets });
    return sets;
  } catch (e) {
    if (cached) return cached.sets;
    throw e;
  }
}

async function searchAll(q) {
  const out = [];
  let url = `${API}/cards/search?unique=cards&q=${encodeURIComponent(q)}`;
  while (url) {
    const page = await get(url);
    out.push(...page.data);
    url = page.has_more ? page.next_page : null;
  }
  return out;
}

/** Cartas que pueden salir en los sobres de una edición (en español si está impresa). */
export async function loadSetPool(code) {
  const cached = readLS(POOL_KEY(code));
  if (cached && cached.length) return cached;
  // En español y sólo lo que sale en sobres; si Scryfall aún no lo tiene marcado (ediciones
  // muy nuevas), en inglés o la edición entera.
  let cards = [];
  for (const q of [`e:${code} is:booster -t:basic lang:es`, `e:${code} is:booster -t:basic`, `e:${code} -t:basic lang:es`, `e:${code} -t:basic`]) {
    try { cards = await searchAll(q); } catch { cards = []; }
    if (cards.length >= 100) break;
  }
  if (!cards.length) throw new Error('edición vacía');
  const slim = cards.map(slimCard).filter((c) => c.id && c.image);
  // Sólo guardamos las 4 últimas ediciones abiertas para no llenar el almacenamiento.
  const recent = (readLS('mtgvr-shop-recent') || []).filter((c) => c !== code);
  recent.unshift(code);
  for (const old of recent.slice(4)) { try { localStorage.removeItem(POOL_KEY(old)); } catch { /* */ } }
  writeLS('mtgvr-shop-recent', recent.slice(0, 4));
  writeLS(POOL_KEY(code), slim);
  return slim;
}

/** Colores del envoltorio según los colores de la carta de portada. */
const THEME = { W: '#c9b47a', U: '#2f6fb8', B: '#5a3a78', R: '#b8402a', G: '#2f7a45', M: '#c9962f', C: '#7d8590' };
export function packTheme(colors = []) {
  return colors.length === 1 ? THEME[colors[0]] || THEME.C : colors.length > 1 ? THEME.M : THEME.C;
}

/**
 * Portada del sobre de cada edición: la ilustración de su carta más popular (mítica o rara)
 * y un color a juego. Cada edición tiene la suya y se guarda para no volver a pedirla.
 */
export async function packArt(code) {
  const all = readLS('mtgvr-shop-art2') || {};
  if (all[code]) return all[code];
  let c = null;
  for (const q of [`e:${code} r:m -t:basic`, `e:${code} r:r -t:basic`, `e:${code} -t:basic`]) {
    try {
      const res = await get(`${API}/cards/search?order=edhrec&q=${encodeURIComponent(q)}`);
      c = (res.data || []).find((x) => slimCard(x).art);
    } catch { c = null; }
    if (c) break;
  }
  if (!c) return null;
  const slim = slimCard(c);
  const cover = { art: slim.art, color: packTheme(c.colors || c.card_faces?.[0]?.colors || []), card: slim.printedName || slim.name };
  writeLS('mtgvr-shop-art2', { ...all, [code]: cover });
  return cover;
}
