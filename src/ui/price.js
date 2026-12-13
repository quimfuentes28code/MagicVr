// Etiquetas de precio (Cardmarket vía Scryfall) para la biblioteca y las fichas.
import { h, clear, setText } from './dom.js';
const isNative = () => !!(globalThis.Capacitor && globalThis.Capacitor.isNativePlatform && globalThis.Capacitor.isNativePlatform());
import { getPrice, getPrices, printIdOf, mainPrice, euros, PRICE_NOTE, foilCount, entryValue } from '../prices.js';

/** Precio corto («0,25 €») que se rellena solo. onValue(v€) al saberlo. */
export function priceTag(x, onValue = null) {
  const el = h('span', { class: 'price-tag loading', title: PRICE_NOTE }, '…');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) { el.textContent = ''; return el; }
  getPrice(x).then((p) => {
    // una carta foil (todas sus copias) muestra el precio foil
    const allFoil = x && x.foil > 0 && foilCount(x) >= (x.n || 1) && p && p.eurFoil != null;
    const m = allFoil ? { v: p.eurFoil, txt: euros(p.eurFoil) + ' ✨' } : mainPrice(p);
    el.classList.remove('loading');
    el.textContent = m ? m.txt : 'sin precio';
    if (!m) el.classList.add('none');
    if (onValue) onValue(m ? m.v : null, p);
  });
  return el;
}

/** Enlace a la página de la carta en Cardmarket (en español). */
// Sin los parámetros de seguimiento (referrer=scryfall, utm_…): con ellos la protección
// anti-bots de Cardmarket bloquea a veces la visita («Sorry, you have been blocked»).
export function cmUrl(u) {
  if (!u) return null;
  try {
    const url = new URL(u);
    const id = url.searchParams.get('idProduct');
    url.search = id ? `?idProduct=${id}` : '';
    url.pathname = url.pathname.replace(/^\/en\//, '/es/');
    return url.toString();
  } catch { return u.replace('cardmarket.com/en/', 'cardmarket.com/es/').split('&referrer')[0]; }
}
/** Búsqueda de la carta por nombre en Cardmarket (alternativa si la ficha falla). */
export const cmSearch = (name) => `https://www.cardmarket.com/es/Magic/Products/Search?searchString=${encodeURIComponent(name)}`;
// en la app de Android, abrir en el navegador del móvil (no dentro de la app)
const ext = (e) => { if (isNative()) { e.preventDefault(); window.open(e.currentTarget.href, '_system'); } };

/** Precio con el enlace directo a Cardmarket debajo (panel del escáner). */
export function priceWithLink(x) {
  const link = h('a', { class: 'price-link', target: '_blank', rel: 'noopener noreferrer', referrerpolicy: 'no-referrer', hidden: true, onClick: ext }, 'Cardmarket ↗');
  const tag = priceTag(x, (v, p) => { if (p && p.url) { link.href = cmUrl(p.url); link.hidden = false; } });
  return h('span', { class: 'price-stack' }, tag, link);
}

/** Bloque de precio para la ficha de una carta: normal, foil y enlace a Cardmarket. */
export function priceBlock(x) {
  const box = h('div', { class: 'price-block' }, h('span', { class: 'muted' }, '💶 Buscando el precio en Cardmarket…'));
  if (!printIdOf(x) && !x.name) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) { clear(box).append(h('span', { class: 'muted' }, '💶 Sin conexión: no puedo consultar el precio.')); return box; }
  getPrice(x).then((p) => {
    if (!p || (p.eur == null && p.eurFoil == null && p.usd == null)) { clear(box).append(h('span', { class: 'muted' }, '💶 Cardmarket no tiene precio para esta carta.')); return; }
    clear(box).append(
      h('div', { class: 'price-row' },
        h('span', { class: 'price-main' }, '💶 ', p.eur != null ? euros(p.eur) : p.usd != null ? `${p.usd.toLocaleString('es-ES', { minimumFractionDigits: 2 })} $` : '—'),
        p.eurFoil != null ? h('span', { class: 'price-foil' + (foilCount(x) ? ' mine' : '') }, `✨ foil ${euros(p.eurFoil)}`) : null,
        p.url ? h('a', { class: 'act small', href: cmUrl(p.url), target: '_blank', rel: 'noopener noreferrer', referrerpolicy: 'no-referrer', onClick: ext }, 'Ver en Cardmarket ↗') : null,
        x.name ? h('a', { class: 'price-alt', href: cmSearch(x.name), target: '_blank', rel: 'noopener noreferrer', referrerpolicy: 'no-referrer', onClick: ext }, 'o buscarla por nombre') : null),
      x.n > 0 && (foilCount(x) || x.n > 1) ? h('div', { class: 'price-yours' }, `Tus ${x.n} ${x.n === 1 ? 'copia vale' : 'copias valen'} ${euros(entryValue(x, p))}` + (foilCount(x) ? ` (${foilCount(x) === x.n ? (x.n === 1 ? 'foil' : 'todas foil') : `${foilCount(x)} foil`})` : '') + '.') : null,
      h('small', { class: 'muted' }, (p.other ? 'Precio de otra edición (esta no tiene). ' : p.set ? `Edición: ${p.set}. ` : '') + PRICE_NOTE));
  });
  return box;
}

/** «Valor estimado: 123,45 €» de una lista de entradas { image, name, n }. */
export function valueLine(entries, label = 'Valor estimado') {
  const el = h('span', { class: 'price-total', title: PRICE_NOTE }, `💶 ${label}: calculando…`);
  if (!entries.length) { el.textContent = ''; return el; }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) { el.textContent = ''; return el; }
  getPrices(entries, (f) => { setText(el, `💶 ${label}: calculando… ${Math.round(f * 100)}%`); }).then((map) => {
    let sum = 0; let known = 0; let n = 0;
    for (const e of entries) {
      n += e.n || 1;
      const v = entryValue(e, map.get(printIdOf(e)));
      if (v != null) { sum += v; known += e.n || 1; }
    }
    setText(el, `💶 ${label}: ${euros(sum)}` + (known < n ? ` (${known} de ${n} cartas con precio)` : ''));
  });
  return el;
}
