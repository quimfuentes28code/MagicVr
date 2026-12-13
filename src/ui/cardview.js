// Representación visual de una carta (imagen de Scryfall con marco de respaldo).

import { h, manaCost, manaColor } from './dom.js';
import { explainType, keywordList } from './learn.js';
import { displayName } from '../engine/game.js';
import { priceBlock } from './price.js';

export function cardFace(card, { big = false } = {}) {
  const color = card.colors[0] || card.produces?.[0] || 'C';
  const fallback = h('div', { class: 'card-fallback', style: { '--frame': manaColor(color) } },
    h('div', { class: 'cf-head' }, h('span', { class: 'cf-name' }, displayName(card)), manaCost(card.manaCost)),
    h('div', { class: 'cf-art' }, card.isLand ? '⛰' : card.isCreature ? '⚔' : '✦'),
    h('div', { class: 'cf-type' }, card.printedType || card.typeLine),
    h('div', { class: 'cf-text' }, card.printedText || card.oracle),
    card.isCreature ? h('div', { class: 'cf-pt' }, `${card.power}/${card.toughness}`) : null,
  );
  const el = h('div', { class: 'card' + (big ? ' big' : '') }, fallback);
  if (card.image) {
    const img = h('img', { src: card.image, alt: displayName(card), loading: 'lazy', draggable: 'false' });
    img.addEventListener('error', () => img.remove());
    img.addEventListener('load', () => el.classList.add('has-img'));
    el.append(img);
  }
  return el;
}

/** Ficha didáctica de una carta: imagen + qué es + palabras clave. */
export function cardInfo(card, extra = [], opts = {}) {
  const kws = keywordList(card);
  return h('div', { class: 'card-info' },
    cardFace(card, { big: true }),
    h('div', { class: 'ci-body' },
      h('h3', {}, displayName(card)),
      card.printedName && card.printedName !== card.name ? h('div', { class: 'muted' }, card.name) : null,
      h('div', { class: 'ci-cost' }, card.manaCost ? ['Coste: ', manaCost(card.manaCost), ` (${card.cmc} en total)`] : card.isLand ? 'Sin coste' : 'Coste 0'),
      h('p', { class: 'ci-type' }, explainType(card)),
      kws.length ? h('ul', { class: 'ci-kw' }, kws.map(([n, d]) => h('li', {}, h('b', {}, n + ': '), d))) : null,
      (card.printedText || card.oracle) ? h('p', { class: 'ci-oracle' }, card.printedText || card.oracle) : null,
      opts.price && card.image ? priceBlock(card) : null,
      extra,
    ),
  );
}

/** URL de la imagen en tamaño grande (para el visor). */
export const largeImage = (url) => (url ? url.replace('/normal/', '/large/').replace('/small/', '/large/') : null);

/**
 * Carta en grande + su ficha al lado (o debajo, en pantallas estrechas): nombre,
 * coste, tipo, texto en español (con el original en inglés a mano) y precio.
 */
export function cardSpotlight(card, { image = null, extra = [], price = true, name = null, owned = null } = {}) {
  const kws = keywordList(card);
  const src = image || card.image;
  const big = h('div', { class: 'spot-card' });
  if (src) {
    const img = h('img', { src: largeImage(src), alt: displayName(card), draggable: 'false' });
    img.addEventListener('error', () => { if (img.src !== src) img.src = src; else img.replaceWith(cardFace(card, { big: true })); }, { once: false });
    big.append(img);
  } else big.append(cardFace(card, { big: true }));
  const es = card.printedText;
  // texto con los símbolos de maná como circulitos
  const rich = (t) => t.split(/(\{[^}]+\})/).map((part) => (/^\{[^}]+\}$/.test(part) ? manaCost(part) : part));
  const en = card.oracle;
  return h('div', { class: 'spot' },
    big,
    h('div', { class: 'spot-info parchment' },
      h('h3', {}, name || displayName(card)),
      card.printedName && card.printedName !== card.name ? h('div', { class: 'muted spot-en' }, card.name) : null,
      h('div', { class: 'ci-cost' }, card.manaCost ? ['Coste: ', manaCost(card.manaCost), ` (${card.cmc} en total)`] : card.isLand ? 'Sin coste' : 'Coste 0'),
      h('div', { class: 'spot-type' }, card.printedType || card.typeLine,
        card.isCreature && card.power != null ? h('b', { class: 'spot-pt' }, `${card.power}/${card.toughness}`) : null),
      h('p', { class: 'ci-type' }, explainType(card)),
      (es || en) ? h('div', { class: 'spot-text' }, rich(es || en)) : null,
      !es && en ? h('div', { class: 'muted spot-note' }, 'No hay traducción oficial al español de esta carta: texto original en inglés.') : null,
      es && en ? h('details', { class: 'spot-orig' }, h('summary', {}, 'Texto original (inglés)'), h('div', { class: 'spot-text en' }, rich(en))) : null,
      kws.length ? h('ul', { class: 'ci-kw' }, kws.map(([n, d]) => h('li', {}, h('b', {}, n + ': '), d))) : null,
      price && src ? priceBlock({ ...card, image: src, ...(owned ? { n: owned.n, foil: owned.foil || 0 } : {}) }) : null,
      extra));
}
