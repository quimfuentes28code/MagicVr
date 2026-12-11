// Extras de la Biblioteca:
//   📊 Estadísticas de la colección (valor, cartas más caras, colores, tipos,
//      curva, rareza) y álbum por ediciones con el % completado de cada una.
//   🛒 Lo que le falta a un mazo (las cartas que no tienes en la colección) con precio.
//   🎲 Probar el mazo: robar una mano inicial, mulligan y robar turno a turno.
//   📥 Importar un mazo pegando su lista (Arena, Moxfield, Archidekt…).

import { h, clear, sheet, toast, manaColor } from './dom.js';
import { libApi as L } from './library.js';
import { getPrices, getPrintInfo, getSets, printIdOf, mainPrice, euros, printIdsBySetNumber } from '../prices.js';
import { cmSearch } from './price.js';
import { loadCardDb, cardDbReady, cardByName, imageUrl } from '../carddb.js';
import { missingOf, libraryOf, shuffle, parseDeckList } from '../decklist.js';
import { deckFromUrl, sourceOf } from '../deckurl.js';
import { tipSeen, markSeen } from './guide.js';

export { missingOf };

const COLOR_NAME = { W: 'Blanco', U: 'Azul', B: 'Negro', R: 'Rojo', G: 'Verde', C: 'Incoloro', M: 'Multicolor' };
const TYPE_ORDER = [['Criaturas', /Creature/], ['Instantáneos', /Instant/], ['Conjuros', /Sorcery/], ['Encantamientos', /Enchantment/], ['Artefactos', /Artifact/], ['Planeswalkers', /Planeswalker/], ['Batallas', /Battle/], ['Tierras', /Land/]];
const RARITY = [['mythic', 'Mítica', '#d9622b'], ['rare', 'Rara', '#c9a227'], ['uncommon', 'Infrecuente', '#9aa7b4'], ['common', 'Común', '#5a5a5a'], ['special', 'Especial', '#8a4fb5'], ['bonus', 'Bonus', '#8a4fb5']];
const nameOf = (e) => e.printed || e.name;
const small = (url) => (url ? url.replace('/normal/', '/small/') : null);
const online = () => typeof navigator === 'undefined' || navigator.onLine !== false;

/** Barras horizontales: rows = [[etiqueta, valor, color?]]. */
function bars(rows, { total = null, fmt = (v) => v } = {}) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  const sum = total || rows.reduce((a, r) => a + r[1], 0) || 1;
  return h('div', { class: 'st-bars' }, rows.filter((r) => r[1]).map(([label, v, color]) => h('div', { class: 'st-bar' },
    h('span', { class: 'st-lab' }, label),
    h('span', { class: 'st-track' }, h('i', { style: { width: `${(v / max) * 100}%`, ...(color ? { background: color } : {}) } })),
    h('b', {}, fmt(v)), h('small', {}, `${Math.round((v / sum) * 100)}%`))));
}

// ============================================================ estadísticas

export function statsView() {
  const lib = L.reload();
  const entries = Object.entries(lib.collection);
  const all = entries.map(([, e]) => e);
  const total = all.reduce((a, e) => a + e.n, 0);
  const box = h('div', { class: 'deck-view parchment st-view' });
  if (!all.length) {
    box.append(h('p', { class: 'muted' }, 'Aún no tienes cartas en tu colección. Escanéalas en «Mi colección» y aquí verás cuánto vale, sus colores, sus ediciones y más.'));
    return box;
  }
  const nonLand = all.filter((e) => !/Land/.test(e.type));
  // colores (por copias)
  const col = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0, M: 0 };
  for (const e of nonLand) { const c = e.colors || []; if (!c.length) col.C += e.n; else if (c.length > 1) col.M += e.n; else col[c[0]] += e.n; }
  const types = TYPE_ORDER.map(([l, re]) => [l, all.filter((e) => re.test(e.type)).reduce((a, e) => a + e.n, 0)]);
  const curve = [0, 1, 2, 3, 4, 5, 6].map((k) => [k === 6 ? '6+' : String(k), nonLand.filter((e) => (k === 6 ? e.cmc >= 6 : Math.floor(e.cmc || 0) === k)).reduce((a, e) => a + e.n, 0)]);
  const decksUsing = (k) => lib.decks.filter((d) => d.cards[k]).length;
  const valueBox = h('div', { class: 'st-card' }, h('h4', {}, '💶 Valor'), h('p', { class: 'muted' }, online() ? 'Calculando precios…' : 'Sin conexión: no se pueden consultar los precios.'));
  const rarityBox = h('div', { class: 'st-card' }, h('h4', {}, '💎 Rareza'), h('p', { class: 'muted' }, online() ? 'Mirando las ediciones…' : 'Sin conexión.'));
  const albumBox = h('div', { class: 'st-card st-wide' }, h('h4', {}, '📚 Álbum por ediciones'), h('p', { class: 'muted' }, online() ? 'Mirando de qué edición es cada carta…' : 'Sin conexión.'));
  box.append(
    h('div', { class: 'st-top' },
      h('div', { class: 'st-num' }, h('b', {}, total), h('span', {}, 'cartas')),
      h('div', { class: 'st-num' }, h('b', {}, all.length), h('span', {}, 'distintas')),
      h('div', { class: 'st-num' }, h('b', {}, lib.decks.length), h('span', {}, 'mazos')),
      h('div', { class: 'st-num st-money' }, h('b', {}, '…'), h('span', {}, 'valor total'))),
    h('div', { class: 'st-grid' },
      valueBox,
      h('div', { class: 'st-card' }, h('h4', {}, '🎨 Colores'), bars(Object.entries(col).map(([c, v]) => [COLOR_NAME[c], v, c === 'M' ? 'linear-gradient(90deg,#d9ad55,#7a3fa0)' : manaColor(c === 'C' ? 'C' : c)]))),
      h('div', { class: 'st-card' }, h('h4', {}, '🃏 Tipos'), bars(types)),
      h('div', { class: 'st-card' }, h('h4', {}, '📈 Coste de maná (sin tierras)'), bars(curve)),
      rarityBox,
      albumBox));
  if (!online()) return box;

  getPrices(all).then((map) => {
    let sum = 0; let known = 0;
    const priced = [];
    for (const [k, e] of entries) {
      const m = mainPrice(map.get(printIdOf(e)));
      if (m && m.v != null) { sum += m.v * e.n; known += e.n; priced.push({ k, e, v: m.v }); }
    }
    priced.sort((a, b) => b.v - a.v);
    box.querySelector('.st-money b').textContent = euros(sum);
    const keys = priced.map((x) => x.k);
    clear(valueBox).append(h('h4', {}, '💶 Las más valiosas'),
      h('p', { class: 'muted' }, `${euros(sum)} en total` + (known < total ? ` (${known} de ${total} cartas con precio)` : '') + '. Precio de tendencia de Cardmarket.'),
      h('div', { class: 'st-top10' }, priced.slice(0, 10).map((x, i) => h('button', { class: 'st-row', onClick: () => L.openCard(x.k, keys) },
        h('span', { class: 'st-rank' }, i + 1),
        small(x.e.image) ? h('img', { src: small(x.e.image), alt: '', loading: 'lazy' }) : null,
        h('span', { class: 'st-name' }, nameOf(x.e), x.e.n > 1 ? h('small', {}, ` ×${x.e.n}`) : null, decksUsing(x.k) ? h('small', { class: 'muted' }, ` · en ${decksUsing(x.k)} mazo${decksUsing(x.k) > 1 ? 's' : ''}`) : null),
        h('b', {}, euros(x.v))))));
  });

  Promise.all([getPrintInfo(all), getSets()]).then(([info, sets]) => {
    // rareza
    const rar = {};
    for (const e of all) { const i = info.get(printIdOf(e)); if (i) rar[i.rarity] = (rar[i.rarity] || 0) + e.n; }
    clear(rarityBox).append(h('h4', {}, '💎 Rareza'), Object.keys(rar).length ? bars(RARITY.map(([k, l, c]) => [l, rar[k] || 0, c])) : h('p', { class: 'muted' }, 'No se ha podido consultar.'));
    // álbum: cartas distintas (número de coleccionista) de cada edición
    const bySet = new Map();
    for (const [k, e] of entries) {
      const i = info.get(printIdOf(e));
      if (!i) continue;
      const s = bySet.get(i.set) || { code: i.set, name: i.setName, nums: new Set(), copies: 0, keys: [] };
      s.nums.add(i.num); s.copies += e.n; s.keys.push(k);
      bySet.set(i.set, s);
    }
    const list = [...bySet.values()].map((s) => {
      const meta = sets.get(s.code) || {};
      return { ...s, size: meta.size || 0, icon: meta.icon, released: meta.released || '', have: s.nums.size };
    }).sort((a, b) => b.have - a.have || (b.released > a.released ? 1 : -1));
    if (!list.length) { clear(albumBox).append(h('h4', {}, '📚 Álbum por ediciones'), h('p', { class: 'muted' }, 'No se ha podido consultar.')); return; }
    let sort = 'have';
    const grid = h('div', { class: 'st-album' });
    const paint = () => {
      const l = [...list].sort(sort === 'pct' ? (a, b) => (b.size ? b.have / b.size : 0) - (a.size ? a.have / a.size : 0) : sort === 'new' ? (a, b) => (b.released > a.released ? 1 : -1) : (a, b) => b.have - a.have);
      clear(grid).append(l.map((s) => {
        const pct = s.size ? Math.min(100, Math.round((s.have / s.size) * 100)) : null;
        return h('button', { class: 'st-set', onClick: () => setSheet(s) },
          s.icon ? h('img', { class: 'st-seticon', src: s.icon, alt: '' }) : h('span', { class: 'st-seticon' }),
          h('span', { class: 'st-setname' }, h('b', {}, s.name), h('small', {}, `${s.code.toUpperCase()}${s.released ? ' · ' + s.released.slice(0, 4) : ''}`)),
          h('span', { class: 'st-setpct' }, h('span', { class: 'st-track' }, h('i', { style: { width: `${pct ?? 0}%` } })), h('small', {}, s.size ? `${s.have}/${s.size} · ${pct}%` : `${s.have} cartas`)));
      }));
    };
    const sortBtns = h('div', { class: 'lib-size' }, h('span', { class: 'lib-flabel' }, 'Ordenar'),
      [['have', 'Más cartas'], ['pct', '% completado'], ['new', 'Más nuevas']].map(([k, t]) => h('button', { class: 'lib-chip' + (k === sort ? ' on' : ''), onClick: (ev) => { sort = k; ev.target.parentNode.querySelectorAll('.lib-chip').forEach((b) => b.classList.toggle('on', b === ev.target)); paint(); } }, t)));
    clear(albumBox).append(h('h4', {}, `📚 Álbum por ediciones (${list.length})`), h('p', { class: 'muted' }, 'Cuántas cartas distintas tienes de cada edición. Toca una para verlas.'), sortBtns, grid);
    paint();
  });
  return box;
}

function setSheet(s) {
  const lib = L.reload();
  sheet(h('div', {},
    h('h3', {}, s.name),
    h('p', { class: 'muted' }, `${s.have}${s.size ? ' de ' + s.size : ''} cartas distintas · ${s.copies} copias en total.`),
    h('div', { class: 'deck-grid st-setgrid' }, s.keys.filter((k) => lib.collection[k]).map((k) => L.cardTile(lib.collection[k], () => L.openCard(k, s.keys))))));
}

// ============================================================ lo que falta

export function missingSheet(deck) {
  const lib = L.reload();
  const miss = missingOf(deck, lib.collection);
  const box = h('div', { class: 'st-miss' }, h('h3', {}, '🛒 Lo que le falta al mazo'));
  if (!miss.length) { box.append(h('p', {}, 'Tienes todas las cartas de este mazo en tu colección. ¡A jugar!')); sheet(box); return; }
  const totalEl = h('p', { class: 'muted' }, `${miss.reduce((a, x) => a + x.miss, 0)} cartas que no tienes en tu colección.` + (online() ? ' Calculando precio…' : ''));
  const rows = h('div', { class: 'st-top10' });
  const paint = (map) => clear(rows).append(miss.map((x) => {
    const m = map ? mainPrice(map.get(printIdOf(x.e))) : null;
    return h('div', { class: 'st-row' },
      small(x.e.image) ? h('img', { src: small(x.e.image), alt: '', loading: 'lazy' }) : null,
      h('span', { class: 'st-name' }, `${x.miss}× ${nameOf(x.e)}`),
      h('b', {}, m ? m.txt : ''),
      h('a', { class: 'act small', href: cmSearch(x.e.name), target: '_blank', rel: 'noopener' }, 'Cardmarket'));
  }));
  paint(null);
  box.append(totalEl, rows,
    h('div', { class: 'row-btns' },
      h('button', { class: 'act', onClick: () => {
        const text = miss.map((x) => `${x.miss} ${x.e.name}`).join('\n');
        (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast('Lista copiada: pégala en Cardmarket («Wants») o en tu tienda.')).catch(() => toast(text));
      } }, '📋 Copiar la lista'),
      h('button', { class: 'act', onClick: () => {
        for (const x of miss) { const k = L.keyOf(x.e); const c = lib.collection[k]; if (c) c.n += x.miss; else lib.collection[k] = { ...x.e, n: x.miss }; }
        L.save(); toast('Añadidas a tu colección.'); close();
      } }, '✔ Ya las tengo: añadir a la colección')));
  const close = sheet(box);
  if (online()) getPrices(miss.map((x) => x.e)).then((map) => {
    let sum = 0;
    for (const x of miss) { const m = mainPrice(map.get(printIdOf(x.e))); if (m && m.v != null) sum += m.v * x.miss; }
    totalEl.textContent = `${miss.reduce((a, x) => a + x.miss, 0)} cartas que no tienes · unos ${euros(sum)} en Cardmarket.`;
    paint(map);
  });
}

// ============================================================ probar el mazo

export function playtest(deck, onBack) {
  const lib0 = libraryOf(deck);
  if (lib0.length < 8) { toast('El mazo necesita al menos 8 cartas para probarlo.', 'warn'); return; }
  let libr; let hand; let mull; let turn;
  const handEl = h('div', { class: 'pt-hand' });
  const info = h('p', { class: 'pt-info' });
  const reset = (m = 0) => { libr = shuffle([...lib0]); hand = libr.splice(0, 7); mull = m; turn = 0; paint(); };
  const paint = () => {
    const lands = hand.filter((x) => /Land/.test(x.e.type)).length;
    const keep = 7 - mull;
    info.textContent = `${turn ? `Turno ${turn + 1}` : 'Mano inicial'} · ${hand.length} cartas · ${lands} tierra${lands === 1 ? '' : 's'} · quedan ${libr.length} en la biblioteca`
      + (mull && !turn ? ` · mulligan ${mull}: al quedártela, devuelve ${mull} carta${mull > 1 ? 's' : ''} al fondo (te quedas ${keep})` : '')
      + (!turn ? (lands < 2 ? ' · ⚠ pocas tierras' : lands > 5 ? ' · ⚠ demasiadas tierras' : ' · ✔ buena cantidad de tierras') : '');
    clear(handEl).append(hand.map((x, i) => h('button', { class: 'pt-card', title: 'Tócala para verla en grande', onClick: () => cardBig(x.e) },
      x.e.image ? h('img', { src: x.e.image, alt: nameOf(x.e) }) : h('span', { class: 'lib-noimg' }, nameOf(x.e)),
      mull && !turn ? h('span', { class: 'pt-bottom', title: 'Devolver al fondo', onClick: (ev) => { ev.stopPropagation(); libr.push(hand.splice(i, 1)[0]); mull -= 1; paint(); } }, '⤓') : null)));
  };
  const cardBig = (e) => sheet(h('div', { class: 'pt-big' }, e.image ? h('img', { src: e.image.replace('/normal/', '/large/'), alt: nameOf(e) }) : h('h3', {}, nameOf(e))));
  const body = h('div', { class: 'deck-view parchment pt-view' },
    h('div', { class: 'lib-head' }, h('b', { class: 'pt-title' }, `🎲 Probar «${deck.name}»`)),
    h('p', { class: 'muted' }, 'Roba una mano al azar como en una partida. Mira si tendrías tierras y jugadas para los primeros turnos.'),
    info,
    h('div', { class: 'lib-actions' },
      h('button', { class: 'gem small', onClick: () => { if (!libr.length) return; turn += 1; hand.push(libr.shift()); paint(); } }, '➕ Robar carta'),
      h('button', { class: 'gem small bronze', onClick: () => reset(Math.min(6, mull + 1)) }, '↻ Mulligan'),
      h('button', { class: 'gem small bronze', onClick: () => reset(0) }, '🎲 Mano nueva'),
      h('button', { class: 'gem small bronze', onClick: () => simulate() }, '📊 Probar 1.000 manos')),
    handEl);
  const simulate = () => {
    const N = 1000;
    let ok = 0; let few = 0; let many = 0; let sum = 0;
    for (let i = 0; i < N; i++) {
      const l = shuffle([...lib0]).slice(0, 7).filter((x) => /Land/.test(x.e.type)).length;
      sum += l; if (l < 2) few++; else if (l > 5) many++; else ok++;
    }
    sheet(h('div', {}, h('h3', {}, '📊 1.000 manos iniciales'),
      h('p', {}, `De media salen ${(sum / N).toFixed(1)} tierras en la mano inicial.`),
      bars([['2 a 5 tierras (buena)', ok, '#4f8a3a'], ['0 o 1 tierra', few, '#a33'], ['6 o 7 tierras', many, '#a37a2a']], { total: N }),
      h('p', { class: 'muted' }, ok / N >= 0.8 ? '✔ El número de tierras está bien equilibrado.' : few > many ? 'Muchas manos se quedan cortas de tierras: plantéate poner 1 o 2 más.' : 'Muchas manos salen inundadas de tierras: plantéate quitar 1 o 2.')));
  };
  clear(L.root).append(L.shell(`Probar ${deck.name}`, onBack, h('div', { class: 'book' }, body)));
  reset(0);
}

// ============================================================ importar

export function importDialog() {
  const area = h('textarea', { class: 'field-input st-import', placeholder: '4 Lightning Bolt\n4 Monastery Swiftspear\n20 Mountain\n\n(o el texto exportado de Arena, Moxfield, Archidekt…)' });
  const name = h('input', { class: 'field-input', placeholder: 'Nombre del mazo', maxLength: 40, value: 'Mazo importado' });
  const msg = h('p', { class: 'muted' }, 'Pega el enlace o la lista. Las cartas que no tengas no se añaden a tu colección: después verás «Lo que falta».');
  const link = h('input', { class: 'field-input', type: 'url', inputMode: 'url', placeholder: 'https://www.moxfield.com/decks/…', autocomplete: 'off' });
  const fetchBtn = h('button', { class: 'act primary', onClick: () => bring() }, '🔗 Traer mazo');
  let fetched = null; // lo traído del enlace (con la edición exacta de cada carta)
  const toText = (cards) => cards.map((c) => `${c.n} ${c.name}${c.set ? ` (${c.set.toUpperCase()})${c.cn ? ' ' + c.cn : ''}` : ''}${c.cmd ? ' *CMDR*' : ''}`).join('\n');
  async function bring(url = link.value.trim()) {
    if (!url) { link.focus(); return; }
    fetchBtn.disabled = true; msg.textContent = 'Trayendo el mazo…';
    try {
      const d = await deckFromUrl(url);
      fetched = d;
      area.value = toText(d.cards);
      if (d.name) name.value = d.name.slice(0, 40);
      msg.textContent = `✔ ${d.cards.reduce((a, c) => a + c.n, 0)} cartas traídas de ${d.site}${d.format === 'commander' ? ' (Commander)' : ''}. Revisa la lista y pulsa «Importar».`;
    } catch (e) { msg.textContent = '⚠ ' + e.message; }
    fetchBtn.disabled = false;
  }
  link.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); bring(); } });
  // si pegan un enlace en el cuadro de la lista, también vale
  area.addEventListener('paste', () => setTimeout(() => { const v = area.value.trim(); if (!/\n/.test(v) && sourceOf(v)) { link.value = v; area.value = ''; bring(v); } }, 0));
  const firstTime = !tipSeen('import-howto');
  const howTo = h('details', { class: 'howto', open: firstTime },
    h('summary', {}, '¿Cómo funciona?'),
    h('ol', {},
      h('li', {}, 'En la web del mazo (Moxfield, Archidekt…), abre el mazo y copia la dirección de la página: «Compartir» → «Copiar enlace», o la barra de direcciones.'),
      h('li', {}, 'Pégala aquí abajo y pulsa «🔗 Traer mazo». La lista aparece en el cuadro grande.'),
      h('li', {}, 'Revisa el nombre y la lista, y pulsa «Importar». Se guardan también las ediciones exactas si la web las da.')),
    h('p', { class: 'muted small' }, '¿No funciona el enlace? En la web del mazo usa «Exportar» → texto (Arena o MTGO), cópialo y pégalo en el cuadro grande: funciona igual.'));
  if (firstTime) markSeen('import-howto'); // la explicación sólo se abre sola la primera vez
  const close = sheet(h('div', {},
    h('h3', {}, '📥 Importar un mazo'),
    howTo,
    h('label', { class: 'field-label' }, 'Desde un enlace (Moxfield, Archidekt, MTGGoldfish, TappedOut, Deckstats, MTGTop8, AetherHub, Scryfall)'),
    h('div', { class: 'st-linkrow' }, link, fetchBtn),
    h('label', { class: 'field-label', style: { marginTop: '10px', display: 'block' } }, 'Nombre'), name,
    h('label', { class: 'field-label', style: { marginTop: '10px', display: 'block' } }, 'O pega la lista de cartas'), area, msg,
    h('div', { class: 'actions', style: { marginTop: '12px' } },
      h('button', { class: 'act primary', onClick: async () => {
        const rows = parseDeckList(area.value);
        if (!rows.length) { msg.textContent = 'No he encontrado ninguna carta en el texto.'; return; }
        if (!cardDbReady()) { msg.textContent = 'Abriendo la base de cartas…'; try { await loadCardDb(); } catch { msg.textContent = 'No se pudo cargar la base de cartas.'; return; } }
        // la edición exacta de cada carta: la que trajo el enlace o la que pone la lista «(SET) número»
        const sids = new Map();
        if (fetched) for (const c of fetched.cards) if (c.sid) sids.set(c.name.toLowerCase(), c.sid);
        const withSet = rows.filter((r) => r.set && r.cn && !sids.has(r.name.toLowerCase()));
        if (withSet.length) {
          msg.textContent = 'Buscando las ediciones…';
          try { const m = await printIdsBySetNumber(withSet); for (const r of withSet) { const id = m.get(r.set + '/' + r.cn); if (id) sids.set(r.name.toLowerCase(), id); } } catch { /* sin conexión: la edición por defecto */ }
        }
        const lib = L.reload();
        const total = rows.reduce((a, r) => a + r.n, 0);
        const deck = L.newDeck(name.value.trim() || 'Mazo importado', total >= 90 || rows.some((r) => r.cmd) ? 'commander' : '1v1');
        const unknown = [];
        for (const r of rows) {
          const card = cardByName(r.name) || cardByName(r.name.split(' // ')[0]);
          if (!card) { unknown.push(r.name); continue; }
          // si ya la tienes en la colección, se usa tu edición
          const owned = Object.values(lib.collection).find((e) => e.id === card.id);
          const sid = sids.get(r.name.toLowerCase());
          const e = owned ? { ...owned } : L.entryOf(sid ? { ...card, image: imageUrl(sid) } : card);
          delete e.n;
          const k = L.keyOf(e);
          if (deck.cards[k]) deck.cards[k].n += r.n; else deck.cards[k] = { ...e, n: r.n };
          if (r.cmd && deck.format === 'commander') deck.commander = k;
        }
        L.save();
        close();
        toast(unknown.length ? `Importado. No he reconocido ${unknown.length}: ${unknown.slice(0, 4).join(', ')}${unknown.length > 4 ? '…' : ''}` : 'Mazo importado.', unknown.length ? 'warn' : undefined);
        L.deckScreen(deck.id);
      } }, 'Importar'),
      h('button', { class: 'act', onClick: () => close() }, 'Cancelar'))));
  setTimeout(() => link.focus(), 50);
}
