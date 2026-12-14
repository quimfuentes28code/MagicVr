// Canal de noticias de Invoka: se lee de news.json (publicado con la web), así se
// pueden anunciar actualizaciones sin tocar el código. Si no hay conexión, las de
// la última vez (o las que vienen dentro de la app).

const LS = 'mtgvr-news-v1';
const SEEN = 'mtgvr-news-seen';

/** Redes sociales de Invoka. Vacío = no se muestra. */
export const SOCIAL = {
  discord: 'https://discord.gg/m3UNqKgw4f',
  instagram: '',
  tiktok: '',
  youtube: '',
  x: '',
};

export const FALLBACK = [
  { id: 'bienvenida', date: '2026-12-14', tag: 'Novedad', title: 'Bienvenido a Invoka AR', text: 'Juega con tus cartas físicas: la cámara las reconoce y la mesa cobra vida.', art: 'Serra Angel' },
];

/** Ilustración de una carta (recorte del arte) para las noticias. */
export const artOf = (name) => `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(name)}&format=image&version=art_crop`;

export function cachedNews() {
  try { const v = JSON.parse(localStorage.getItem(LS) || 'null'); if (Array.isArray(v) && v.length) return v; } catch { /* */ }
  return FALLBACK;
}

export async function loadNews() {
  try {
    const r = await fetch('./news.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(r.status);
    const j = await r.json();
    const items = (j.items || []).filter((x) => x && x.title).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    if (items.length) { try { localStorage.setItem(LS, JSON.stringify(items)); } catch { /* */ } return items; }
  } catch { /* sin conexión */ }
  return cachedNews();
}

/** ¿Cuántas noticias no ha visto todavía? */
export function unseenCount(items) {
  let seen = [];
  try { seen = JSON.parse(localStorage.getItem(SEEN) || '[]'); } catch { /* */ }
  return items.filter((x) => !seen.includes(x.id)).length;
}
export function markSeen(items) {
  try { localStorage.setItem(SEEN, JSON.stringify(items.map((x) => x.id).slice(0, 100))); } catch { /* */ }
}
