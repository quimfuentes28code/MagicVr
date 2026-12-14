// Tienda: sobres de cada expansión pagados con oro. Las cartas que salen van a
// «Cartas virtuales» de la biblioteca, para probarlas antes de comprarlas de verdad.

import { h, clear, toast, lightbox } from './dom.js';
import { icon } from './icons.js';
import { hubScreen, coin } from './home.js';
import { sfx } from './sfx.js';
import { lowFx } from '../settings.js';
import { PACK_PRICE, BUNDLE, packCost, payPacks, poolByRarity, openPack, highlights, loadSets, loadSetPool, packArt } from '../boosters.js';
import { getProgress, receivePack } from './library.js';

const BACK = './invoka-back.jpg';
const RARITY_ES = { common: 'Común', uncommon: 'Infrecuente', rare: 'Rara', mythic: 'Mítica' };
const fmtGold = (n) => n.toLocaleString('es-ES');

/** Envoltorio del sobre dibujado con CSS: ilustración de la edición, icono y nombre. */
function packWrap(set, { big = false } = {}) {
  const art = h('div', { class: 'pk-art' });
  const el = h('div', { class: 'pk' + (big ? ' big' : ''), 'data-set': set.code },
    h('div', { class: 'pk-crimp top' }),
    art,
    h('div', { class: 'pk-foilsheen' }),
    h('div', { class: 'pk-band' },
      set.icon ? h('img', { class: 'pk-icon', src: set.icon, alt: '', loading: 'lazy', onError: (ev) => ev.target.remove() }) : null,
      h('b', { class: 'pk-name' }, set.name),
      h('small', {}, 'Sobre de juego · 13 cartas')),
    h('div', { class: 'pk-logo' }, 'INVOKA'),
    h('div', { class: 'pk-crimp bottom' }));
  packArt(set.code).then((cover) => {
    if (!cover) return;
    art.style.backgroundImage = `url("${cover.art}")`;
    el.style.setProperty('--pk-c', cover.color);
    el.title = `Portada: ${cover.card}`;
  }).catch(() => {});
  return el;
}

/**
 * Pantalla de la tienda. nav: lo que necesita la barra de arriba ({ progress, go, settings }).
 */
export function shopScreen(app, nav) {
  const goldEl = h('b', {}, fmtGold(getProgress().gold));
  const grid = h('div', { class: 'shop-grid' }, h('p', { class: 'shop-wait' }, 'Cargando las expansiones…'));
  const refreshGold = () => { goldEl.textContent = fmtGold(getProgress().gold); };

  clear(app).append(hubScreen({
    bg: 'library', cls: 'hub-shopscreen',
    nav: { progress: getProgress(), active: 'shop', go: nav.go, settings: nav.settings },
    body: h('div', { class: 'hub-page shop' },
      h('div', { class: 'hub-page-head' },
        h('h2', {}, 'Tienda'),
        h('p', {}, 'Sobres de cada expansión. Las cartas que te salgan van a tus Cartas virtuales para probarlas en tus mazos antes de comprarlas.'),
        h('span', { class: 'shop-gold' }, coin(), goldEl)),
      grid),
  }));

  loadSets().then((sets) => {
    if (!sets.length) throw new Error('sin ediciones');
    clear(grid).append(sets.map((set) => h('div', { class: 'shop-item' },
      packWrap(set),
      h('div', { class: 'shop-info' },
        h('b', {}, set.name),
        h('small', {}, new Date(set.released).getFullYear()),
        h('div', { class: 'shop-buy' },
          h('button', { class: 'gem small', onClick: () => buy(set, 1) }, '1 sobre ', coin(), fmtGold(PACK_PRICE)),
          h('button', { class: 'gem small bronze', onClick: () => buy(set, BUNDLE.n) }, `${BUNDLE.n} sobres `, coin(), fmtGold(BUNDLE.price)))))));
  }).catch(() => {
    clear(grid).append(h('p', { class: 'shop-wait' }, 'No se ha podido cargar la tienda. Revisa la conexión y vuelve a entrar.'));
  });

  let busy = false;
  async function buy(set, n) {
    if (busy) return;
    const cost = packCost(n);
    if (getProgress().gold < cost) {
      toast(`Te faltan ${fmtGold(cost - getProgress().gold)} de oro. Gana partidas para conseguir más.`, 'info');
      return;
    }
    busy = true;
    const wait = toastWait('Preparando los sobres…');
    try {
      const pool = poolByRarity(await loadSetPool(set.code));
      if (!pool.common.length && !pool.rare.length) throw new Error('vacía');
      const paid = payPacks(getProgress(), n);
      if (!paid) return;
      const packs = Array.from({ length: n }, () => openPack(pool));
      // Las cartas se guardan ya al pagar: si se cierra la app a mitad de la animación no se pierden.
      receivePack(packs.flat(), paid);
      refreshGold();
      wait();
      openingScene(set, packs, () => { refreshGold(); });
    } catch {
      toast('No se ha podido abrir el sobre (¿sin conexión?). No se te ha cobrado nada.', 'error');
    } finally {
      wait();
      busy = false;
    }
  }
}

function toastWait(text) {
  const el = h('div', { class: 'shop-busy' }, h('span', { class: 'spinner' }), text);
  document.body.append(el);
  return () => el.remove();
}

/**
 * La apertura: el sobre flota, se rasga por arriba y las cartas salen boca abajo.
 * Se giran tocándolas (las raras brillan antes de girarlas) o todas a la vez.
 */
function openingScene(set, packs, onDone) {
  let idx = 0;
  const stage = h('div', { class: 'pko-stage' });
  const bar = h('div', { class: 'pko-bar' });
  const root = h('div', { class: 'pko' + (lowFx() ? ' low' : '') },
    h('div', { class: 'pko-glow' }), h('div', { class: 'pko-rays' }), stage, bar);
  document.body.append(root);
  const close = () => { root.classList.add('closing'); setTimeout(() => root.remove(), 250); onDone(); };

  function showPack() {
    const pack = packWrap(set, { big: true });
    pack.classList.add('enter');
    const hint = h('p', { class: 'pko-hint' }, packs.length > 1 ? `Sobre ${idx + 1} de ${packs.length} · ` : '', 'Toca el sobre para abrirlo');
    clear(stage).append(h('div', { class: 'pko-packwrap' }, pack), hint);
    clear(bar).append(h('button', { class: 'act', onClick: close }, 'Abrir más tarde'));
    let torn = false;
    pack.addEventListener('click', () => {
      if (torn) return;
      torn = true;
      hint.remove();
      sfx('tear');
      pack.classList.add('tearing');
      setTimeout(() => { pack.classList.add('torn'); root.classList.add('flash'); }, 520);
      setTimeout(() => { root.classList.remove('flash'); showCards(packs[idx]); }, 1150);
    });
  }

  function showCards(cards) {
    const tiles = cards.map((c, i) => {
      const rare = c.rarity === 'rare' || c.rarity === 'mythic';
      const t = h('button', {
        class: `pko-card r-${c.rarity}` + (c.foil ? ' foil' : '') + (rare ? ' tease' : ''),
        style: { '--i': i, '--n': cards.length },
        'aria-label': 'Carta boca abajo',
      },
      h('div', { class: 'pko-inner' },
        h('div', { class: 'pko-face back', style: { backgroundImage: `url("${BACK}")` } }),
        h('div', { class: 'pko-face front' },
          h('img', { src: c.image, alt: c.printedName || c.name, loading: 'eager', draggable: false }),
          c.foil ? h('div', { class: 'pko-holo' }) : null)),
      h('span', { class: 'pko-tag' }, (c.foil ? 'Foil · ' : '') + (RARITY_ES[c.rarity] || '')));
      t.addEventListener('click', () => {
        if (!t.classList.contains('up')) return flip(t, c);
        lightbox(h('div', { class: 'lb-stage' }, h('div', { class: 'spot-card pko-zoom' + (c.foil ? ' foil' : '') }, h('img', { src: c.image, alt: c.printedName || c.name }))));
      });
      return t;
    });
    const row = h('div', { class: 'pko-cards' }, tiles);
    clear(stage).append(row);
    requestAnimationFrame(() => row.classList.add('dealt'));
    sfx('deal');
    const revealAll = h('button', { class: 'gem', onClick: () => {
      tiles.filter((t) => !t.classList.contains('up')).forEach((t, k) => setTimeout(() => flip(t, cards[tiles.indexOf(t)]), k * 110));
    } }, 'Girar todas');
    clear(bar).append(revealAll);
    let up = 0;
    function flip(t, c) {
      if (t.classList.contains('up')) return;
      t.classList.add('up');
      t.classList.remove('tease');
      t.setAttribute('aria-label', c.printedName || c.name);
      sfx(c.rarity === 'mythic' ? 'mythic' : c.rarity === 'rare' ? 'rare' : 'flip');
      if (++up === cards.length) setTimeout(done, 400);
    }
    function done() {
      const best = highlights(cards);
      const more = idx < packs.length - 1;
      clear(bar).append(
        h('p', { class: 'pko-sum' }, icon('check'), ' Guardadas en tus Cartas virtuales',
          best.length ? ` · ${best.map((c) => (c.foil ? 'foil ' : '') + (c.printedName || c.name)).slice(0, 3).join(', ')}` : ''),
        more ? h('button', { class: 'gem', onClick: () => { idx++; showPack(); } }, `Abrir el siguiente (${idx + 2}/${packs.length})`) : null,
        h('button', { class: 'gem bronze', onClick: () => { close(); window.dispatchEvent(new CustomEvent('invoka:virtual')); } }, icon('book'), 'Ver en la biblioteca'),
        h('button', { class: 'act', onClick: close }, more ? 'Más tarde' : 'Volver a la tienda'));
    }
  }

  showPack();
}
