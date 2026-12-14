// Perfil público del jugador (estilo «perfil de invocador»): rango, marcos,
// cartas para presumir y las más usadas en sus mazos. Sin DOM, para poder probarlo.

/** Rangos por puntuación de clasificatorias. */
export const TIERS = [
  { id: 'bronce', name: 'Bronce', min: 0, color: '#b07a4a' },
  { id: 'plata', name: 'Plata', min: 100, color: '#b9c3cc' },
  { id: 'oro', name: 'Oro', min: 250, color: '#e2b84f' },
  { id: 'platino', name: 'Platino', min: 500, color: '#5fd0c0' },
  { id: 'diamante', name: 'Diamante', min: 800, color: '#7aa8ff' },
  { id: 'mitico', name: 'Mítico', min: 1200, color: '#ff7a3d' },
];

export function tierOf(rating = 0) {
  let t = TIERS[0];
  for (const x of TIERS) if ((rating || 0) >= x.min) t = x;
  const next = TIERS[TIERS.indexOf(t) + 1] || null;
  return { ...t, next, toNext: next ? next.min - (rating || 0) : 0 };
}

/** Marcos de la foto. Los de rango se ganan (el servidor también lo comprueba). */
export const FRAMES = [
  { id: 'basico', name: 'Básico', min: 0 },
  { id: 'arcano', name: 'Arcano', min: 0 },
  { id: 'bronce', name: 'Bronce', min: 0 },
  { id: 'plata', name: 'Plata', min: 100 },
  { id: 'oro', name: 'Oro', min: 250 },
  { id: 'platino', name: 'Platino', min: 500 },
  { id: 'diamante', name: 'Diamante', min: 800 },
  { id: 'mitico', name: 'Mítico', min: 1200 },
];
export const frameOk = (id, rating = 0) => { const f = FRAMES.find((x) => x.id === id); return !!f && (rating || 0) >= f.min; };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Id de imagen de Scryfall a partir de la URL (o del propio id). */
export function imgIdOf(urlOrId) {
  const s = String(urlOrId || '');
  if (UUID.test(s)) return s;
  const m = s.match(/\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(jpg|png)/);
  return m ? m[1] : null;
}
export const artUrl = (id) => (UUID.test(id || '') ? `https://cards.scryfall.io/art_crop/front/${id[0]}/${id[1]}/${id}.jpg` : null);
export const cardUrl = (id, size = 'normal') => (UUID.test(id || '') ? `https://cards.scryfall.io/${size}/front/${id[0]}/${id[1]}/${id}.jpg` : null);

const BASIC = /^(Plains|Island|Swamp|Mountain|Forest|Wastes|Snow-Covered .*)$/;
const nameOf = (e) => e.printed || e.name;

/** Las cartas que más se repiten en tus mazos (sin tierras básicas): [{ i, n, c }]. */
export function topCardsOf(lib, k = 6) {
  const count = new Map();
  for (const d of (lib && lib.decks) || []) {
    for (const e of Object.values(d.cards || {})) {
      if (!e || !e.name || BASIC.test(e.name)) continue;
      const i = imgIdOf(e.image);
      if (!i) continue;
      const cur = count.get(e.id || e.name) || { i, n: nameOf(e).slice(0, 60), c: 0, decks: 0 };
      cur.c += e.n || 1;
      cur.decks += 1;
      count.set(e.id || e.name, cur);
    }
  }
  return [...count.values()].sort((a, b) => b.decks - a.decks || b.c - a.c || a.n.localeCompare(b.n)).slice(0, k)
    .map(({ i, n, decks }) => ({ i, n, c: decks }));
}

/** Resumen público de la biblioteca. */
export function statsOf(lib) {
  const coll = Object.values((lib && lib.collection) || {}).reduce((a, e) => a + (e.n || 0), 0);
  const p = (lib && lib.progress) || {};
  return { cards: coll, decks: ((lib && lib.decks) || []).length, games: p.games || 0, botwins: p.wins || 0 };
}

/** Valida los cambios que el jugador hace en su perfil. */
export function cleanPatch(p, rating = 0) {
  const out = {};
  if ('avatar' in p) out.avatar = p.avatar && UUID.test(p.avatar) ? p.avatar : null;
  if ('banner' in p) out.banner = p.banner && UUID.test(p.banner) ? p.banner : null;
  if ('frame' in p) out.frame = frameOk(p.frame, rating) ? p.frame : 'basico';
  if ('motto' in p) out.motto = String(p.motto || '').replace(/\s+/g, ' ').trim().slice(0, 60) || null;
  if ('showcase' in p) out.showcase = (Array.isArray(p.showcase) ? p.showcase : []).filter((x) => x && UUID.test(x.i)).slice(0, 3).map((x) => ({ i: x.i, n: String(x.n || '').slice(0, 60) }));
  return out;
}

export const winrate = (w = 0, l = 0) => (w + l ? Math.round((100 * w) / (w + l)) : null);
