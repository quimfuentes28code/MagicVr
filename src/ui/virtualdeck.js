// Jugar sin cámara: un mazo de tu biblioteca hecho virtual. La app baraja,
// roba tus 7 cartas, lleva tu mano y tu biblioteca, y tú juegas tocando las cartas.
// Las reglas son las mismas: el motor sigue llevando la partida (handCount, robos,
// descartes…) y aquí se convierte cada cambio en cartas concretas.

import { h, clear, sheet, toast, setText } from './dom.js';
import { cardInfo } from './cardview.js';
import { icon } from './icons.js';
import { player, displayName } from '../engine/game.js';

const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
let uidSeq = 1;
const withUid = (c) => ({ ...c, vuid: uidSeq++ });
const small = (url) => (url ? url.replace('/normal/', '/small/') : null);

/**
 * cards: cartas del mazo (una por copia, sin el comandante) · commander: carta o null
 * onPlay(card): juega la carta (el mismo camino que una carta vista por la cámara)
 */
export function createVirtualDeck({ session, cards, commander = null, partner = null, onPlay }) {
  const me = () => session.me;
  let library = shuffle(cards.map(withUid));
  let hand = library.splice(0, 7);
  let mulligans = 0;
  let started = false; // ya se ha quedado la mano
  let pending = null; // carta que se está jugando desde la mano
  let pendingAt = 0;
  let prevHC = 7;
  let discardOpen = false;
  let busy = false;
  let lastPlayed = null; // por si deshaces la jugada

  const bar = h('div', { class: 'vhand' });
  const libBtn = h('button', { class: 'vhand-lib rune-btn', title: 'Tu biblioteca', onClick: () => libraryMenu() });
  const wrap = h('div', { class: 'vdeck' }, libBtn, bar);

  function paint() {
    setText(libBtn, `📚 ${library.length}`);
    clear(bar).append(...hand.map((c) => h('button', { class: 'vcard' + (pending && pending.vuid === c.vuid ? ' playing' : ''), title: displayName(c), onClick: () => cardMenu(c) },
      small(c.image) ? h('img', { src: small(c.image), alt: displayName(c), draggable: 'false' }) : h('span', { class: 'vcard-name' }, displayName(c)))));
    bar.style.setProperty('--n', hand.length);
    bar.style.setProperty('--cols', hand.length > 12 ? 6 : hand.length > 8 ? 5 : 4);
  }

  /** Ficha de una carta de tu mano, con flechas para pasar a la anterior o la siguiente. */
  function cardMenu(c) {
    let idx = Math.max(0, hand.findIndex((x) => x.vuid === c.vuid));
    const body = h('div', { class: 'vcm' });
    let close;
    const go = (d) => { if (hand.length < 2) return; idx = (idx + d + hand.length) % hand.length; render(); };
    function render() {
      const card = hand[idx];
      if (!card) { close && close(); return; }
      for (const b of bar.children) b.classList.toggle('viewing', b === bar.children[idx]);
      clear(body).append(
        hand.length > 1 ? h('div', { class: 'vcm-nav' },
          h('button', { class: 'rune-btn vcm-arrow', 'aria-label': 'Carta anterior', onClick: () => go(-1) }, icon('back')),
          h('span', { class: 'vcm-count' }, `Carta ${idx + 1} de ${hand.length}`),
          h('button', { class: 'rune-btn vcm-arrow', 'aria-label': 'Carta siguiente', onClick: () => go(1) }, icon('forth'))) : null,
        cardInfo(card, h('div', { class: 'row-btns' },
          h('button', { class: 'act primary', onClick: () => { close(); play(card); } }, card.isLand ? 'Jugar tierra' : 'Jugar'),
          h('button', { class: 'act', onClick: () => { close(); discard(card, 'la descartas'); } }, 'Descartar'))));
    }
    const onKey = (ev) => {
      if (ev.target && /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName)) return;
      if (ev.key === 'ArrowLeft') { ev.preventDefault(); go(-1); }
      if (ev.key === 'ArrowRight') { ev.preventDefault(); go(1); }
    };
    // deslizar el dedo a los lados también pasa de carta
    let tx = null, ty = 0;
    body.addEventListener('touchstart', (ev) => { const t = ev.touches[0]; tx = t.clientX; ty = t.clientY; }, { passive: true });
    body.addEventListener('touchend', (ev) => {
      if (tx == null) return;
      const t = ev.changedTouches[0], dx = t.clientX - tx;
      if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(t.clientY - ty)) go(dx < 0 ? 1 : -1);
      tx = null;
    });
    document.addEventListener('keydown', onKey);
    close = sheet(body, { className: 'vcm-sheet', onClose: () => {
      document.removeEventListener('keydown', onKey);
      for (const b of bar.children) b.classList.remove('viewing');
    } });
    render();
  }

  function play(c) {
    if (!started) { toast('Primero decide si te quedas la mano.', 'info'); return; }
    pending = c; pendingAt = Date.now();
    paint();
    onPlay(c);
  }

  function discard(c, why) {
    const i = hand.findIndex((x) => x.vuid === c.vuid);
    if (i < 0) return;
    hand.splice(i, 1);
    prevHC = Math.max(0, prevHC - 1);
    session.dispatch({ t: 'zoneCard', card: strip(c), to: 'graveyard', fromHand: true, why });
    paint();
  }
  const strip = (c) => { const { vuid, ...rest } = c; return rest; };

  function drawN(n) {
    let got = 0;
    for (let i = 0; i < n; i++) {
      const c = library.shift();
      if (!c) { toast('No te quedan cartas en la biblioteca.', 'warn'); break; }
      hand.push(c); got++;
    }
    return got;
  }

  // ---------------------------------------------------------- sincronía con el motor
  let lastEvent = session.state.eventSeq || 0;
  let tutorOwed = 0; // cartas que el motor ya ha sumado a tu mano por un «busca…»: las eliges tú
  let scanSeen = 0, exileSeen = 0; // peticiones de la mesa ya atendidas
  const queue = []; // ventanas que esperan turno (una a la vez)
  let modalOpen = false;
  const later = (fn) => { queue.push(fn); pump(); };
  function pump() { if (modalOpen || !queue.length) return; modalOpen = true; const fn = queue.shift(); setTimeout(() => fn(() => { modalOpen = false; pump(); }), 0); }

  function sync(s) {
    const pl = player(s, me());
    if (!pl || busy) return;
    busy = true;
    try {
      // cartas concretas que el motor ha devuelto a tu mano o a tu biblioteca
      const toHand = pl.toHand || [], toLib = pl.toLibrary || [];
      if (toHand.length || toLib.length) {
        for (const c of toHand) hand.push(withUid(c));
        for (const { card, pos } of toLib) { if (pos === 'shuffle') { library.push(withUid(card)); shuffle(library); } else if (pos === 'bottom') library.push(withUid(card)); else library.unshift(withUid(card)); }
        prevHC += toHand.length;
        session.dispatch({ t: 'takeQueued', hand: toHand.length, library: toLib.length });
      }
      // avisos de la partida que piden mirar tu biblioteca
      for (const e of s.events) {
        if (e.id <= lastEvent) continue;
        if (e.to !== me() || !e.virt || !started) continue;
        const v = e.virt;
        if (v.kind === 'tutor') { tutorOwed += v.n; later((done) => searchFor(v.n, v.what, done)); }
        if (v.kind === 'scry') later((done) => lookTop(v.n, 'scry', done));
        if (v.kind === 'surveil') later((done) => lookTop(v.n, 'surveil', done));
      }
      lastEvent = s.eventSeq || lastEvent;
      const hc = pl.handCount || 0;
      // la carta que estabas jugando ya ha salido de tu mano
      if (pending && hc < prevHC) {
        const i = hand.findIndex((x) => x.vuid === pending.vuid);
        if (i >= 0) hand.splice(i, 1);
        lastPlayed = pending;
        pending = null;
        prevHC -= 1;
      } else if (pending && Date.now() - pendingAt > 90000) pending = null;
      if (started) {
        const want = hc - tutorOwed;
        if (want > hand.length) drawN(want - hand.length); // has robado
        else if (want < hand.length && !pending && !discardOpen && !tutorOwed) askDiscard(hand.length - want); // tienes que descartar
      }
      prevHC = hc;
      // «pon en el campo una carta de tu biblioteca / mano / cementerio»
      const scans = pl.pendingScan || [];
      if (scans.length < scanSeen) scanSeen = scans.length;
      if (started && scans.length > scanSeen) { const p = scans[scanSeen]; scanSeen = scans.length; later((done) => answerScan(p, done)); }
      // «exilia la primera carta de tu biblioteca»: la coge sola
      const ex = pl.pendingExile || [];
      if (ex.length < exileSeen) exileSeen = ex.length;
      if (started && ex.length > exileSeen && library.length) {
        exileSeen = ex.length;
        const c = library.shift();
        setTimeout(() => onPlay({ ...strip(c) }), 0);
      }
    } finally { busy = false; }
    paint();
  }

  /** Una petición de la mesa de poner una carta en el campo. */
  function answerScan(p, done) {
    const pl = player(session.state, me());
    if (p.fromGrave) {
      const grave = (pl?.graveyard || []).filter((c) => c.isPermanent !== false && !c.isToken);
      if (!grave.length) { session.dispatch({ t: 'scanPut', cancel: true }); done(); return; }
      chooseFrom(grave, `${p.src}: elige una carta de tu cementerio`, (c) => { if (c) onPlay({ ...c }); else session.dispatch({ t: 'scanPut', cancel: true }); done(); });
    } else if (p.fromHand) {
      const opts = hand.filter((c) => c.isLand || !/land/i.test(p.src || ''));
      chooseFrom(opts.length ? opts : hand, `${p.src}: elige una carta de tu mano`, (c) => {
        if (c) { const i = hand.findIndex((x) => x.vuid === c.vuid); if (i >= 0) hand.splice(i, 1); prevHC = Math.max(0, prevHC - 1); paint(); onPlay(strip(c)); }
        else session.dispatch({ t: 'scanPut', cancel: true });
        done();
      });
    } else {
      chooseFrom(sortBy(library, ''), `${p.src}: busca una carta en tu biblioteca`, (c) => {
        if (c) { take(c); shuffle(library); paint(); onPlay(strip(c)); } else session.dispatch({ t: 'scanPut', cancel: true });
        done();
      }, true);
    }
  }

  const take = (c) => { const i = library.findIndex((x) => x.vuid === c.vuid); if (i >= 0) library.splice(i, 1); return c; };
  const sortBy = (list, what) => {
    const re = what ? new RegExp(String(what).replace(/^basic /i, '').replace(/[.*+?^${}()|[\]\\]/g, ''), 'i') : null;
    return [...list].sort((a, b) => (re ? (re.test(b.typeLine || '') - re.test(a.typeLine || '')) : 0) || displayName(a).localeCompare(displayName(b)));
  };

  /** Lista para elegir una carta (con buscador si son muchas). */
  function chooseFrom(list, title, cb, withSearch = list.length > 12) {
    let answered = false;
    const finish = (c) => { if (answered) return; answered = true; close(); cb(c); };
    const q = withSearch ? h('input', { class: 'field-input', placeholder: 'Nombre o tipo…' }) : null;
    const grid = h('div', { class: 'vpick' });
    const draw = () => {
      const t = q ? q.value.trim().toLowerCase() : '';
      const found = list.filter((c) => !t || displayName(c).toLowerCase().includes(t) || (c.typeLine || '').toLowerCase().includes(t));
      clear(grid).append(...found.slice(0, 120).map((c) => h('button', { class: 'vcard', title: displayName(c), onClick: () => finish(c) },
        small(c.image) ? h('img', { src: small(c.image), alt: displayName(c) }) : h('span', { class: 'vcard-name' }, displayName(c)))));
    };
    q && q.addEventListener('input', draw);
    draw();
    const close = sheet(h('div', {}, h('h3', {}, title), q, grid, h('div', { class: 'row-btns' }, h('button', { class: 'act', onClick: () => finish(null) }, 'No encuentro ninguna'))), { onClose: () => { if (!answered) { answered = true; cb(null); } } });
  }

  /** «Busca N cartas y ponlas en tu mano» (ya sumadas a tu mano por el motor). */
  function searchFor(n, what, done) {
    let left = n;
    const next = () => {
      if (left <= 0 || !library.length) { tutorOwed = Math.max(0, tutorOwed - left); shuffle(library); paint(); toast('Biblioteca barajada.'); done(); return; }
      chooseFrom(sortBy(library, what), `Busca ${what ? '«' + what + '»' : 'una carta'}${n > 1 ? ` (${n - left + 1} de ${n})` : ''}`, (c) => {
        left -= 1; tutorOwed = Math.max(0, tutorOwed - 1);
        if (c) hand.push(take(c));
        else { const t = library.shift(); if (t) hand.push(t); } // si no hay ninguna que sirva, la mano no se queda corta
        paint(); next();
      }, true);
    };
    next();
  }

  /** Adivinar / vigilar N: cada carta arriba, abajo o al cementerio. */
  function lookTop(n, kind, done) {
    const top = library.splice(0, n);
    const keep = [], bottom = [];
    let close;
    const rows = h('div', { class: 'vlib-rows' });
    const finish = () => { library.unshift(...keep); library.push(...bottom); paint(); close(); done(); };
    const paintRows = () => {
      if (!top.length) { finish(); return; }
      clear(rows).append(...top.map((c, i) => h('div', { class: 'vlib-row' },
        small(c.image) ? h('img', { src: small(c.image), alt: '' }) : null, h('b', {}, displayName(c)),
        h('span', { class: 'row-btns' },
          h('button', { class: 'act small primary', onClick: () => { keep.push(c); top.splice(i, 1); paintRows(); } }, 'Arriba'),
          kind === 'scry'
            ? h('button', { class: 'act small', onClick: () => { bottom.push(c); top.splice(i, 1); paintRows(); } }, 'Abajo')
            : h('button', { class: 'act small', onClick: () => { session.dispatch({ t: 'zoneCard', card: strip(c), to: 'graveyard', why: 'vigilar' }); top.splice(i, 1); paintRows(); } }, 'Al cementerio')))));
    };
    close = sheet(h('div', {}, h('h3', {}, kind === 'scry' ? `Adivina ${n}` : `Vigila ${n}`),
      h('p', { class: 'muted' }, 'Las que dejes «Arriba» vuelven en el orden en que las elijas (la primera elegida queda encima).'), rows),
      { onClose: () => { if (top.length) { keep.push(...top); top.length = 0; library.unshift(...keep); library.push(...bottom); keep.length = 0; paint(); done(); } } });
    paintRows();
  }

  function askDiscard(n) {
    discardOpen = true;
    const chosen = new Set();
    let close;
    const grid = h('div', { class: 'vpick' });
    const ok = h('button', { class: 'act primary', disabled: true, onClick: () => {
      for (const c of hand.filter((x) => chosen.has(x.vuid))) {
        const i = hand.findIndex((x) => x.vuid === c.vuid);
        hand.splice(i, 1);
        session.dispatch({ t: 'zoneCard', card: strip(c), to: 'graveyard', fromHand: false, why: 'descarte' });
      }
      discardOpen = false; close(); paint();
    } }, `Descartar ${n}`);
    const draw = () => clear(grid).append(...hand.map((c) => h('button', { class: 'vcard' + (chosen.has(c.vuid) ? ' on' : ''), onClick: () => { if (chosen.has(c.vuid)) chosen.delete(c.vuid); else if (chosen.size < n) chosen.add(c.vuid); ok.disabled = chosen.size !== n; draw(); } },
      small(c.image) ? h('img', { src: small(c.image), alt: displayName(c) }) : h('span', { class: 'vcard-name' }, displayName(c)))));
    draw();
    close = sheet(h('div', {}, h('h3', {}, `Elige ${n === 1 ? 'una carta' : n + ' cartas'} para descartar`), grid, h('div', { class: 'row-btns' }, ok)), { onClose: () => { discardOpen = false; } });
  }

  // ---------------------------------------------------------- mano inicial y mulligan
  /** Contenido para la ventana de inicio: tu mano y los botones. */
  function openingHand(onKeep) {
    const box = h('div', { class: 'vopening' });
    const paintHand = () => {
      const lands = hand.filter((c) => c.isLand).length;
      clear(box).append(
        h('b', {}, mulligans ? `Mulligan ${mulligans}: tu nueva mano` : 'Tu mano inicial'),
        h('p', { class: 'muted' }, `${lands} tierra${lands === 1 ? '' : 's'} · ${hand.length - lands} hechizo${hand.length - lands === 1 ? '' : 's'}`),
        h('div', { class: 'vpick' }, hand.map((c) => h('button', { class: 'vcard', onClick: () => sheet(cardInfo(c)) }, small(c.image) ? h('img', { src: small(c.image), alt: displayName(c) }) : h('span', { class: 'vcard-name' }, displayName(c))))),
        h('div', { class: 'row-btns' },
          h('button', { class: 'act', onClick: () => { mulligans++; library = shuffle([...library, ...hand]); hand = library.splice(0, 7); paintHand(); } }, 'Hago mulligan'),
          h('button', { class: 'act primary', onClick: () => keep() }, 'Me quedo la mano')));
    };
    const keep = () => {
      const free = session.state.players.length > 2 ? 1 : 0; // Commander: el primer mulligan es gratis
      const bottom = Math.max(0, mulligans - free);
      const done = () => { started = true; prevHC = hand.length; session.dispatch({ t: 'hand', target: me(), set: hand.length }); paint(); onKeep(); };
      if (!bottom) { done(); return; }
      const chosen = new Set();
      const grid = h('div', { class: 'vpick' });
      const ok = h('button', { class: 'act primary', disabled: true, onClick: () => {
        const back = hand.filter((x) => chosen.has(x.vuid));
        hand = hand.filter((x) => !chosen.has(x.vuid)); library.push(...back);
        close(); done();
      } }, 'Ponerlas debajo');
      const draw = () => clear(grid).append(...hand.map((c) => h('button', { class: 'vcard' + (chosen.has(c.vuid) ? ' on' : ''), onClick: () => { if (chosen.has(c.vuid)) chosen.delete(c.vuid); else if (chosen.size < bottom) chosen.add(c.vuid); ok.disabled = chosen.size !== bottom; draw(); } },
        small(c.image) ? h('img', { src: small(c.image), alt: displayName(c) }) : h('span', { class: 'vcard-name' }, displayName(c)))));
      draw();
      let close;
      close = sheet(h('div', {}, h('h3', {}, `Pon ${bottom === 1 ? 'una carta' : bottom + ' cartas'} debajo de tu biblioteca`), grid, h('div', { class: 'row-btns' }, ok)));
    };
    paintHand();
    return box;
  }

  // ---------------------------------------------------------- biblioteca
  function libraryMenu() {
    let close;
    const topN = (n, title, actions) => {
      close && close();
      const top = library.slice(0, n);
      const rows = h('div', { class: 'vlib-rows' });
      const paintRows = () => clear(rows).append(...top.map((c, i) => h('div', { class: 'vlib-row' },
        small(c.image) ? h('img', { src: small(c.image), alt: '' }) : null,
        h('b', {}, displayName(c)),
        h('span', { class: 'row-btns' }, actions.map(([label, fn]) => h('button', { class: 'act small', onClick: () => { fn(c, i); top.splice(i, 1); paintRows(); paint(); } }, label))))));
      paintRows();
      close = sheet(h('div', {}, h('h3', {}, title), h('p', { class: 'muted' }, 'Lo que no muevas se queda arriba, en este orden.'), rows));
    };
    const actions = [
      ['🃏 Robar una carta', () => { close(); if (drawN(1)) { prevHC += 1; session.dispatch({ t: 'hand', target: me(), delta: 1 }); } paint(); }],
      ['👁 Mirar las de arriba (adivinar, vigilar…)', () => { close(); askNumber('¿Cuántas cartas miras?', (n) => topN(n, `Las ${n} de arriba`, [['Abajo', (c) => library.push(take(c))], ['Al cementerio', (c) => session.dispatch({ t: 'zoneCard', card: strip(take(c)), to: 'graveyard', why: 'vigilar' })], ['A la mano', (c) => { hand.push(take(c)); prevHC += 1; session.dispatch({ t: 'hand', target: me(), delta: 1 }); }]])); }],
      ['🔎 Buscar una carta (y barajar)', () => search()],
      ['⚰ Moler (de arriba al cementerio)', () => { close(); askNumber('¿Cuántas cartas mueles?', (n) => { for (let i = 0; i < n && library.length; i++) session.dispatch({ t: 'zoneCard', card: strip(library.shift()), to: 'graveyard', why: 'moler' }); paint(); }); }],
      ['✦ Exiliar la de arriba', () => { const c = library.shift(); if (c) session.dispatch({ t: 'zoneCard', card: strip(c), to: 'exile', why: 'de la biblioteca' }); close(); paint(); }],
      ['🔀 Barajar', () => { shuffle(library); close(); toast('Biblioteca barajada.'); }],
    ];
    close = sheet(h('div', {}, h('h3', {}, `Tu biblioteca · ${library.length} cartas`),
      h('div', { class: 'actions' }, actions.map(([l, fn]) => h('button', { class: 'act', onClick: fn }, l)))));
    function search() {
      close();
      const q = h('input', { class: 'field-input', placeholder: 'Nombre o tipo…' });
      const list = h('div', { class: 'vlib-rows' });
      const draw = () => {
        const t = q.value.trim().toLowerCase();
        const found = [...library].sort((a, b) => displayName(a).localeCompare(displayName(b))).filter((c) => !t || displayName(c).toLowerCase().includes(t) || (c.typeLine || '').toLowerCase().includes(t));
        clear(list).append(...found.slice(0, 80).map((c) => h('div', { class: 'vlib-row' },
          small(c.image) ? h('img', { src: small(c.image), alt: '' }) : null, h('b', {}, displayName(c)),
          h('span', { class: 'row-btns' },
            h('button', { class: 'act small primary', onClick: () => { hand.push(take(c)); shuffle(library); prevHC += 1; session.dispatch({ t: 'hand', target: me(), delta: 1 }); c2(); paint(); toast(`${displayName(c)} a tu mano. Biblioteca barajada.`); } }, 'A la mano'),
            h('button', { class: 'act small', onClick: () => { const card = strip(take(c)); shuffle(library); c2(); paint(); session.dispatch({ t: 'virtualPut', card }); } }, 'Al campo')))));
      };
      q.addEventListener('input', draw);
      let c2;
      c2 = sheet(h('div', {}, h('h3', {}, 'Buscar en tu biblioteca'), q, list));
      draw(); setTimeout(() => q.focus(), 50);
    }
  }
  // un número pequeño con botones (prompt() está bloqueado en algunos navegadores)
  function askNumber(q, done) {
    let c;
    c = sheet(h('div', {}, h('h3', {}, q), h('div', { class: 'row-btns x-pick' }, [1, 2, 3, 4, 5, 6, 7, 10].map((n) => h('button', { class: 'act', onClick: () => { c(); done(n); } }, String(n))))));
  }

  // el comandante ya está en tu zona de mando (lo pone la partida al empezar)
  if (commander && !player(session.state, me())?.commander) setTimeout(() => session.dispatch({ t: 'setCommander', card: commander }), 0);
  if (partner && !player(session.state, me())?.commander2) setTimeout(() => session.dispatch({ t: 'setCommander', card: partner, slot: 2 }), 0);
  paint();
  const unsub = session.subscribe(sync);
  /** «Deshacer»: la última carta jugada vuelve a tu mano (antes de que la partida lo deshaga). */
  function undone() { if (lastPlayed) { hand.push(lastPlayed); prevHC += 1; lastPlayed = null; paint(); } }
  return { el: wrap, openingHand, undone, get library() { return library; }, get hand() { return hand; }, destroy() { unsub && unsub(); wrap.remove(); } };
}
