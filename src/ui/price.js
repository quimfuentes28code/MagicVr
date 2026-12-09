// Etiquetas de precio (Cardmarket vía Scryfall) para la biblioteca y las fichas.
import { h, clear } from './dom.js';
import { getPrice, getPrices, printIdOf, mainPrice, euros, PRICE_NOTE } from '../prices.js';

/** Precio corto («0,25 €») que se rellena solo. onValue(v€) al saberlo. */
export function priceTag(x, onValue = null) {
  const el = h('span', { class: 'price-tag loading', title: PRICE_NOTE }, '…');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) { el.textContent = ''; return el; }
  getPrice(x).then((p) => {
    const m = mainPrice(p);
    el.classList.remove('loading');
    el.textContent = m ? m.txt : 'sin precio';
    if (!m) el.classList.add('none');
    if (onValue) onValue(m ? m.v : null, p);
  });
  return el;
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
        p.eurFoil != null ? h('span', { class: 'price-foil' }, `✨ foil ${euros(p.eurFoil)}`) : null,
        p.url ? h('a', { class: 'act small', href: p.url, target: '_blank', rel: 'noopener' }, 'Ver en Cardmarket ↗') : null),
      h('small', { class: 'muted' }, (p.other ? 'Precio de otra edición (esta no tiene). ' : p.set ? `Edición: ${p.set}. ` : '') + PRICE_NOTE));
  });
  return box;
}

/** «Valor estimado: 123,45 €» de una lista de entradas { image, name, n }. */
export function valueLine(entries, label = 'Valor estimado') {
  const el = h('span', { class: 'price-total', title: PRICE_NOTE }, `💶 ${label}: calculando…`);
  if (!entries.length) { el.textContent = ''; return el; }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) { el.textContent = ''; return el; }
  getPrices(entries, (f) => { el.textContent = `💶 ${label}: calculando… ${Math.round(f * 100)}%`; }).then((map) => {
    let sum = 0; let known = 0; let n = 0;
    for (const e of entries) {
      n += e.n || 1;
      const m = mainPrice(map.get(printIdOf(e)));
      if (m && m.v != null) { sum += m.v * (e.n || 1); known += e.n || 1; }
    }
    el.textContent = `💶 ${label}: ${euros(sum)}` + (known < n ? ` (${known} de ${n} cartas con precio)` : '');
  });
  return el;
}
