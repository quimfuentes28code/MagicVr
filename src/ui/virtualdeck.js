// Jugar sin cámara: un mazo de tu biblioteca hecho virtual. La app baraja,
// roba tus 7 cartas, lleva tu mano y tu biblioteca, y tú juegas tocando las cartas.
// Las reglas son las mismas: el motor sigue llevando la partida (handCount, robos,
// descartes…) y aquí se convierte cada cambio en cartas concretas.

import { h, clear, sheet, toast } from './dom.js';
import { cardInfo } from './cardview.js';
import { player, displayName } from '../engine/game.js';
import { tipOnce } from './guide.js';
import { sfx } from './sfx.js';

const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
let uidSeq = 1;
const withUid = (c) => ({ ...c, vuid: uidSeq++ });
const small = (url) => (url ? url.replace('/normal/', '/small/') : null);

/**
 * cards: cartas del mazo (una por copia, sin el comandante) · commander: carta o null
 * onPlay(card): juega la carta (el mismo camino que una carta vista por la cámara)
 */
export function createVirtualDeck({ session, cards, commander = null, onPlay, canPlay = null, onCount = null, choosing = () => false }) {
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
  let deckedOut = false;
  const fresh = new Set(); // cartas recién robadas (entran con animación)

  // ---------------------------------------------------------- la mano en pantalla
  // Abajo, como en los juegos de cartas del móvil: se pliega para dejar ver la mesa.
  let open = true;
  try { open = localStorage.getItem('mtgvr-vhand-open') !== '0'; } catch { /* */ }
  let selected = null; // carta tocada (muestra sus acciones)
  const cardsRow = h('div', { class: 'vhand' });
  const tab = h('button', { class: 'vhand-tab', onClick: () => { if (autoHidden) { override = true; autoHide(false, true); setOpen(true); } else setOpen(!open); } });
  const actions = h('div', { class: 'vhand-actions' });
  const libBtn = h('button', { class: 'vhand-lib', title: 'Tu biblioteca: robar, mirar, buscar, barajar…', onClick: () => libraryMenu() });
  const wrap = h('div', { class: 'vdeck' }, h('div', { class: 'vhand-bar' }, tab, actions, libBtn), cardsRow);
  let onResize = null;

  let autoHidden = false;
  let override = false; // la sacaste tú durante el combate: no se vuelve a esconder hasta que acabe
  function autoHide(v, force = false) {
    if (!force) { if (!v) override = false; else if (override) v = false; }
    if (v === autoHidden) return;
    autoHidden = v;
    wrap.classList.toggle('auto-hidden', v);
    onResize && onResize();
  }

  function setOpen(v) {
    open = v;
    try { localStorage.setItem('mtgvr-vhand-open', v ? '1' : '0'); } catch { /* */ }
    if (!v) selected = null;
    paint();
    onResize && onResize();
  }

  const face = (c) => (small(c.image) ? h('img', { src: small(c.image), alt: displayName(c), draggable: 'false', loading: 'lazy' }) : h('span', { class: 'vcard-name' }, displayName(c)));

  let lastSig = '';
  function paint() {
    // sólo se redibuja si algo ha cambiado (la partida avisa muchas veces por turno)
    const sig = [open, autoHidden, selected && selected.vuid, pending && pending.vuid, library.length, started, fresh.size,
      ...hand.map((c) => c.vuid + (started && canPlay && canPlay(c) ? '+' : ''))].join(',');
    if (sig === lastSig) return;
    lastSig = sig;
    wrap.classList.toggle('closed', !open);
    if (selected && !hand.some((x) => x.vuid === selected.vuid)) selected = null;
    tab.replaceChildren(h('span', { class: 'vhand-chev' }, open ? '▾' : '▴'), h('b', {}, 'Tu mano'), h('span', { class: 'vhand-n' }, String(hand.length)));
    tab.title = open ? 'Esconder tu mano (para ver mejor la mesa)' : 'Sacar tu mano';
    libBtn.replaceChildren(h('span', {}, '📚'), h('b', {}, String(library.length)));
    // acciones de la carta tocada
    if (selected && open) {
      const c = selected;
      const ok = canPlay ? canPlay(c) : true;
      actions.replaceChildren(
        h('span', { class: 'vhand-sel' }, displayName(c)),
        h('button', { class: 'act small primary' + (ok ? '' : ' dim'), title: ok ? '' : 'Ahora no se puede jugar (turno, fase o maná): la app te dirá por qué', onClick: () => play(c) }, c.isLand ? '▶ Jugar tierra' : '▶ Jugar'),
        h('button', { class: 'act small', onClick: () => sheet(cardInfo(c)) }, '🔍 Ver'),
        h('button', { class: 'act small', onClick: () => { discard(c, 'la descartas'); } }, 'Descartar'),
        h('button', { class: 'act small', title: 'Cerrar', onClick: () => { selected = null; paint(); } }, '✕'));
    } else actions.replaceChildren(open && hand.length ? h('span', { class: 'vhand-tip' }, 'Toca una carta o arrástrala a la mesa para jugarla') : null);
    clear(cardsRow).append(...hand.map((c) => {
      const b = h('button', {
        class: 'vcard' + (pending && pending.vuid === c.vuid ? ' playing' : '') + (selected && selected.vuid === c.vuid ? ' sel' : '') + (started && canPlay && canPlay(c) ? ' ok' : '') + (fresh.has(c.vuid) ? ' fresh' : ''),
        title: displayName(c),
        onClick: () => { if (dragged) { dragged = false; return; } selected = selected && selected.vuid === c.vuid ? null : c; paint(); },
      }, face(c));
      dragToPlay(b, c);
      return b;
    }));
    cardsRow.style.setProperty('--n', hand.length);
    onCount && onCount(library.length);
  }

  // Arrastrar una carta hacia arriba (a la mesa) la juega, como en los juegos de cartas del móvil.
  let dragged = false;
  function dragToPlay(el, c) {
    let start = null, ghost = null;
    el.addEventListener('pointerdown', (e) => { if (e.button) return; start = { x: e.clientX, y: e.clientY, id: e.pointerId }; dragged = false; });
    el.addEventListener('pointermove', (e) => {
      if (!start || e.pointerId !== start.id) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (!ghost) {
        if (dy > -18 || Math.abs(dy) < Math.abs(dx) * 1.2) return; // gesto horizontal: es para pasar cartas
        ghost = el.cloneNode(true);
        ghost.className = 'vcard vghost';
        const r = el.getBoundingClientRect();
        ghost.style.width = r.width + 'px'; ghost.style.height = r.height + 'px';
        document.body.append(ghost);
        try { el.setPointerCapture(e.pointerId); } catch { /* */ }
        el.classList.add('lifting');
      }
      ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px';
      ghost.classList.toggle('drop', e.clientY < cardsRow.getBoundingClientRect().top - 20);
    });
    const end = (e) => {
      if (!start) return;
      const wasGhost = ghost;
      if (ghost) {
        const drop = e.type === 'pointerup' && e.clientY < cardsRow.getBoundingClientRect().top - 20;
        ghost.remove(); ghost = null; el.classList.remove('lifting');
        dragged = true; setTimeout(() => { dragged = false; }, 50);
        if (drop) play(c);
      }
      start = null;
      return wasGhost;
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  function play(c) {
    if (!started) { toast('Primero decide si te quedas la mano.', 'info'); return; }
    selected = null;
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
  const sameCard = (a, b) => a.id === b.id || a.name === b.name || (b.faces || []).some((f) => f.name === a.name) || (a.adventureOf && a.adventureOf.name === b.name);
  const permName = (s, uid) => { for (const p of s.players) { const x = p.battlefield.find((q) => q.uid === uid); if (x) return x.card.name; } return null; };

  function drawN(n) {
    let got = 0;
    for (let i = 0; i < n; i++) {
      const c = library.shift();
      if (!c) {
        // como en el juego de verdad: robar sin cartas en la biblioteca hace perder
        if (!deckedOut) { deckedOut = true; toast('No te quedan cartas en la biblioteca: pierdes la partida.', 'warn', 6000); setTimeout(() => session.dispatch({ t: 'deckOut' }), 0); }
        break;
      }
      hand.push(c); got++;
      fresh.add(c.vuid);
    }
    if (got && started) { sfx('draw'); setTimeout(() => { fresh.clear(); }, 700); }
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
        if (e.kind === 'illegal' && pending && (e.to === me() || e.player === me())) pending = null; // no se pudo jugar
        // la carta que estabas jugando ya está en la pila o en el campo: sale de tu mano
        if (pending && e.by === me() && ((e.kind === 'cast' && e.card && sameCard(e.card, pending)) || (e.kind === 'play' && pending.isLand && permName(s, e.uid) === pending.name))) {
          const i = hand.findIndex((x) => x.vuid === pending.vuid);
          if (i >= 0) { hand.splice(i, 1); lastPlayed = pending; }
          pending = null;
        }
        if (e.to !== me() || !e.virt || !started) continue;
        const v = e.virt;
        if (v.kind === 'tutor') { tutorOwed += v.n; later((done) => searchFor(v.n, v.what, done)); }
        if (v.kind === 'scry') later((done) => lookTop(v.n, 'scry', done));
        if (v.kind === 'surveil') later((done) => lookTop(v.n, 'surveil', done));
      }
      lastEvent = s.eventSeq || lastEvent;
      const hc = pl.handCount || 0;
      // se quedó a medias: cerraste la ventana de elegir (modo, X, objetivo…) sin jugarla
      if (pending && Date.now() - pendingAt > 1500 && !choosing()) pending = null;
      if (started) {
        const want = hc - tutorOwed;
        if (want > hand.length) drawN(want - hand.length); // has robado
        else if (want < hand.length - (pending ? 1 : 0) && !discardOpen && !tutorOwed) askDiscard(hand.length - (pending ? 1 : 0) - want); // tienes que descartar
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
        h('p', { class: 'muted' }, `${lands} tierra${lands === 1 ? '' : 's'} · ${hand.length - lands} hechizo${hand.length - lands === 1 ? '' : 's'}`,
          lands <= 1 ? ' — muy pocas tierras: quizá te convenga hacer mulligan.' : lands >= 6 ? ' — demasiadas tierras: quizá te convenga hacer mulligan.' : ' — buena mano para empezar.'),
        h('div', { class: 'vpick' }, hand.map((c) => h('button', { class: 'vcard', onClick: () => sheet(cardInfo(c)) }, small(c.image) ? h('img', { src: small(c.image), alt: displayName(c) }) : h('span', { class: 'vcard-name' }, displayName(c))))),
        h('div', { class: 'row-btns' },
          h('button', { class: 'act', onClick: () => { mulligans++; library = shuffle([...library, ...hand]); hand = library.splice(0, 7); paintHand(); } }, 'Hago mulligan'),
          h('button', { class: 'act primary', onClick: () => keep() }, 'Me quedo la mano')));
    };
    const keep = () => {
      const free = session.state.players.length > 2 ? 1 : 0; // Commander: el primer mulligan es gratis
      const bottom = Math.max(0, mulligans - free);
      const done = () => {
        started = true; prevHC = hand.length; session.dispatch({ t: 'hand', target: me(), set: hand.length }); paint(); onKeep();
        tipOnce('virtual-hand', '🃏 Jugar sin cámara', [
          'Tu mano está abajo. Arrastra una carta hacia la mesa para jugarla, o tócala para ver sus botones: ▶ Jugar, 🔍 Ver o Descartar.',
          'Las cartas con borde verde se pueden jugar ahora mismo.',
          '«▾ Tu mano» la esconde para ver la mesa entera; vuelve a tocarla para sacarla. Se aparta sola mientras eliges objetivos o combates.',
          'Toca tu «Mazo» (o 📚) para robar, mirar las de arriba, buscar, moler o barajar.',
          'Cuando una carta diga «busca», «adivina» o «vigila», te saldrá una ventana para elegir.',
        ]);
      };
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
      ['🃏 Robar una carta', () => { close(); if (!library.length) { toast('Tu biblioteca está vacía.', 'warn'); return; } if (drawN(1)) { prevHC += 1; session.dispatch({ t: 'hand', target: me(), delta: 1 }); } paint(); }],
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
  paint();
  const unsub = session.subscribe(sync);
  const tick = setInterval(() => { if (pending && Date.now() - pendingAt > 1500 && !choosing()) { pending = null; paint(); } }, 1000);
  /** «Deshacer»: la última carta jugada vuelve a tu mano (antes de que la partida lo deshaga). */
  function undone() { if (lastPlayed) { hand.push(lastPlayed); prevHC += 1; lastPlayed = null; paint(); } }
  return { el: wrap, openingHand, undone, libraryMenu: () => libraryMenu(), autoHide, refresh: () => paint(), set onResize(f) { onResize = f; }, get library() { return library; }, get hand() { return hand; }, destroy() { unsub && unsub(); clearInterval(tick); wrap.remove(); } };
}
