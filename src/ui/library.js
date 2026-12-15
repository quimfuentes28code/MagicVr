// Biblioteca: tus mazos y tu colección. Se rellenan escaneando las cartas con la
// cámara (una a una, en el círculo) o buscándolas en el grimorio. Se guarda en el
// propio dispositivo.

import { h, clear, sheet, lightbox, toast, manaColor, setText } from './dom.js';
import { icon } from './icons.js';
import { cardFace, cardSpotlight } from './cardview.js';
import { openPicker } from './picker.js';
import { startCamera, stopCamera, cameraSupported, cameraErrorText } from '../camera.js';
import { CardWatcher, preloadVision } from '../vision.js';
import { displayName } from '../engine/game.js';
import { cardByOracle, cardByName, loadTokenDb, searchTokens } from '../carddb.js';
import { lockOrientation, isPortrait } from '../orientation.js';
import { sfx } from './sfx.js';
import { buzz } from '../native.js';
import { creatorView, openBuilder, reviewSavedDeck } from './deckcreator.js';
import { reviewEnabled } from '../deckreview.js';
import { statsView, missingSheet, missingOf, playtest, importDialog } from './libextra.js';
import { priceWithLink, valueLine, priceBlock } from './price.js';
import { createTranslator, translatorControls } from './translator.js';
import { getPrice, getPrices, printIdOf, euros, PRICE_NOTE, entryUnit, foilCount, unitPrices } from '../prices.js';
import { SORTS, TYPES, COLORS, CMCS, PRICES, emptyFilter, activeCount, applyFilter, paginate, filterCounts } from '../libfilter.js';
import { typeEs } from '../translate.js';
import { progressOf, normProgress } from '../progress.js';
import { snapshot, removals, appendLog, restore } from '../removedlog.js';
import { commanderDeckReport, canPartner, canBeCommander } from '../commanderrules.js';
import { startRescan, claim, unclaim, missingOf as rescanMissing, summary as rescanSummary, removeMissing } from '../rescan.js';

const KEY = 'mtgvr-library';

// ------------------------------------------------------------ almacenamiento
// ¿se usaba la app antes de existir el Camino del Aprendiz? (entonces no se bloquea nada)
const usedBefore = () => { try { return !!(localStorage.getItem('mtgvr-name') || localStorage.getItem('mtgvr-settings-2')); } catch { return false; } };
function load() {
  let v = null;
  try {
    v = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!(v && Array.isArray(v.decks) && v.collection)) v = null;
  } catch { v = null; }
  v = v ? { deleted: [], ...v } : { decks: [], collection: {} };
  if (!v.progress) {
    v.progress = progressOf(v, usedBefore());
    try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* */ }
  }
  return v;
}
let lib = load();
// registro de cartas quitadas (para poder recuperarlas)
const RM_KEY = 'mtgvr-removed';
let snap = snapshot(lib.collection);
let removeWhy = '';
export function removedLog() { try { return JSON.parse(localStorage.getItem(RM_KEY) || '[]'); } catch { return []; } }
function setRemovedLog(v) { try { localStorage.setItem(RM_KEY, JSON.stringify(v)); } catch { /* */ } }
function trackRemovals(why) {
  const r = removals(snap, lib.collection, why);
  if (r.length) setRemovedLog(appendLog(removedLog(), r));
  snap = snapshot(lib.collection);
}
/** Las cambios dentro de fn que quiten cartas no se apuntan (p. ej. «Deshacer» un escaneo). */
function quietly(fn) { removeWhy = null; try { fn(); } finally { removeWhy = ''; } }
const saveHooks = new Set();
function save() {
  lib.updated = Date.now();
  if (removeWhy === null) snap = snapshot(lib.collection); else trackRemovals(removeWhy || 'quitada a mano');
  try { localStorage.setItem(KEY, JSON.stringify(lib)); } catch { toast('No se pudo guardar la biblioteca (¿memoria llena?).', 'warn'); }
  for (const fn of saveHooks) { try { fn(lib); } catch { /* */ } }
}

/** Para sincronizar con el perfil: leer, reemplazar y enterarse de cada cambio. */
export const getLibrary = () => lib;
export function setLibrary(v) {
  if (!v || !Array.isArray(v.decks)) return;
  lib = { decks: v.decks, collection: v.collection || {}, virtual: v.virtual || {}, tokens: v.tokens || {}, updated: v.updated || Date.now(), deleted: v.deleted || [], progress: progressOf(v) };
  trackRemovals('sincronización');
  try { localStorage.setItem(KEY, JSON.stringify(lib)); } catch { /* */ }
}
export function onLibrarySave(fn) { saveHooks.add(fn); return () => saveHooks.delete(fn); }

/** Progreso del jugador (camino, oro, victorias): va dentro de la biblioteca y se sincroniza con ella. */
export const getProgress = () => normProgress(lib.progress);
export function setProgress(p) { lib = load(); lib.progress = normProgress(p); save(); }

/** Cartas de sobres de la tienda: a las virtuales (las foil como foil) y el oro ya cobrado, de una vez. */
export function receivePack(cards, progress) {
  lib = load();
  const store = lib.virtual || (lib.virtual = {});
  for (const c of cards) addTo(store, c, 1, !!c.foil);
  lib.progress = normProgress(progress);
  save();
}

/** Datos mínimos de una carta para guardarla (con la imagen de SU edición). */
function entryOf(card) {
  return {
    id: card.id,
    name: card.name,
    printed: card.printedName || null,
    image: card.image || null,
    type: card.typeLine || card.type || '',
    cmc: card.cmc || 0,
    colors: card.colors || [],
    legendary: !!(card.isLegendary ?? card.legendary),
    creature: !!(card.isCreature ?? card.creature),
  };
}
const keyOf = (e) => e.id + '|' + (e.image || '');
const entryName = (e) => e.printed || e.name;

/** Carta completa (para ver su texto) a partir de lo guardado. */
function cardOfEntry(e) {
  const base = cardByOracle(e.id);
  return base ? { ...base, image: e.image || base.image } : null;
}

function addTo(store, card, n = 1, foil = false) {
  const e = entryOf(card);
  const k = keyOf(e);
  const cur = store[k];
  if (cur) cur.n += n;
  else store[k] = { ...e, n };
  if (foil && n > 0) store[k].foil = foilCount(store[k]) + n;
  if (store[k].n <= 0) delete store[k];
  else if (store[k].foil) store[k].foil = foilCount(store[k]);
  return k;
}
const countOf = (store) => Object.values(store).reduce((a, e) => a + e.n, 0);

function newDeck(name = 'Mazo nuevo', format = '1v1') {
  const d = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, format, cards: {}, commander: null, partner: null, created: Date.now() };
  lib.decks.unshift(d);
  save();
  return d;
}

/** Al meter una carta en un mazo, la colección tiene al menos esas copias. */
function syncCollection(deck, k) {
  const e = deck.cards[k];
  if (!e) return;
  const c = lib.collection[k];
  if (!c) { lib.collection[k] = { ...e }; delete lib.collection[k].foil; }
  else if (c.n < e.n) c.n = e.n;
}

// ------------------------------------------------------------- utilidades
const TYPE_GROUPS = [
  ['Criaturas', (e) => /Creature/.test(e.type)],
  ['Planeswalkers', (e) => /Planeswalker/.test(e.type)],
  ['Instantáneos y conjuros', (e) => /Instant|Sorcery/.test(e.type)],
  ['Artefactos y encantamientos', (e) => /Artifact|Enchantment|Battle/.test(e.type)],
  ['Tierras', (e) => /Land/.test(e.type)],
];
function groupOf(e) {
  const g = TYPE_GROUPS.find(([, f]) => f(e));
  return g ? g[0] : 'Otras';
}
function deckColors(deck) {
  const set = new Set();
  Object.values(deck.cards).forEach((e) => (e.colors || []).forEach((c) => set.add(c)));
  return ['W', 'U', 'B', 'R', 'G'].filter((c) => set.has(c));
}
const pips = (cols) => h('span', { class: 'lib-pips' }, cols.map((c) => h('span', { class: 'pip', style: { background: manaColor(c) } })));
const target = (deck) => (deck.format === 'commander' ? 100 : 60);

function cardTile(e, onClick, extra = null) {
  return h('button', { class: 'deck-card lib-card' + (foilCount(e) ? ' is-foil' : ''), onClick },
    e.image ? h('img', { class: 'lib-img', src: e.image.replace('/normal/', '/small/'), alt: entryName(e), loading: 'lazy' }) : h('div', { class: 'lib-noimg' }, entryName(e)),
    e.n > 1 ? h('span', { class: 'qty' }, '×' + e.n) : null,
    foilCount(e) ? h('span', { class: 'lib-foil', title: foilCount(e) === e.n ? 'Foil' : `${foilCount(e)} de ${e.n} foil` }, foilCount(e) === e.n ? '✨' : `✨${foilCount(e)}`) : null,
    extra);
}

// tamaño de las miniaturas (se recuerda): s / m / l
const SIZES = [['s', 'Pequeñas'], ['m', 'Medianas'], ['l', 'Grandes']];
let tileSize = 'm';
try { tileSize = localStorage.getItem('mtgvr-lib-size') || 'm'; } catch { /* */ }
function sizeControl() {
  const box = h('div', { class: 'lib-size', title: 'Tamaño de las cartas' });
  const paint = () => {
    document.querySelectorAll('.book').forEach((b) => { b.dataset.size = tileSize; });
    clear(box).append(h('span', { class: 'lib-flabel' }, 'Tamaño'), ...SIZES.map(([id, t]) => h('button', {
      class: 'lib-chip' + (tileSize === id ? ' on' : ''),
      onClick: () => { tileSize = id; try { localStorage.setItem('mtgvr-lib-size', id); } catch { /* */ } paint(); },
    }, t)));
  };
  paint();
  return box;
}

// ------------------------------------------------------------- pantallas
let root = null;
let goBack = null;
let shell = null; // (titulo, onBack, ...hijos) => pantalla

/** Abre la biblioteca. mount(el) pinta una pantalla; back vuelve al menú. */
export function openLibrary({ app, subScreen, onBack, tab = 'decks', kind = null, deckId = null, fix = false }) {
  if (deckId) {
    root = app; goBack = onBack; shell = subScreen; lib = load(); curTab = 'decks';
    deckScreen(deckId);
    if (fix) { const d = lib.decks.find((x) => x.id === deckId); if (d) fixSheet(d); }
    return;
  }
  if (kind) { collKind = kind; collPage = 0; selKey = null; try { sessionStorage.setItem(KIND_KEY, kind); } catch { /* */ } }
  root = app;
  goBack = onBack;
  shell = subScreen;
  libraryHome(tab);
}

let curTab = 'decks';
/** Pestaña abierta de la biblioteca (para la barra de navegación). */
export const libTab = () => curTab;
function libraryHome(tab = 'decks') {
  lib = load();
  curTab = tab;
  const tabs = h('div', { class: 'book-tabs' },
    h('button', { class: 'sigil-opt' + (tab === 'decks' ? ' on' : ''), onClick: () => libraryHome('decks') }, icon('cards'), `Mis mazos (${lib.decks.length})`),
    h('button', { class: 'sigil-opt' + (tab === 'coll' ? ' on' : ''), onClick: () => libraryHome('coll') }, icon('book'), `Mi colección (${countOf(lib.collection)})`),
    h('button', { class: 'sigil-opt' + (tab === 'creator' ? ' on' : ''), onClick: () => libraryHome('creator') }, '🧙 Creador de mazos'),
    h('button', { class: 'sigil-opt' + (tab === 'stats' ? ' on' : ''), onClick: () => libraryHome('stats') }, '📊 Estadísticas'));
  const body = tab === 'decks' ? decksView() : tab === 'creator' ? creatorView() : tab === 'stats' ? statsView() : collectionView();
  clear(root).append(shell('Biblioteca', goBack, h('div', { class: 'book', 'data-size': tileSize }, tabs, body)));
}

// Mis mazos en dos secciones: Commander (100 cartas) y Modern (60 cartas, el formato «Duelo» de la partida).
const FORMAT_LABEL = { commander: 'Commander', '1v1': 'Modern' };
function decksView() {
  const tile = (d) => {
    const n = countOf(d.cards);
    const cover = (d.commander && d.cards[d.commander]) || Object.values(d.cards)[0];
    return h('button', { class: 'lib-deck', onClick: () => deckScreen(d.id) },
      h('div', { class: 'lib-cover', style: cover && cover.image ? { backgroundImage: `url(${cover.image.replace('/normal/', '/art_crop/')})` } : {} }),
      h('div', { class: 'lib-deck-info' },
        h('b', {}, d.name),
        h('span', {}, `${FORMAT_LABEL[d.format] || 'Modern'} · ${n}/${target(d)} cartas`),
        pips(deckColors(d))));
  };
  const section = (format, title, sub, ico) => {
    const list = lib.decks.filter((d) => (format === 'commander' ? d.format === 'commander' : d.format !== 'commander'));
    return h('section', { class: 'lib-dsec' },
      h('h3', { class: 'lib-dsec-title' }, icon(ico), ` ${title} `, h('span', { class: 'lib-dsec-n' }, `(${list.length})`), h('small', { class: 'muted' }, sub)),
      h('div', { class: 'lib-decks' },
        h('button', { class: 'lib-deck lib-new', onClick: () => createDeckDialog(format) }, h('span', { class: 'plus' }, '+'), h('b', {}, `Nuevo mazo de ${title}`), h('span', {}, 'Escanea tus cartas una a una')),
        ...list.map(tile)));
  };
  return h('div', { class: 'deck-view parchment' },
    h('div', { class: 'lib-actions' },
      h('button', { class: 'gem small bronze', onClick: importDialog }, '📥 Importar mazo'),
      h('span', { class: 'muted' }, 'Desde un enlace (Moxfield, Archidekt…) o una lista')),
    section('commander', 'Commander', '100 cartas, una copia de cada', 'crown'),
    section('1v1', 'Modern', '60 cartas, hasta 4 copias', 'swords'),
    !lib.decks.length ? h('p', { class: 'muted', style: { marginTop: '12px' } }, 'Aún no tienes mazos. Crea uno y ve poniendo tus cartas en el círculo: cada carta reconocida se añade sola.') : null);
}

function createDeckDialog(initial = '1v1') {
  let format = initial;
  const name = h('input', { class: 'field-input', placeholder: 'Nombre del mazo', maxLength: 40, value: `Mazo ${lib.decks.length + 1}` });
  const segs = h('div', { class: 'seg' });
  const paint = () => clear(segs).append(
    h('button', { class: 'sigil-opt' + (format === '1v1' ? ' on' : ''), onClick: () => { format = '1v1'; paint(); } }, icon('swords'), 'Modern (60)'),
    h('button', { class: 'sigil-opt' + (format === 'commander' ? ' on' : ''), onClick: () => { format = 'commander'; paint(); } }, icon('crown'), 'Commander (100)'));
  paint();
  const close = sheet(h('div', {},
    h('h3', {}, 'Nuevo mazo'),
    h('label', { class: 'field-label' }, 'Nombre'), name,
    h('label', { class: 'field-label', style: { marginTop: '10px', display: 'block' } }, 'Formato'), segs,
    h('div', { class: 'actions', style: { marginTop: '14px' } },
      h('button', { class: 'act primary', onClick: () => { const d = newDeck(name.value.trim() || 'Mazo nuevo', format); close(); deckScreen(d.id); } }, 'Crear y empezar a escanear'))));
  setTimeout(() => name.select(), 80);
}

function deckScreen(id) {
  lib = load();
  curTab = 'decks';
  const deck = lib.decks.find((d) => d.id === id);
  if (!deck) return libraryHome('decks');
  const n = countOf(deck.cards);
  const missing = missingOf(deck, lib.collection);
  const groups = new Map();
  const entries = Object.entries(deck.cards).sort((a, b) => a[1].cmc - b[1].cmc || entryName(a[1]).localeCompare(entryName(b[1])));
  for (const [k, e] of entries) {
    if (k === deck.commander || k === deck.partner) continue;
    const g = groupOf(e);
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push([k, e]);
  }
  const order = [...TYPE_GROUPS.map(([g]) => g), 'Otras'];
  const cmd = deck.commander && deck.cards[deck.commander];
  const partner = cmd && deck.partner && deck.cards[deck.partner];
  const deckOrder = [...(cmd ? [deck.commander] : []), ...(partner ? [deck.partner] : []), ...order.filter((g) => groups.has(g)).flatMap((g) => groups.get(g).map(([k]) => k))];
  const name = h('input', { class: 'field-input lib-name', value: deck.name, maxLength: 40, onChange: (ev) => { deck.name = ev.target.value.trim() || deck.name; save(); } });
  const body = h('div', { class: 'deck-view parchment' },
    h('div', { class: 'lib-head' },
      name,
      h('span', { class: 'lib-count' + (n === target(deck) ? ' ok' : '') }, `${n}/${target(deck)}`),
      pips(deckColors(deck))),
    n ? h('div', { class: 'lib-value' }, valueLine(Object.values(deck.cards), 'El mazo vale')) : null,
    h('div', { class: 'lib-actions' },
      h('button', { class: 'gem small', onClick: () => scanScreen({ deckId: deck.id }) }, icon('eye'), 'Escanear cartas'),
      h('button', { class: 'gem small bronze', title: 'Escanear con el móvil en vertical', onClick: () => scanScreen({ deckId: deck.id, portrait: true }) }, '📱 En vertical'),
      h('button', { class: 'gem small bronze', onClick: () => openPicker((card) => { const k = addTo(deck.cards, card); syncCollection(deck, k); save(); toast(`${displayName(card)} añadida.`); deckScreen(id); }, { title: 'Añadir al mazo', confirmLabel: 'Añadir al mazo', showLands: true, price: true }) }, icon('grimoire'), 'Añadir buscando'),
      h('button', { class: 'gem small bronze', onClick: () => openBuilder(deck.id) }, '🧙 Creador'),
      reviewEnabled() && n >= 10 ? h('button', { class: 'gem small bronze', onClick: () => reviewSavedDeck(deck.id) }, '🧠 Revisión IA') : null,
      n >= 8 ? h('button', { class: 'gem small bronze', onClick: () => playtest(deck, () => deckScreen(id)) }, '🎲 Probar mano') : null,
      n >= 8 ? h('button', { class: 'gem small', onClick: () => window.dispatchEvent(new CustomEvent('invoka:play-deck', { detail: deck.id })) }, '▶ Jugar sin cámara') : null,
      missing.length ? h('button', { class: 'gem small bronze', onClick: () => missingSheet(deck) }, `🛒 Te faltan ${missing.reduce((a, x) => a + x.miss, 0)}`) : null,
      h('button', { class: 'gem small bronze', onClick: () => deckOptions(deck) }, icon('gear'), 'Opciones'),
      n ? sizeControl() : null),
    deck.format === 'commander' ? commanderCheck(deck) : null,
    cmd ? [h('h3', { class: 'lib-group' }, partner ? 'Comandantes' : 'Comandante'), h('div', { class: 'deck-grid' },
      cardTile(cmd, () => entrySheet(deck, deck.commander, deckOrder), h('span', { class: 'lib-crown' }, icon('crown'))),
      partner ? cardTile(partner, () => entrySheet(deck, deck.partner, deckOrder), h('span', { class: 'lib-crown' }, icon('crown'))) : null)] : null,
    order.filter((g) => groups.has(g)).map((g) => [
      h('h3', { class: 'lib-group' }, `${g} (${groups.get(g).reduce((a, [, e]) => a + e.n, 0)})`),
      h('div', { class: 'deck-grid' }, groups.get(g).map(([k, e]) => cardTile(e, () => entrySheet(deck, k, deckOrder)))),
    ]),
    !n ? h('p', { class: 'muted', style: { marginTop: '12px' } }, 'Mazo vacío. Pulsa «Escanear cartas» y ve poniéndolas en el círculo, una detrás de otra.') : null);
  clear(root).append(shell(deck.name, () => libraryHome('decks'), h('div', { class: 'book', 'data-size': tileSize }, body)));
}

function deckOptions(deck) {
  const close = sheet(h('div', {},
    h('h3', {}, deck.name),
    h('div', { class: 'actions' },
      h('button', { class: 'act', onClick: () => { deck.format = deck.format === 'commander' ? '1v1' : 'commander'; if (deck.format !== 'commander') { deck.commander = null; deck.partner = null; } save(); close(); deckScreen(deck.id); } },
        deck.format === 'commander' ? 'Cambiar a Modern (60 cartas)' : 'Cambiar a Commander (100 cartas)'),
      h('button', { class: 'act', onClick: () => { const copy = JSON.parse(JSON.stringify(deck)); copy.id = Date.now().toString(36); copy.name = deck.name + ' (copia)'; lib.decks.unshift(copy); save(); close(); deckScreen(copy.id); } }, 'Duplicar mazo'),
      h('button', { class: 'act', onClick: () => { close(); exportDeck(deck); } }, 'Copiar lista de cartas'),
      h('button', { class: 'act danger', onClick: () => { if (!confirm(`¿Borrar el mazo «${deck.name}»? Las cartas siguen en tu colección.`)) return; lib.decks = lib.decks.filter((d) => d.id !== deck.id); lib.deleted = [...(lib.deleted || []), deck.id].slice(-200); save(); close(); libraryHome('decks'); } }, 'Borrar mazo'))));
}

function exportDeck(deck) {
  const lines = Object.entries(deck.cards).map(([k, e]) => `${e.n} ${e.name}${k === deck.commander || k === deck.partner ? ' *CMDR*' : ''}`);
  const text = lines.join('\n');
  (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject())
    .then(() => toast('Lista copiada: puedes pegarla en Moxfield, Archidekt…'))
    .catch(() => sheet(h('div', {}, h('h3', {}, 'Lista del mazo'), h('textarea', { class: 'field-input', style: { height: '50vh', width: '100%' } }, text))));
}

function entrySheet(deck, k, keys = null) {
  if (!deck.cards[k]) return;
  let changed = false;
  browseCards({
    keys: keys || [k],
    start: k,
    exists: (key) => !!deck.cards[key],
    onClose: () => { if (changed) deckScreen(deck.id); },
    render: (key, rerender) => {
      const e = deck.cards[key];
      const card = cardOfEntry(e);
      const canCmd = deck.format === 'commander' && e.legendary && e.creature && key !== deck.partner;
      // Partner y variantes: un segundo comandante que forme pareja con el primero (702.124)
      const first = deck.commander && deck.cards[deck.commander] && cardOfEntry(deck.cards[deck.commander]);
      const canPair = deck.format === 'commander' && key !== deck.commander && first && card && canPartner(first, card);
      const drop = () => { if (deck.partner === key) deck.partner = null; if (deck.commander === key) { deck.commander = deck.partner || null; deck.partner = null; } };
      const act = (fn) => () => { fn(); changed = true; save(); rerender(); };
      return { card, entry: e, extra: [
        h('p', { class: 'muted' }, `En este mazo: ${e.n} ${e.n === 1 ? 'copia' : 'copias'}.` + (key === deck.commander ? ' Es tu comandante.' : key === deck.partner ? ' Es tu segundo comandante.' : '')),
        h('div', { class: 'row-btns' },
          h('button', { class: 'act', onClick: act(() => { e.n -= 1; if (e.n <= 0) { delete deck.cards[key]; drop(); } }) }, '−1'),
          h('button', { class: 'act', onClick: act(() => { e.n += 1; syncCollection(deck, key); }) }, '+1'),
          canCmd ? h('button', { class: 'act primary', onClick: act(() => { if (deck.commander === key) drop(); else { deck.commander = key; if (deck.partner && !canPartner(card, cardOfEntry(deck.cards[deck.partner]) || null)) deck.partner = null; } }) }, deck.commander === key ? 'Quitar de comandante' : 'Hacer comandante') : null,
          canPair ? h('button', { class: 'act primary', onClick: act(() => { deck.partner = deck.partner === key ? null : key; }) }, deck.partner === key ? 'Quitar de segundo comandante' : 'Hacer segundo comandante (Partner)') : null,
          h('button', { class: 'act danger', onClick: act(() => { delete deck.cards[key]; drop(); }) }, 'Quitar del mazo')),
      ] };
    },
  });
}

/**
 * Visor de cartas en grande: la carta ocupa la pantalla y su ficha va al lado.
 * keys: el orden de la lista que se está viendo; con ‹ › (o las flechas del teclado,
 * o deslizando) se pasa a la anterior / siguiente sin cerrar.
 * render(key, rerender) => { card, entry, extra }.
 */
function browseCards({ keys, start, exists, render, onClose }) {
  keys = keys.filter(exists);
  let idx = Math.max(0, keys.indexOf(start));
  const stage = h('div', { class: 'lb-stage' });
  const prev = h('button', { class: 'lb-nav lb-prev', title: 'Anterior (←)', 'aria-label': 'Anterior', onClick: () => go(-1) }, '‹');
  const next = h('button', { class: 'lb-nav lb-next', title: 'Siguiente (→)', 'aria-label': 'Siguiente', onClick: () => go(1) }, '›');
  const counter = h('div', { class: 'lb-count' });
  const box = h('div', { class: 'lb-wrap' }, stage, prev, next, counter);
  function go(d) {
    if (keys.length < 2) return;
    idx = (idx + d + keys.length) % keys.length;
    paint(d);
  }
  function paint(dir = 0) {
    keys = keys.filter(exists);
    if (!keys.length) { close(); return; }
    idx = Math.min(idx, keys.length - 1);
    const key = keys[idx];
    const { card, entry, extra } = render(key, () => paint());
    const view = card
      ? cardSpotlight(card, { image: entry.image, extra, name: entryName(entry), owned: entry.owned ? entry : null })
      : h('div', { class: 'spot' }, h('div', { class: 'spot-info parchment' }, h('h3', {}, entryName(entry)), extra));
    if (dir) view.classList.add(dir > 0 ? 'from-right' : 'from-left');
    clear(stage).append(view);
    const many = keys.length > 1;
    prev.hidden = next.hidden = !many;
    counter.textContent = many ? `${idx + 1} / ${keys.length}` : '';
  }
  let tx = null;
  let ty = 0;
  box.addEventListener('touchstart', (ev) => { const t = ev.touches[0]; tx = t.clientX; ty = t.clientY; }, { passive: true });
  box.addEventListener('touchend', (ev) => {
    if (tx == null) return;
    const t = ev.changedTouches[0];
    const dx = t.clientX - tx;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(t.clientY - ty)) go(dx < 0 ? 1 : -1);
    tx = null;
  });
  const close = lightbox(box, { onClose, keys: { ArrowLeft: () => go(-1), ArrowRight: () => go(1) } });
  paint();
  return close;
}

// filtros de la colección (se recuerdan mientras dure la sesión)
const FKEY = 'mtgvr-coll-filter';
let collFilter = null;
function loadFilter() {
  if (collFilter) return collFilter;
  try { collFilter = { ...emptyFilter(), ...JSON.parse(sessionStorage.getItem(FKEY) || '{}'), q: '' }; } catch { collFilter = emptyFilter(); }
  return collFilter;
}
const saveFilter = () => { try { sessionStorage.setItem(FKEY, JSON.stringify({ ...collFilter, q: '' })); } catch { /* */ } };

// Dos colecciones: tus cartas físicas (escaneadas o registradas) y las virtuales
// (de los sobres de la tienda, o añadidas para probarlas antes de comprarlas).
const KIND_KEY = 'mtgvr-coll-kind';
let collKind = 'phys';
try { collKind = sessionStorage.getItem(KIND_KEY) || 'phys'; } catch { /* */ }
const storeOf = (kind) => (kind === 'virt' ? (lib.virtual || (lib.virtual = {})) : kind === 'tok' ? (lib.tokens || (lib.tokens = {})) : lib.collection);
let viewMode = 'grid';
try { viewMode = localStorage.getItem('mtgvr-lib-view') || 'grid'; } catch { /* */ }
let collPage = 0;
let selKey = null;
const PER_PAGE = { s: 60, m: 36, l: 20 };
// con pantalla ancha: filtros a la izquierda y ficha de la carta a la derecha
const wideLib = () => typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(min-width: 1100px) and (min-height: 560px)').matches;
const COLOR_ICON = { W: '☀', U: '💧', B: '💀', R: '🔥', G: '🌳', C: '◇', M: '✦' };

function collectionView() {
  const kind = collKind;
  const store = storeOf(kind);
  const all = Object.entries(store);
  const f = loadFilter();
  const counts = filterCounts(all);
  const grid = h('div', { class: 'deck-grid lib-grid' });
  const shown = h('span', { class: 'lib-shown muted' });
  const pager = h('nav', { class: 'lib-pager' });
  const detail = h('aside', { class: 'lib-detail parchment' });
  let prices = null; // Map(scryfallId -> precio) cuando se sepan
  let order = [];
  const priceOf = (e) => (prices ? entryUnit(e, prices.get(printIdOf(e))) : null);
  const needPrice = () => f.sort.startsWith('price') || f.prices.length > 0 || viewMode === 'list';
  const open = (key) => {
    if (wideLib()) { selKey = key; paintDetail(); grid.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel')); const t = grid.querySelector(`[data-key="${CSS.escape(key)}"]`); if (t) t.classList.add('sel'); }
    else collectionSheet(key, order, kind);
  };
  const priceEl = (e) => { const p = priceOf(e); return h('span', { class: 'lib-price' + (p == null ? ' none' : '') }, p != null ? euros(p) : prices ? 's/p' : '…'); };
  const row = (key, e) => h('button', { class: 'lib-row' + (key === selKey ? ' sel' : '') + (foilCount(e) ? ' is-foil' : ''), 'data-key': key, onClick: () => open(key) },
    e.image ? h('img', { src: e.image.replace('/normal/', '/small/'), alt: '', loading: 'lazy' }) : h('span', { class: 'lib-row-noimg' }),
    h('span', { class: 'lib-row-name' }, entryName(e), foilCount(e) ? h('small', { class: 'foil-mark' }, ' ✨') : null),
    h('span', { class: 'lib-row-type' }, typeEs(e.type || '') || e.type || ''),
    h('span', { class: 'lib-row-cmc' }, e.cmc != null ? String(e.cmc) : ''),
    h('span', { class: 'lib-row-n' }, '×' + e.n),
    priceEl(e));
  const paint = () => {
    const list = applyFilter(all, f, priceOf);
    order = list.map(([key]) => key);
    const pg = paginate(list, collPage, PER_PAGE[tileSize] || 36);
    collPage = pg.page;
    const showP = needPrice();
    grid.className = 'deck-grid lib-grid' + (viewMode === 'list' ? ' as-list' : '');
    clear(grid).append(...pg.items.map(([key, e]) => (viewMode === 'list' ? row(key, e) : (() => {
      const t = cardTile(e, () => open(key), showP ? priceEl(e) : null);
      t.dataset.key = key;
      if (key === selKey) t.classList.add('sel');
      return t;
    })())));
    if (!list.length && all.length) grid.append(h('p', { class: 'muted' }, 'Ninguna carta cumple estos filtros.'));
    const copies = list.reduce((a, [, e]) => a + (e.n || 1), 0);
    shown.textContent = `${copies} ${copies === 1 ? 'carta' : 'cartas'} · ${list.length} distintas` + (list.length !== all.length ? ` (de ${all.length})` : '') + (needPrice() && !prices && all.length ? ' · cargando precios…' : '');
    // paginación: « ‹ 1 2 3 … 43 › »
    clear(pager);
    if (pg.pages > 1) {
      const go = (n) => { collPage = n; paint(); grid.scrollIntoView({ block: 'nearest' }); };
      const btn = (label, n, on = false, dis = false) => h('button', { class: 'lib-pg' + (on ? ' on' : ''), disabled: dis, onClick: () => go(n) }, label);
      const nums = new Set([0, pg.pages - 1, pg.page - 1, pg.page, pg.page + 1].filter((n) => n >= 0 && n < pg.pages));
      if (pg.page <= 2) [1, 2, 3].forEach((n) => n < pg.pages && nums.add(n));
      if (pg.page >= pg.pages - 3) [pg.pages - 2, pg.pages - 3].forEach((n) => n >= 0 && nums.add(n));
      const sorted = [...nums].sort((x, y) => x - y);
      pager.append(btn('«', 0, false, pg.page === 0), btn('‹', pg.page - 1, false, pg.page === 0));
      sorted.forEach((n, i) => { if (i && n - sorted[i - 1] > 1) pager.append(h('span', { class: 'lib-pg-gap' }, '…')); pager.append(btn(String(n + 1), n, n === pg.page)); });
      pager.append(btn('›', pg.page + 1, false, pg.page >= pg.pages - 1), btn('»', pg.pages - 1, false, pg.page >= pg.pages - 1));
    }
    setText(countBtn, activeCount(f) ? `⚙ Filtros (${activeCount(f)})` : '⚙ Filtros');
    resetBtn.disabled = !activeCount(f);
    if (wideLib()) { if (!selKey || !store[selKey]) selKey = order[0] || null; paintDetail(); }
  };
  // ficha de la carta elegida (pantalla ancha)
  const paintDetail = () => {
    const e = selKey && store[selKey];
    if (!e) { clear(detail).append(h('p', { class: 'muted' }, all.length ? 'Elige una carta para ver su ficha.' : '')); return; }
    const card = cardOfEntry(e);
    const key = selKey;
    const rerender = () => { save(); if (!store[key]) { selKey = null; libraryHome('coll'); return; } paint(); };
    const text = card && (card.printedText || card.oracle);
    clear(detail).append(
      h('button', { class: 'lib-detail-img', title: 'Ver en grande', onClick: () => collectionSheet(key, order, kind) },
        e.image ? h('img', { src: e.image, alt: entryName(e) }) : h('div', { class: 'lib-noimg' }, entryName(e)),
        foilCount(e) ? h('i', { class: 'lib-detail-foil' }) : null,
        h('span', { class: 'lib-detail-zoom' }, '🔍')),
      h('h3', {}, entryName(e)),
      card && card.printedName && card.printedName !== card.name ? h('div', { class: 'muted' }, card.name) : null,
      h('div', { class: 'lib-detail-type' }, (card && (card.printedType || card.typeLine)) || e.type),
      text ? h('div', { class: 'lib-detail-text' }, text) : null,
      priceBlock({ ...e, ...(card || {}), image: e.image, n: e.n, foil: e.foil || 0 }),
      h('div', { class: 'lib-detail-qty' },
        h('button', { class: 'act small', onClick: () => { e.n -= 1; if (e.n <= 0) delete store[key]; else if (e.foil) e.foil = foilCount(e); rerender(); } }, '−'),
        h('b', {}, `${e.n} ${e.n === 1 ? 'copia' : 'copias'}`),
        h('button', { class: 'act small', onClick: () => { e.n += 1; rerender(); } }, '+')),
      kind === 'phys' ? foilControl(e, rerender) : null,
      h('div', { class: 'lib-detail-acts' },
        lib.decks.length ? h('button', { class: 'act primary', onClick: () => addToDeckSheet(e) }, '🃏 Añadir a un mazo') : null,
        h('button', { class: 'act', onClick: () => deckWithCard(e) }, '⚔ Crear mazo con esta carta'),
        kind === 'virt' ? h('button', { class: 'act', onClick: () => moveToPhysical(key) }, '📷 Ya la tengo en físico') : null));
  };
  if (all.length && !(typeof navigator !== 'undefined' && navigator.onLine === false)) {
    getPrices(all.map(([, e]) => e)).then((m) => { prices = m; if (needPrice()) paint(); });
  }
  const refilter = () => { collPage = 0; saveFilter(); syncChecks(); paint(); };
  // panel de filtros: casillas con contador (tipo), iconos de color, coste y precio
  const checks = [];
  const syncChecks = () => checks.forEach((fn) => fn());
  const toggle = (field, id) => { f[field] = f[field].includes(id) ? f[field].filter((x) => x !== id) : [...f[field], id]; refilter(); };
  const group = (title, body, open = true) => h('details', { class: 'lib-fsec', open }, h('summary', {}, title), body);
  const typeList = h('div', { class: 'lib-fchecks' }, TYPES.map(([id, label]) => {
    const cb = h('input', { type: 'checkbox', onChange: () => toggle('types', id) });
    checks.push(() => { cb.checked = f.types.includes(id); });
    return h('label', { class: 'lib-fcheck' + (counts.types[id] ? '' : ' zero') }, cb, h('span', {}, label), h('small', {}, counts.types[id] || 0));
  }));
  const colorRow = h('div', { class: 'lib-fcolors' }, COLORS.map(([id, label]) => {
    const b = h('button', { class: 'lib-fcolor', 'data-c': id, title: `${label} (${counts.colors[id] || 0})`, 'aria-label': label, onClick: () => toggle('colors', id) },
      ['W', 'U', 'B', 'R', 'G'].includes(id) ? h('span', { class: 'pip', style: { background: manaColor(id) } }) : h('span', { class: 'lib-fcolor-ic' }, COLOR_ICON[id]));
    checks.push(() => b.classList.toggle('on', f.colors.includes(id)));
    return b;
  }));
  const chipRow = (field, opts) => h('div', { class: 'lib-chips' }, opts.map(([id, label]) => {
    const b = h('button', { class: 'lib-chip', onClick: () => toggle(field, id) }, label);
    checks.push(() => b.classList.toggle('on', f[field].includes(id)));
    return b;
  }));
  const resetBtn = h('button', { class: 'act small lib-freset', onClick: () => { Object.assign(f, emptyFilter(), { q: f.q, sort: f.sort }); refilter(); } }, '↺ Restablecer');
  const panel = h('div', { class: 'lib-filters lib-fpanel', hidden: !wideLib() && !activeCount(f) },
    h('div', { class: 'lib-fhead' }, h('b', {}, '⚲ Filtros'), resetBtn),
    group('Tipo de carta', typeList),
    group('Color', colorRow),
    group('Coste de maná', chipRow('cmc', CMCS.map((c) => [c, c]))),
    group('Precio', chipRow('prices', PRICES.map(([id, t]) => [id, t]))));
  syncChecks();
  const countBtn = h('button', { class: 'act small lib-fbtn', onClick: () => { panel.hidden = !panel.hidden; } });
  const sortSel = h('select', { class: 'field-input lib-sort', title: 'Ordenar', onChange: (ev) => { f.sort = ev.target.value; collPage = 0; saveFilter(); paint(); } },
    SORTS.map(([id, t]) => h('option', { value: id, selected: f.sort === id }, t)));
  const viewBtns = h('div', { class: 'lib-viewbtns' }, [['grid', '▦', 'Cuadrícula'], ['list', '☰', 'Lista']].map(([id, ic, t]) => h('button', {
    class: 'lib-vbtn' + (viewMode === id ? ' on' : ''), title: t, 'aria-label': t,
    onClick: (ev) => { viewMode = id; try { localStorage.setItem('mtgvr-lib-view', id); } catch { /* */ } viewBtns.querySelectorAll('.lib-vbtn').forEach((x) => x.classList.toggle('on', x === ev.currentTarget)); paint(); },
  }, ic)));
  const search = h('input', { class: 'field-input lib-search', type: 'search', placeholder: kind === 'tok' ? 'Buscar en tus fichas…' : kind === 'virt' ? 'Buscar en tus cartas virtuales…' : 'Buscar en tu colección…', value: f.q, onInput: (ev) => { f.q = ev.target.value; collPage = 0; paint(); } });
  const kindTabs = h('div', { class: 'lib-kinds' },
    h('button', { class: 'lib-kind' + (kind === 'phys' ? ' on' : ''), onClick: () => { setKind('phys'); } }, '📷 Cartas físicas', h('small', {}, countOf(lib.collection))),
    h('button', { class: 'lib-kind' + (kind === 'virt' ? ' on' : ''), onClick: () => { setKind('virt'); } }, '✨ Cartas virtuales', h('small', {}, countOf(storeOf('virt')))),
    h('button', { class: 'lib-kind' + (kind === 'tok' ? ' on' : ''), onClick: () => { setKind('tok'); } }, '🪙 Fichas', h('small', {}, countOf(storeOf('tok')))));
  const actions = kind === 'tok'
    ? h('div', { class: 'lib-actions' },
      h('button', { class: 'gem small', onClick: () => scanScreen({ collection: true }) }, icon('eye'), 'Escanear fichas'),
      h('button', { class: 'gem small bronze', onClick: () => tokenPicker() }, icon('grimoire'), 'Añadir ficha buscando'),
      h('span', { class: 'muted' }, 'Las fichas que escaneas se guardan aquí solas, con cuántas tienes de cada una.'))
    : kind === 'phys'
    ? h('div', { class: 'lib-actions' },
      h('button', { class: 'gem small', onClick: () => scanScreen({ collection: true }) }, icon('eye'), 'Escanear cartas'),
      h('button', { class: 'gem small bronze', title: 'Escanear con el móvil en vertical: para añadir cartas rápido al abrir un sobre', onClick: () => scanScreen({ collection: true, portrait: true }) }, '📱 En vertical'),
      removedLog().length ? h('button', { class: 'gem small bronze', title: 'Cartas que has quitado de tu colección: puedes recuperarlas', onClick: () => removedSheet() }, '♻️ Quitadas') : null,
      all.length ? h('button', { class: 'gem small bronze', title: 'Vuelve a pasar todas tus cartas: las que ya tienes se quedan igual, se añaden las nuevas y te digo las que faltan', onClick: () => rescanStart() }, loadRescan() ? '🔄 Seguir reescaneo' : '🔄 Reescanear') : null,
      h('button', { class: 'gem small bronze', onClick: () => openPicker((card) => { addTo(lib.collection, card); save(); toast(`${displayName(card)} añadida a tu colección.`); libraryHome('coll'); }, { title: 'Añadir a la colección', confirmLabel: 'Añadir', showLands: true, price: true }) }, icon('grimoire'), 'Añadir buscando'))
    : h('div', { class: 'lib-actions' },
      h('button', { class: 'gem small', onClick: () => openPicker((card) => { addTo(storeOf('virt'), card); save(); toast(`${displayName(card)} añadida a tus cartas virtuales.`); libraryHome('coll'); }, { title: 'Añadir carta virtual', confirmLabel: 'Añadir', showLands: true, price: true }) }, icon('grimoire'), 'Añadir carta virtual'),
      h('button', { class: 'gem small bronze', onClick: () => window.dispatchEvent(new CustomEvent('invoka:nav', { detail: 'shop' })) }, icon('chest'), 'Abrir sobres'),
      h('span', { class: 'muted' }, 'Para probar cartas en tus mazos antes de comprarlas.'));
  paint();
  const unique = new Set(all.map(([, e]) => e.id)).size;
  const empty = !all.length ? h('p', { class: 'muted lib-empty' }, kind === 'tok'
    ? 'Aún no tienes fichas. Escanéalas como cualquier carta (se reconocen solas) o añádelas con «Añadir ficha buscando».'
    : kind === 'virt'
    ? 'Aún no tienes cartas virtuales. Ábrelas en sobres de la tienda o añade la que quieras probar con «Añadir carta virtual».'
    : 'Tu colección está vacía. Escanea tus cartas (o crea mazos: sus cartas se añaden aquí solas).') : null;
  return h('div', { class: 'lib-cv' + (wideLib() ? ' wide' : '') },
    h('div', { class: 'lib-cv-top' },
      kindTabs,
      h('div', { class: 'lib-head' },
        h('span', {}, h('b', {}, countOf(store)), kind === 'tok' ? ` fichas · ${unique} distintas` : ` cartas · ${unique} distintas`, h('br'), valueLine(all.map(([, e]) => e), kind === 'virt' ? 'Valdrían' : kind === 'tok' ? 'Tus fichas valen' : 'Tu colección vale')),
        search)),
    actions,
    h('div', { class: 'lib-cv-body' },
      all.length ? panel : null,
      h('div', { class: 'lib-cv-main deck-view parchment' },
        all.length ? h('div', { class: 'lib-fbar' }, sortSel, viewBtns, countBtn, shown, sizeControl()) : null,
        grid, pager, empty),
      all.length && wideLib() ? detail : null));
}

function setKind(k) {
  collKind = k; collPage = 0; selKey = null;
  try { sessionStorage.setItem(KIND_KEY, k); } catch { /* */ }
  libraryHome('coll');
}

/** Añadir una ficha a mano: buscador de fichas y emblemas. */
async function tokenPicker() {
  await loadTokenDb();
  const input = h('input', { class: 'field-input', type: 'search', placeholder: 'Nombre o tipo: Soldado, Tesoro, Goblin, Clue…', autofocus: true });
  const grid = h('div', { class: 'pf-pickgrid' });
  const ES = { soldado: 'soldier', tesoro: 'treasure', pista: 'clue', comida: 'food', sangre: 'blood', espiritu: 'spirit', zombi: 'zombie', trasgo: 'goblin', elfo: 'elf', angel: 'angel', dragon: 'dragon', bestia: 'beast', saprolino: 'saproling', insecto: 'insect', gato: 'cat', ave: 'bird', pajaro: 'bird', lobo: 'wolf', emblema: 'emblem', copia: 'copy', mapa: 'map', poder: 'powerstone', piedra: 'powerstone', nutria: 'otter', conejo: 'rabbit', raton: 'mouse', rana: 'frog', ardilla: 'squirrel', murcielago: 'bat', vampiro: 'vampire', humano: 'human', caballero: 'knight', guerrero: 'warrior', elemental: 'elemental', construccion: 'construct', constructo: 'construct', thopter: 'thopter', fantasma: 'spirit', demonio: 'demon', serpiente: 'snake', pez: 'fish', planta: 'plant' };
  const paint = () => {
    const q = input.value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const list = searchTokens(ES[q] || ES[q.replace(/e?s$/, '')] || q, 60);
    clear(grid).append(...list.map((c) => h('button', { class: 'pf-pickcard', title: c.printedName || c.name, onClick: () => {
      addTo(storeOf('tok'), c); save(); toast(`Ficha añadida: ${c.printedName || c.name}.`); close(); setKind('tok');
    } }, h('img', { src: (c.image || '').replace('/normal/', '/small/'), alt: c.name, loading: 'lazy' }), h('small', {}, c.printedName || c.name))));
    if (!list.length) grid.append(h('p', { class: 'muted' }, q.length < 2 ? 'Escribe el nombre o el tipo de la ficha.' : 'No encuentro esa ficha.'));
  };
  input.addEventListener('input', paint);
  const close = sheet(h('div', { class: 'pf-picker' }, h('h3', {}, '🪙 Añadir ficha'), input, grid));
  paint();
  setTimeout(() => input.focus(), 50);
}

/** «Ya la tengo en físico»: pasa una copia de las virtuales a la colección. */
function moveToPhysical(key) {
  const v = storeOf('virt');
  const e = v[key];
  if (!e) return;
  const cur = lib.collection[key];
  if (cur) cur.n += 1; else { lib.collection[key] = { ...e, n: 1 }; delete lib.collection[key].foil; }
  e.n -= 1;
  if (e.n <= 0) delete v[key];
  save();
  toast(`${entryName(e)}: una copia pasa a tus cartas físicas.`);
  libraryHome('coll');
}

/** Mazo nuevo con esta carta (si es una criatura legendaria, de Commander y como comandante). */
function deckWithCard(e) {
  const cmd = e.legendary && e.creature;
  const d = newDeck(`Mazo de ${entryName(e)}`, cmd ? 'commander' : '1v1');
  const k = keyOf(e);
  d.cards[k] = { ...e, n: 1 };
  delete d.cards[k].foil;
  if (cmd) d.commander = k;
  save();
  toast(cmd ? `Mazo de Commander creado con ${entryName(e)} como comandante.` : `Mazo creado con ${entryName(e)}.`);
  deckScreen(d.id);
}

/** Casilla «Es foil» (y, con varias copias, cuántas lo son). */
function foilControl(e, onChange) {
  const f = foilCount(e);
  const set = (v) => { e.foil = Math.max(0, Math.min(e.n, v)); if (!e.foil) delete e.foil; onChange(); };
  const check = h('input', { type: 'checkbox', checked: f > 0, onChange: (ev) => set(ev.target.checked ? e.n : 0) });
  return h('div', { class: 'foil-ctl' + (f ? ' on' : '') },
    h('label', { class: 'foil-check' }, check, h('span', {}, e.n > 1 ? '✨ Tengo copias foil' : '✨ Es foil')),
    e.n > 1 && f ? h('span', { class: 'foil-n' },
      h('button', { class: 'act small', 'aria-label': 'Una foil menos', onClick: () => set(f - 1) }, '−'),
      h('b', {}, `${f} de ${e.n} foil`),
      h('button', { class: 'act small', 'aria-label': 'Una foil más', disabled: f >= e.n, onClick: () => set(f + 1) }, '+')) : null,
    h('small', { class: 'muted' }, f ? 'Las foil cuentan con su precio foil en el valor de tu colección.' : 'Márcala si tu carta es foil: se usará su precio foil.'));
}

/** Ficha de una carta de la colección, en grande (keys: orden de la lista que se ve). */
function collectionSheet(k, keys = null, kind = 'phys') {
  const store = storeOf(kind);
  if (!store[k]) return;
  let changed = false;
  let close = null;
  close = browseCards({
    keys: keys || [k],
    start: k,
    exists: (key) => !!store[key],
    onClose: () => { if (changed) libraryHome('coll'); },
    render: (key, rerender) => {
      const e = store[key];
      const inDecks = lib.decks.filter((d) => d.cards[key]).map((d) => `${d.name} (${d.cards[key].n})`);
      const setN = (n) => { changed = true; e.n = n; if (e.n <= 0) delete store[key]; else if (e.foil) e.foil = foilCount(e); save(); rerender(); };
      return { card: cardOfEntry(e), entry: { ...e, owned: true }, extra: [
        h('p', { class: 'muted' }, (kind === 'virt' ? 'Carta virtual. ' : '') + `Tienes ${e.n} ${e.n === 1 ? 'copia' : 'copias'}.` + (inDecks.length ? ` En tus mazos: ${inDecks.join(', ')}.` : '')),
        kind === 'phys' ? foilControl(e, () => { changed = true; save(); rerender(); }) : null,
        h('div', { class: 'row-btns' },
          h('button', { class: 'act', onClick: () => setN(e.n - 1) }, '−1'),
          h('button', { class: 'act', onClick: () => setN(e.n + 1) }, '+1'),
          lib.decks.length ? h('button', { class: 'act primary', onClick: () => { close(); addToDeckSheet(e); } }, 'Añadir a un mazo') : null,
          kind === 'virt' ? h('button', { class: 'act', onClick: () => { close(); moveToPhysical(key); } }, 'Ya la tengo en físico') : null),
      ] };
    },
  });
}

function addToDeckSheet(e) {
  const close = sheet(h('div', {},
    h('h3', {}, `Añadir ${entryName(e)} a…`),
    h('div', { class: 'actions' }, lib.decks.map((d) => h('button', { class: 'act', onClick: () => {
      const k = keyOf(e);
      if (d.cards[k]) d.cards[k].n += 1; else { d.cards[k] = { ...e, n: 1 }; delete d.cards[k].foil; }
      save(); close(); toast(`Añadida a ${d.name}.`);
    } }, `${d.name} (${countOf(d.cards)})`)))));
}

// ------------------------------------------------------------ escáner
/**
 * Pantalla de escaneo: la cámara con el círculo. Cada carta reconocida se añade
 * al mazo (o a la colección). Para varias copias: quita la carta y vuelve a ponerla
 * (o pulsa +1).
 */
// ------------------------------------------------------------ cartas quitadas
function removedSheet() {
  lib = load();
  let log = removedLog();
  const when = (t) => new Date(t).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const back = (items) => {
    for (const it of items) restore(lib.collection, it);
    const set = new Set(items);
    log = log.filter((x) => !set.has(x));
    setRemovedLog(log);
    quietly(save);
  };
  const list = h('div', { class: 'rs-list' });
  const paintList = () => clear(list).append(...log.slice(0, 300).map((it) => h('div', { class: 'rs-item rm-item' },
    it.e.image ? h('img', { src: it.e.image.replace('/normal/', '/small/'), alt: '', loading: 'lazy' }) : h('span', { class: 'rs-noimg' }),
    h('span', { class: 'rs-name' }, entryName(it.e), it.n > 1 ? h('b', {}, ' ×' + it.n) : null),
    h('small', { class: 'muted' }, `${it.why || 'quitada'} · ${when(it.t)}`),
    h('button', { class: 'act small', onClick: () => { back([it]); toast(`${entryName(it.e)} vuelve a tu colección.`); paintList(); } }, 'Recuperar'))));
  paintList();
  const close = sheet(h('div', { class: 'rs-report' },
    h('h3', {}, '♻️ Cartas quitadas de tu colección'),
    h('p', { class: 'muted' }, 'Cada carta que sale de tu colección se apunta aquí. Si alguna se quitó por error, recupérala.'),
    list,
    h('div', { class: 'actions' },
      h('button', { class: 'act primary', onClick: () => { const n = log.reduce((a, x) => a + x.n, 0); back(log.slice()); close(); libraryHome('coll'); toast(`Recuperadas ${n} cartas.`); } }, 'Recuperar todas'),
      h('button', { class: 'act', onClick: () => { close(); libraryHome('coll'); } }, 'Cerrar'))));
}

// ------------------------------------------------------------ reescaneo
// Se guarda en el dispositivo para poder seguir otro día (1000 cartas no se pasan de golpe).
const RS_KEY = 'mtgvr-rescan';
function loadRescan() { try { const v = JSON.parse(localStorage.getItem(RS_KEY) || 'null'); return v && v.base ? v : null; } catch { return null; } }
function saveRescan(st) { try { if (st) localStorage.setItem(RS_KEY, JSON.stringify(st)); else localStorage.removeItem(RS_KEY); } catch { /* */ } }

/** Botón «Reescanear»: empieza uno nuevo o sigue el que quedó a medias. */
function rescanStart(portrait = false) {
  const old = loadRescan();
  if (!old) { const st = startRescan(lib.collection); saveRescan(st); scanScreen({ collection: true, portrait, rescan: st }); return; }
  const s = rescanSummary(old, lib.collection);
  const close = sheet(h('div', {},
    h('h3', {}, '🔄 Reescaneo a medias'),
    h('p', {}, `Tienes un reescaneo empezado el ${new Date(old.t).toLocaleDateString('es-ES')}: ${s.scanned} cartas escaneadas (${s.already} ya las tenías, ${s.added} nuevas).`),
    h('div', { class: 'actions' },
      h('button', { class: 'act primary', onClick: () => { close(); scanScreen({ collection: true, portrait, rescan: old }); } }, 'Seguir donde lo dejé'),
      h('button', { class: 'act', onClick: () => { close(); rescanReport(old); } }, 'Ver el resultado'),
      h('button', { class: 'act', onClick: () => { close(); const st = startRescan(lib.collection); saveRescan(st); scanScreen({ collection: true, portrait, rescan: st }); } }, 'Empezar de nuevo'))));
}

/** Resultado: cuántas has pasado, cuántas son nuevas y cuáles de antes no han aparecido. */
function rescanReport(st) {
  lib = load();
  const s = rescanSummary(st, lib.collection);
  const miss = rescanMissing(st, lib.collection);
  const MAX = 300;
  const list = h('div', { class: 'rs-list' }, miss.slice(0, MAX).map((m) => {
    const e = lib.collection[m.key];
    if (!e) return null;
    return h('button', { class: 'rs-item', onClick: () => collectionSheet(m.key, miss.map((x) => x.key)) },
      e.image ? h('img', { src: e.image.replace('/normal/', '/small/'), alt: '', loading: 'lazy' }) : h('span', { class: 'rs-noimg' }),
      h('span', { class: 'rs-name' }, entryName(e)),
      h('small', { class: 'muted' }, m.seen ? `tenías ${m.had} · escaneada${m.seen > 1 ? 's' : ''} ${m.seen}` : m.had > 1 ? `tenías ${m.had}` : 'no ha aparecido'));
  }));
  const close = sheet(h('div', { class: 'rs-report' },
    h('h3', {}, '🔄 Resultado del reescaneo'),
    h('div', { class: 'rs-nums' },
      h('div', {}, h('b', {}, s.scanned), h('span', {}, 'escaneadas')),
      h('div', {}, h('b', {}, s.already), h('span', {}, 'ya las tenías')),
      h('div', { class: 'good' }, h('b', {}, s.added), h('span', {}, 'nuevas añadidas')),
      h('div', { class: s.missing ? 'bad' : 'good' }, h('b', {}, s.missing), h('span', {}, 'te faltan'))),
    h('p', {}, `Antes tenías ${s.before} cartas y has escaneado ${s.scanned}. ` + (s.missing
      ? `Estas ${s.missing === 1 ? 'carta no ha aparecido' : `${s.missing} cartas (${s.missingDistinct} distintas) no han aparecido`} en el reescaneo:`
      : 'Han aparecido todas las que tenías. ✔')),
    s.missing ? list : null,
    miss.length > MAX ? h('p', { class: 'muted' }, `Y ${miss.length - MAX} más.`) : null,
    h('div', { class: 'actions' },
      h('button', { class: 'act primary', onClick: () => { close(); scanScreen({ collection: true, rescan: st }); } }, 'Seguir reescaneando'),
      s.missing ? h('button', { class: 'act danger', onClick: () => {
        if (!confirm(`¿Quitar de tu colección las ${s.missing} cartas que no han aparecido? Tus mazos no cambian.`)) return;
        const n = removeMissing(st, lib.collection);
        removeWhy = 'reescaneo'; try { save(); } finally { removeWhy = ''; } saveRescan(null); close(); libraryHome('coll');
        toast(`Quitadas ${n} cartas de tu colección.`);
      } }, 'Quitar las que faltan') : null,
      h('button', { class: 'act', onClick: () => { saveRescan(null); close(); libraryHome('coll'); toast('Reescaneo terminado. Tu colección se queda como está.'); } }, 'Terminar y dejarlo así')),
    h('small', { class: 'muted' }, 'Si cierras esta ventana, el reescaneo se guarda y puedes seguirlo luego con «🔄 Reescanear».')));
}

function scanScreen({ deckId = null, collection = false, portrait = null, rescan = null }) {
  lib = load();
  // en vertical: el móvil en una mano y la carta en la otra (se recuerda la última elección)
  if (portrait == null) { try { portrait = localStorage.getItem('mtgvr-scan-portrait') === '1'; } catch { portrait = false; } }
  try { localStorage.setItem('mtgvr-scan-portrait', portrait ? '1' : '0'); } catch { /* */ }
  const deck = deckId ? lib.decks.find((d) => d.id === deckId) : null;
  // se busca cada vez: si la biblioteca se recarga (sincronización) no se pierde nada de lo escaneado
  const store0 = deck ? deck.cards : lib.collection;
  const S = () => { if (!deck) return lib.collection; const d = lib.decks.find((x) => x.id === deck.id); return d ? d.cards : store0; };
  const rs = deck ? null : rescan;
  const label = deck ? deck.name : rs ? 'Reescaneo de tu colección' : 'Mi colección';
  const video = h('video', { class: 'cam scan-cam', autoplay: true, muted: true, playsinline: true });
  const frame = h('div', { class: 'scan-frame' }, h('i', { class: 'c1' }), h('i', { class: 'c2' }), h('i', { class: 'c3' }), h('i', { class: 'c4' }));
  const status = h('div', { class: 'scan-status' }, 'Despertando el ojo arcano…');
  // sin recuadro (por defecto): la carta se busca en toda la imagen, en cualquier ángulo
  let free = true;
  try { free = localStorage.getItem('mtgvr-scan-frame') !== '1'; } catch { /* */ }
  const counter = h('div', { class: 'scan-count' });
  const recent = h('div', { class: 'scan-recent' });
  const outline = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  outline.setAttribute('class', 'card-outline');
  const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
  outline.append(poly);
  const history = []; // [{ k, name }]
  const paintCount = () => {
    const n = countOf(S());
    if (rs) { const r = rescanSummary(rs); counter.textContent = `${r.scanned} escaneadas · ${r.already} ya las tenías · ${r.added} nuevas`; return; }
    counter.textContent = deck ? `${n}/${target(deck)} cartas` : `${n} cartas en tu colección`;
  };
  const paintRecent = () => {
    const keys = [];
    for (let i = history.length - 1; i >= 0 && keys.length < 6; i--) if (!keys.includes(history[i].k)) keys.push(history[i].k);
    clear(recent).append(...keys.map((k, i) => {
      const hx = [...history].reverse().find((x) => x.k === k);
      const e = (hx && hx.tok ? storeOf('tok') : S())[k];
      if (!e) return null;
      const lastH = rs ? [...history].reverse().find((x) => x.k === k) : null;
      return h('div', { class: 'scan-item' + (i === 0 ? ' last' : '') },
        e.image ? h('img', { src: e.image.replace('/normal/', '/small/'), alt: '' }) : null,
        h('span', {}, entryName(e), lastH ? h('small', { class: 'rs-tag' + (lastH.old ? '' : ' new') }, lastH.old ? ` ya la tenías (${rs.claimed[k] || 0}/${rs.base[k] ? rs.base[k].n : 0})` : ' nueva') : null, !rs && e.n > 1 ? h('b', {}, ' ×' + e.n) : null, foilCount(e) ? h('b', { class: 'foil-mark' }, ' ✨' + (foilCount(e) < e.n ? foilCount(e) : '')) : null),
        priceWithLink(e),
        i === 0 ? h('button', { class: 'act small', onClick: () => { addCard(cardOfEntry(e) || e, true); } }, '+1') : null);
    }));
  };
  const flash = () => {
    sfx('play');
    buzz(30);
    frame.classList.remove('flash');
    void frame.offsetWidth;
    frame.classList.add('flash');
  };
  const addCard = (card, manual = false) => {
    // fichas (tokens) y emblemas: van a «Fichas», con su cuenta; nunca al mazo
    if (card.token) {
      if (deck) { if (!manual) status.textContent = `${displayName(card)} es una ficha: no va en el mazo. Se guarda en tus fichas desde «Mi colección».`; return; }
      const k = addTo(storeOf('tok'), card, 1);
      save();
      history.push({ k, tok: true });
      flash();
      paintRecent();
      if (!manual) status.textContent = `Ficha: ${displayName(card)} (tienes ${storeOf('tok')[k].n}). Pon la siguiente.`;
      return;
    }
    // reescaneo: si quedaba una copia de antes sin marcar, se marca y no se añade nada
    if (rs) {
      const e0 = entryOf(card);
      const had = claim(rs, keyOf(e0), e0.id);
      if (had) {
        history.push({ k: had, old: true });
        saveRescan(rs);
        flash();
        paintCount();
        paintRecent();
        if (!manual) status.textContent = `Ya la tenías: ${displayName(card)}. Pon la siguiente.`;
        return;
      }
    }
    const isFoil = !deck && scanFoil;
    const k = addTo(S(), card, 1, isFoil);
    if (deck) syncCollection(lib.decks.find((x) => x.id === deck.id) || deck, k);
    save();
    history.push({ k, foil: isFoil, new: !!rs });
    if (rs) { rs.added += 1; saveRescan(rs); }
    const hk = history[history.length - 1];
    getPrice(S()[k]).then((p) => { const u = unitPrices(p); const v = isFoil ? u.foil : u.normal; hk.v = v != null ? v : 0; paintValue(); });
    flash();
    paintCount();
    paintRecent();
    if (!manual) status.textContent = rs ? `Nueva: ${displayName(card)}. Añadida a tu colección.` : `Añadida: ${displayName(card)}. Quítala y pon la siguiente.`;
  };
  const sessionValue = h('div', { class: 'scan-value', title: PRICE_NOTE });
  const paintValue = () => {
    const sum = history.reduce((a, x) => a + (x.v || 0), 0);
    setText(sessionValue, history.some((x) => !x.old) ? `💶 Valor de lo añadido ahora: ${euros(sum)}` : '');
  };
  const undo = () => {
    const last = history.pop();
    if (last && last.old) { unclaim(rs, last.k); saveRescan(rs); paintCount(); paintRecent(); toast('Deshecho.'); return; }
    if (last && last.tok) { const t = storeOf('tok'); if (t[last.k]) { t[last.k].n -= 1; if (t[last.k].n <= 0) delete t[last.k]; } quietly(save); paintRecent(); toast('Deshecho.'); return; }
    if (!last || !S()[last.k]) return;
    if (last.new && rs) { rs.added = Math.max(0, rs.added - 1); saveRescan(rs); }
    S()[last.k].n -= 1;
    if (last.foil && S()[last.k].foil) S()[last.k].foil -= 1;
    if (S()[last.k].n <= 0) delete S()[last.k];
    else if (S()[last.k].foil != null) { S()[last.k].foil = foilCount(S()[last.k]); if (!S()[last.k].foil) delete S()[last.k].foil; }
    quietly(save);
    paintCount();
    paintRecent();
    paintValue();
    toast('Deshecho.');
  };
  let watcher = null;
  let trOff = null;
  const exit = () => {
    if (trOff) trOff();
    if (watcher) watcher.stop();
    stopCamera();
    if (portrait) lockOrientation('landscape');
    if (deck) deckScreen(deck.id); else libraryHome('coll');
    if (rs) rescanReport(rs);
  };
  const orientBtn = h('button', { class: 'act small scan-orient', title: portrait ? 'Volver a la pantalla en horizontal' : 'Escanear con el móvil en vertical' },
    portrait ? '🖥 Horizontal' : '📱 Vertical');
  orientBtn.addEventListener('click', () => {
    if (trOff) trOff();
    if (watcher) watcher.stop();
    stopCamera();
    if (portrait) lockOrientation('landscape');
    scanScreen({ deckId, collection, portrait: !portrait, rescan: rs });
  });
  const modeBtn = h('button', { class: 'act small scan-mode' });
  const paintMode = () => {
    setText(modeBtn, free ? '🎯 Usar recuadro' : '✋ Sin recuadro');
    modeBtn.title = free ? 'Leer sólo lo que esté dentro del recuadro' : 'Detectar la carta en cualquier parte de la imagen';
    screen.classList.toggle('free', free);
    hint.textContent = (rs ? 'Reescaneo: pasa todas tus cartas. Las que ya tenías no se suman; sólo se añaden las nuevas. Al acabar te digo cuáles faltan. ' : '') + (free ? 'Enseña las cartas a la cámara una a una, como te sea cómodo: no hace falta centrarlas ni ponerlas rectas. Para otra copia de la misma carta, quítala y vuelve a ponerla.' : 'Pon las cartas en el recuadro una a una. Para otra copia de la misma carta, quítala y vuelve a ponerla.');
  };
  modeBtn.addEventListener('click', () => {
    free = !free;
    try { localStorage.setItem('mtgvr-scan-frame', free ? '0' : '1'); } catch { /* */ }
    paintMode();
    if (watcher) watcher.setFree(free);
  });
  const hint = h('p', { class: 'muted' });
  // «Foil»: las cartas que se añadan mientras esté marcado cuentan como foil (sólo colección)
  let scanFoil = false;
  const foilBtn = deck ? null : h('button', { class: 'act small scan-foil', title: 'Las cartas que añadas mientras esté encendido se guardan como foil', 'aria-pressed': 'false', onClick: () => {
    scanFoil = !scanFoil;
    foilBtn.classList.toggle('on', scanFoil);
    foilBtn.setAttribute('aria-pressed', String(scanFoil));
    setText(foilBtn, scanFoil ? '✨ Foil: sí' : '✨ Foil: no');
    toast(scanFoil ? 'Las siguientes cartas se guardan como foil.' : 'Las siguientes cartas se guardan como normales.');
  } }, '✨ Foil: no');
  const screen = h('div', { class: 'scan-screen' + (portrait ? ' vertical' : '') },
    video, h('div', { class: 'cam-shade' }), frame, outline,
    h('div', { class: 'scan-top' },
      h('button', { class: 'rune-btn', onClick: exit }, icon('back')),
      h('div', {}, h('b', {}, label), counter),
      orientBtn),
    h('div', { class: 'scan-side' },
      status,
      hint,
      foilBtn ? h('div', { class: 'row-btns' }, modeBtn, foilBtn) : modeBtn,
      translatorControls(),
      recent,
      sessionValue,
      h('div', { class: 'row-btns' },
        h('button', { class: 'act', onClick: undo }, icon('undo'), 'Deshacer'),
        h('button', { class: 'act', onClick: () => openPicker((card) => addCard(card, true), { title: 'Añadir a mano', confirmLabel: 'Añadir', showLands: true, price: true }) }, icon('grimoire'), 'Buscar'),
        h('button', { class: 'act primary', onClick: exit }, 'Listo'))));
  clear(root).append(screen);
  paintCount();
  paintMode();
  if (portrait) {
    // con el móvil ya en vertical, la cámara llena la parte de arriba de la pantalla
    const fit = () => { if (!screen.isConnected) { window.removeEventListener('resize', fit); return; } if (isPortrait()) video.dataset.fit = 'cover'; else delete video.dataset.fit; };
    window.addEventListener('resize', fit);
    fit();
    lockOrientation('portrait');
  }

  const region = () => {
    const v = video.getBoundingClientRect();
    const r = frame.getBoundingClientRect();
    return { x: (r.left - v.left) / v.width, y: (r.top - v.top) / v.height, w: r.width / v.width, h: r.height / v.height };
  };
  if (!cameraSupported()) { status.textContent = 'Este navegador no permite usar la cámara: añade las cartas con «Buscar».'; return; }
  preloadVision();
  const translator = createTranslator(screen, video);
  trOff = translator.destroy;
  startCamera(video).then(() => {
    watcher = new CardWatcher(video, {
      free,
      getRegion: region,
      onCard: (card) => addCard(card),
      onState: ({ phase, text }) => { if (phase !== 'found') status.textContent = text; screen.dataset.phase = phase; },
      onOutline: (o) => {
        translator.update(o);
        if (!o) { outline.classList.remove('show'); return; }
        const v = video.getBoundingClientRect();
        const sr = screen.getBoundingClientRect();
        poly.setAttribute('points', o.pts.map((p) => `${v.left - sr.left + p.x * v.width},${v.top - sr.top + p.y * v.height}`).join(' '));
        outline.dataset.state = o.state;
        outline.classList.add('show');
      },
    });
    watcher.start();
  }).catch((e) => { status.textContent = cameraErrorText(e) + ' Puedes añadir las cartas con «Buscar».'; });
}


// ------------------------------------------------------------ jugar sin cámara
/** Aviso de las reglas de construcción de Commander (100 cartas, una copia, identidad de color). */
function commanderCheck(deck) {
  const v = virtualDeckOf(deck.id);
  if (!v || v.missing) return null;
  const rep = commanderDeckReport(v.cards, v.commander, v.partner);
  return rep.length
    ? h('div', { class: 'cmd-rules bad' },
      h('div', { class: 'cmd-rules-head' }, h('b', {}, '⚠ No cumple las reglas de Commander'),
        h('button', { class: 'act small primary', onClick: () => fixSheet(deck) }, '🔧 Arreglar el mazo')),
      h('ul', {}, rep.map((x) => h('li', {}, x.text))),
      h('p', { class: 'muted' }, 'Puedes jugarlo igual en partidas informales; para que sea legal, toca «Arreglar el mazo» y te digo qué cambiar.'))
    : h('div', { class: 'cmd-rules ok' }, '✔ Mazo legal en Commander: 100 cartas, una copia de cada y todo dentro de la identidad de color.');
}

const BASIC_OF = { W: 'Plains', U: 'Island', B: 'Swamp', R: 'Mountain', G: 'Forest' };
const keysNamed = (deck, name) => Object.keys(deck.cards).filter((k) => deck.cards[k].name === name);
const shownName = (deck, name) => { const k = keysNamed(deck, name)[0]; return k ? entryName(deck.cards[k]) : name; };

/** Hoja «Arreglar el mazo»: cada problema con lo que hay que cambiar y un botón para hacerlo. */
function fixSheet(deckRef) {
  // siempre el mazo actual (la biblioteca se recarga al repintar)
  const deck = lib.decks.find((d) => d.id === deckRef.id);
  if (!deck) return;
  const v = virtualDeckOf(deck.id);
  if (!v) return;
  const rep = commanderDeckReport(v.cards, v.commander, v.partner);
  let close;
  const done = (fn, msg) => () => {
    fn(); save(); close(); deckScreen(deck.id);
    const left = commanderDeckReport(...(() => { const w = virtualDeckOf(deck.id); return [w.cards, w.commander, w.partner]; })());
    if (left.length) fixSheet(deck); else toast('✔ ¡Mazo legal en Commander!', 'info');
    if (msg) toast(msg, 'info');
  };
  const drop = (name) => {
    for (const k of keysNamed(deck, name)) {
      delete deck.cards[k];
      if (deck.partner === k) deck.partner = null;
      if (deck.commander === k) { deck.commander = deck.partner || null; deck.partner = null; }
    }
  };
  const keepOne = (name) => {
    const ks = keysNamed(deck, name);
    const keep = ks.includes(deck.commander) ? deck.commander : ks.includes(deck.partner) ? deck.partner : ks[0];
    for (const k of ks) { if (k === keep) deck.cards[k].n = 1; else delete deck.cards[k]; }
  };
  const ident = [...new Set([...(v.commander?.colorIdentity || []), ...(v.partner?.colorIdentity || [])])];
  const basicsIn = () => Object.entries(deck.cards).filter(([, e]) => /\bBasic\b/.test(e.type || ''));
  const addBasics = (n) => {
    const names = ident.length ? ident.map((c) => BASIC_OF[c]) : ['Wastes'];
    for (let i = 0; i < n; i++) {
      const card = cardByName(names[i % names.length]);
      if (card) { const k = addTo(deck.cards, card); syncCollection(deck, k); }
    }
  };
  const removeBasics = (n) => {
    for (let i = 0; i < n; i++) {
      const b = basicsIn().sort((a, c) => c[1].n - a[1].n)[0];
      if (!b) return;
      b[1].n -= 1;
      if (b[1].n <= 0) delete deck.cards[b[0]];
    }
  };
  const legends = Object.entries(deck.cards).filter(([k, e]) => k !== deck.commander && canBeCommander(cardOfEntry(e))).slice(0, 12);
  const cardRow = (name, label, fn) => h('div', { class: 'fix-row' },
    h('button', { class: 'fix-name', onClick: () => { const k = keysNamed(deck, name)[0]; if (k) { close(); entrySheet(deck, k); } } }, shownName(deck, name)),
    h('button', { class: 'act small', onClick: done(fn) }, label));
  const block = (x) => {
    const head = h('p', { class: 'fix-what' }, x.text);
    if (x.kind === 'nocmd' || (x.kind === 'cmd' && x.cards[0] === v.commander?.name)) {
      return [head, h('p', { class: 'muted' }, 'Elige otro comandante del mazo:'),
        legends.length ? h('div', { class: 'row-btns' }, legends.map(([k, e]) => h('button', { class: 'act small', onClick: done(() => { deck.commander = k; deck.partner = null; }) }, entryName(e))))
          : h('p', { class: 'muted' }, 'No hay ninguna criatura legendaria en el mazo: añade una con «Añadir buscando».')];
    }
    if (x.kind === 'size') {
      const n = Math.abs(x.n);
      return [head, x.n < 0
        ? h('div', { class: 'row-btns' }, h('button', { class: 'act small primary', onClick: done(() => addBasics(n), `Añadidas ${n} tierras básicas.`) }, `Añadir ${n} tierra${n === 1 ? '' : 's'} básica${n === 1 ? '' : 's'} de tus colores`))
        : h('div', {}, h('p', { class: 'muted' }, `Quita ${n} carta${n === 1 ? '' : 's'}: toca la que quieras sacar en la lista del mazo y pulsa «−1». O, si te sobran tierras:`),
          basicsIn().reduce((a, [, e]) => a + e.n, 0) >= n ? h('button', { class: 'act small', onClick: done(() => removeBasics(n), `Quitadas ${n} tierras básicas.`) }, `Quitar ${n} tierra${n === 1 ? '' : 's'} básica${n === 1 ? '' : 's'}`) : null)];
    }
    if (x.kind === 'dup') return [head, x.cards.map((n) => cardRow(n, 'Dejar 1 copia', () => keepOne(n)))];
    if (x.kind === 'pair') return [head, cardRow(x.cards[0], 'Quitar de segundo comandante', () => { deck.partner = null; })];
    const why = x.kind === 'banned' ? 'Está prohibida en Commander' : x.kind === 'color' ? 'No es de los colores de tu comandante' : '';
    return [head, why ? h('p', { class: 'muted' }, why + ': sácala del mazo y pon otra en su lugar (o una tierra básica).') : null,
      x.cards.map((n) => cardRow(n, 'Quitar del mazo', () => drop(n)))];
  };
  close = sheet(h('div', { class: 'fix-sheet' },
    h('h3', {}, '🔧 Arreglar el mazo para Commander'),
    rep.length ? rep.map((x) => h('div', { class: 'fix-block' }, block(x))) : h('p', {}, '✔ El mazo ya cumple las reglas.'),
    h('p', { class: 'muted' }, 'Toca el nombre de una carta para verla. Después de quitar cartas, te faltarán: añade otras con «Añadir buscando» o con el botón de tierras básicas.'),
    h('button', { class: 'act', onClick: () => close() }, 'Cerrar')));
}

/** Un mazo guardado listo para jugarlo en virtual: una carta por copia y el comandante aparte. */
export function virtualDeckOf(id) {
  const deck = (lib.decks || []).find((d) => d.id === id);
  if (!deck) return null;
  const cards = [];
  let commander = null, partner = null, missing = 0;
  for (const [k, e] of Object.entries(deck.cards)) {
    const card = cardOfEntry(e);
    if (!card) { missing += e.n; continue; }
    if (k === deck.commander) { commander = card; if (e.n > 1) for (let i = 1; i < e.n; i++) cards.push(card); continue; }
    if (deck.commander && k === deck.partner) { partner = card; if (e.n > 1) for (let i = 1; i < e.n; i++) cards.push(card); continue; }
    for (let i = 0; i < e.n; i++) cards.push(card);
  }
  return { id: deck.id, name: deck.name, format: deck.format, cards, commander, partner, missing };
}
export const savedDecks = () => (lib.decks || []).map((d) => ({ id: d.id, name: d.name, format: d.format, n: Object.values(d.cards).reduce((a, e) => a + e.n, 0) }));

// ------------------------------------------------------------ para el creador de mazos
export const libApi = {
  get lib() { return lib; },
  reload() { lib = load(); return lib; },
  save, newDeck, addTo, keyOf, entryOf, cardOfEntry, countOf, entryName,
  deckScreen: (id) => deckScreen(id),
  openCard: (k, keys) => collectionSheet(k, keys),
  cardTile, target, syncCollection,
  home: (tab) => libraryHome(tab),
  get root() { return root; },
  get shell() { return shell; },
};
