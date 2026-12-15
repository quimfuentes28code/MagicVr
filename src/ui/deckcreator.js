// Creador de mazos (en la Biblioteca): construye mazos con las cartas de tu
// colección. Dos maneras:
//   ✨ Hacerlo solo: eliges formato, colores y estilo, y monta el mazo entero
//      con las cartas que mejor encajan (explicando por qué entra cada una).
//   🛠 Construirlo yo: vas añadiendo cartas de tu colección con estadísticas en
//      directo, sugerencias y un botón para completar lo que falte.

import { h, clear, sheet, toast, manaColor, setText } from './dom.js';
import { icon } from './icons.js';
import { cardInfo } from './cardview.js';
import { cardDbReady, loadCardDb, cardByName, searchNames } from '../carddb.js';
import { answerGeneral } from '../assistant.js';
import { getPrices, printIdOf, entryUnit } from '../prices.js';
import { buildDeck, suggestCards, deckAdvice, poolFrom, playable, THEME_ES, COLORS, BASICS, tribeEs, TEMPLATES, templateById, collectionReport, templateCoverage, canBeCommander, TYPE_ES, FUNC_ES } from '../deckbuilder.js';
import { libApi as L } from './library.js';
import { chatTurn, newChat, chatDeckName, SUGGESTIONS } from '../deckchat.js';
import { loadCombos } from '../combos.js';
import { freePool } from '../decklist.js';
import { pref, setPref } from '../settings.js';
import { reviewDeck, reviewEnabled, aiBuildDeck, aiAsk } from '../deckreview.js';

const COLOR_ES = { W: 'blanco', U: 'azul', B: 'negro', R: 'rojo', G: 'verde' };
const COLOR_NAME = { W: 'Blanco', U: 'Azul', B: 'Negro', R: 'Rojo', G: 'Verde' };
const STYLE_ADJ = { aggro: 'agresivo', midrange: 'equilibrado', control: 'de control' };
const ROLE_LABEL = { removal: 'Eliminación', draw: 'Robo', ramp: 'Maná extra', counter: 'Contrahechizos', sweeper: 'Barridas', tokens: 'Fichas', anthem: 'Potenciadores', evasion: 'Evasivas', protection: 'Protección', lifegain: 'Vidas', tutor: 'Tutores' };

const pip = (c, on = true, onClick = null) => h(onClick ? 'button' : 'span', { class: 'dc-pip' + (on ? ' on' : ''), style: { '--c': manaColor(c) }, title: COLOR_NAME[c], onClick }, '');
const small = (img) => (img ? img.replace('/normal/', '/small/') : null);
const nameOf = (card) => card.printedName || card.name;

/** Espera a que esté cargada la base de cartas (para leer el texto de tus cartas). */
async function ready(onWait) {
  loadCombos(); // combos conocidos (en segundo plano; si no están, se monta igual)
  if (cardDbReady()) { await Promise.race([loadCombos(), new Promise((r) => setTimeout(r, 1500))]); return true; }
  onWait && onWait();
  try { await loadCardDb(); await Promise.race([loadCombos(), new Promise((r) => setTimeout(r, 1500))]); return true; } catch { return false; }
}

/** Tu colección como «pool»: cada carta (completa) y cuántas copias tienes. */
// el mazo que se está editando a mano (sus cartas no se descuentan)
let editingDeck = null;
/** Tu colección, sin las copias que ya usan tus otros mazos (si está activado). */
function myPool(ignoreId = editingDeck) {
  L.reload();
  const pool = poolFrom(Object.values(L.lib.collection), (e) => L.cardOfEntry(e));
  if (pref('deckExclusive') === false) return pool;
  return freePool(pool, L.lib.decks, ignoreId).pool;
}
/** Cuántas copias están apartadas en tus mazos. */
function reservedCount() {
  L.reload();
  return freePool(poolFrom(Object.values(L.lib.collection), (e) => L.cardOfEntry(e)), L.lib.decks).reserved;
}
/** Interruptor: no usar las cartas que ya están en otros mazos. */
function exclusiveToggle(onChange) {
  const on = pref('deckExclusive') !== false;
  const n = reservedCount();
  return h('label', { class: 'toggle dc-exclusive' },
    h('input', { type: 'checkbox', checked: on, onChange: (e) => { setPref('deckExclusive', e.target.checked); onChange && onChange(); } }),
    h('span', {}, '🔒 No usar las cartas que ya están en mis otros mazos', h('small', { class: 'muted' }, on ? (n ? ` (${n} copias apartadas en tus mazos)` : ' (aún no tienes cartas en mazos)') : ' (ahora puede repetir cartas de otros mazos)')));
}

function screen(title, onBack, ...kids) {
  clear(L.root).append(L.shell(title, onBack, h('div', { class: 'book' }, h('div', { class: 'deck-view parchment dc-view' }, ...kids))));
}

// ------------------------------------------------------------------ portada
const MODE_KEY = 'mtgvr-creator-mode';
const MODES = {
  '1v1': { icon: '⚔️', name: 'Duelo', rules: '1 contra 1 · 60 cartas · hasta 4 copias de cada carta (las tierras básicas, sin límite) · 20 vidas' },
  commander: { icon: '👑', name: 'Commander', rules: 'Multijugador · 100 cartas contando el comandante · 1 sola copia de cada carta · tu comandante es una criatura legendaria y sus colores marcan los de todo el mazo · 40 vidas' },
};
let mode = null;
try { mode = localStorage.getItem(MODE_KEY); } catch { /* */ }
const setMode = (m) => { mode = m; try { if (m) localStorage.setItem(MODE_KEY, m); else localStorage.removeItem(MODE_KEY); } catch { /* */ } };

/** Lista de cartas en una ventana (al tocar una categoría del informe). */
function listSheet(title, items, extra = null) {
  sheet(h('div', {}, h('h3', {}, `${title} (${items.length})`), extra,
    h('div', { class: 'dc-list' }, items.map((x) => cardRow(x.card, x.owned, x.note || x.card.typeLine)))));
}

export function creatorView() {
  editingDeck = null;
  const box = h('div', { class: 'deck-view parchment dc-view' });
  if (!mode || !MODES[mode]) {
    // 1. ¿para qué modo de juego?
    box.append(
      h('h3', { class: 'lib-group' }, '¿Para qué modo de juego es el mazo?'),
      h('div', { class: 'dc-options' }, Object.entries(MODES).map(([k, m]) => h('button', { class: 'dc-option dc-mode', onClick: () => { setMode(k); L.home('creator'); } },
        h('span', { class: 'dc-ico' }, m.icon), h('b', {}, m.name), h('span', {}, m.rules)))),
      h('p', { class: 'muted' }, 'Elige el modo y te enseño qué cartas de tu colección puedes usar en él y las estructuras de mazo recomendadas.'),
      chatBanner());
    return box;
  }
  const M = MODES[mode];
  box.append(h('p', { class: 'muted' }, 'Analizando tu colección…'));
  (async () => {
    if (!(await ready())) { clear(box).append(h('p', { class: 'warn' }, 'No se pudo cargar la base de cartas.')); return; }
    const pool = myPool();
    const rep = collectionReport(pool, mode);
    const tpls = TEMPLATES[mode];
    const chip = (label, items, title) => h('button', { class: 'dc-chip big' + (items.length ? '' : ' none'), disabled: !items.length, onClick: () => listSheet(title || label, items) }, `${label} · ${items.length}`);
    const colList = (mode === 'commander' ? 'Colores de tus cartas' : 'Cartas por color');
    clear(box).append(
      h('div', { class: 'dc-modebar' },
        h('span', { class: 'dc-modebadge' }, `${M.icon} Modo: ${M.name}`),
        h('span', { class: 'muted dc-rules' }, M.rules),
        h('button', { class: 'act small', onClick: () => { setMode(null); L.home('creator'); } }, 'Cambiar de modo')),
      exclusiveToggle(() => L.home('creator')),
      chatBanner(),
      h('h3', { class: 'lib-group' }, `Tu colección para ${M.name}: ${rep.total} cartas utilizables (${rep.distinct} distintas)`),
      // comandantes
      mode === 'commander' ? [
        h('h4', { class: 'dc-sub' }, `👑 Pueden ser tu comandante (${rep.commanders.length})`),
        rep.commanders.length ? h('div', { class: 'dc-list' }, rep.commanders.map((x) => h('div', { class: 'dc-row dc-cmdrow' },
          small(x.card.image) ? h('img', { src: small(x.card.image), alt: '', loading: 'lazy' }) : h('span', { class: 'dc-noimg' }),
          h('span', { class: 'dc-row-txt' }, h('b', {}, nameOf(x.card)),
            h('small', {}, h('span', { class: 'dc-pips' }, (x.ident.length ? x.ident : ['C']).map((c) => (c === 'C' ? h('span', { class: 'dc-pip on', style: { '--c': '#b9b4ad' } }) : pip(c)))), ` · ${x.fit} cartas tuyas encajan en sus colores`)),
          h('button', { class: 'act small primary', onClick: () => autoSetup({ format: 'commander', commander: x.card.id }) }, '✨ Mazo')))) : h('p', { class: 'muted' }, 'No tienes ninguna criatura legendaria registrada: hace falta una para ser comandante. Escanéalas en «Mi colección».'),
      ] : null,
      h('h4', { class: 'dc-sub' }, 'Por tipo de carta'),
      h('div', { class: 'dc-chips' }, TYPE_ES.map(([k, label]) => chip(label, rep.byType[k]))),
      h('h4', { class: 'dc-sub' }, 'Por función en el mazo'),
      h('div', { class: 'dc-chips' }, FUNC_ES.map(([k, label]) => chip(label, rep.byFunc[k]))),
      h('h4', { class: 'dc-sub' }, colList),
      h('div', { class: 'dc-chips' }, ['W', 'U', 'B', 'R', 'G'].map((c) => h('span', { class: 'dc-chip big' }, pip(c), ` ${COLOR_NAME[c]} · ${rep.byColor[c]}`)), h('span', { class: 'dc-chip big' }, `Incoloras · ${rep.byColor.C}`)),
      // estructuras
      h('h3', { class: 'lib-group' }, 'Estructuras de mazo recomendadas'),
      h('p', { class: 'muted set-note' }, 'Son estructuras que usa la comunidad. Se organizan por función (tierras, aceleración, robo, eliminación…), porque el número de criaturas, artefactos, etc. depende de cada mazo. Debajo ves cuántas cartas de cada función tienes ya en tu colección.'),
      h('div', { class: 'dc-tpls' }, tpls.map((t) => {
        const cov = templateCoverage(t, rep.distinct ? pool.filter((x) => playable(x.card, mode)).map((x) => ({ card: x.card, n: Math.min(x.owned, mode === 'commander' ? 1 : 4) })) : []);
        return h('div', { class: 'dc-tpl' },
          h('b', { class: 'dc-tpl-name' }, t.name),
          h('p', {}, t.origin),
          h('table', { class: 'dc-tpl-rows' }, h('tbody', {},
            mode === 'commander' ? h('tr', {}, h('td', {}, 'Comandante'), h('td', {}, '1'), h('td', {}, rep.commanders.length ? '✔' : '✖')) : null,
            cov.map((r) => h('tr', { class: r.key === 'lands' || r.key === 'plan' || r.key === 'spells' ? '' : r.have >= r.n ? 'ok' : 'low' },
              h('td', {}, r.label), h('td', {}, `${r.n}`, h('small', {}, ` (${r.range})`)),
              h('td', {}, ['lands', 'plan', 'spells'].includes(r.key) ? (r.key === 'lands' ? `tienes ${r.have} no básicas` : '') : `tienes ${r.have}`))))),
          h('small', { class: 'muted' }, 'Fuentes: ' + t.sources),
          h('div', { class: 'row-btns' },
            h('button', { class: 'act primary', onClick: () => autoSetup({ format: mode, template: t.id }) }, '✨ Hacer el mazo solo'),
            h('button', { class: 'act', onClick: () => newBuilderDialog(mode, t.id) }, '🛠 Construirlo yo')));
      })));
  })();
  return box;
}

// ------------------------------------------------------------------ asistente (chat sin conexión)
function chatBanner() {
  return h('button', { class: 'dc-chatbanner', onClick: () => openChat() },
    h('span', { class: 'dc-ico' }, '💬'),
    h('span', {}, h('b', {}, 'Asistente de mazos'), h('small', {}, 'Pídeselo con tus palabras: «hazme un mazo azul y blanco, lo más guarro posible». Con internet lo monta la IA; sin internet, el asistente de la app.')));
}

let chat = null; // { mem, log: [{ who, lines, deck, cards, chips, saved }] }

/** Lo que necesita el asistente para las preguntas generales. */
function generalCtx() {
  L.reload();
  const entries = Object.values(L.lib.collection).map((entry) => ({ entry, card: L.cardOfEntry(entry) })).filter((x) => x.card);
  return {
    entries,
    decks: L.lib.decks,
    online: typeof navigator === 'undefined' || navigator.onLine !== false,
    prices: async (list) => {
      const map = await getPrices(list);
      return list.map((e) => entryUnit(e, map.get(printIdOf(e))));
    },
    findCard: (name) => cardByName(name) || (searchNames(name, 1)[0] ? cardByName(searchNames(name, 1)[0]) : null),
  };
}

export function openChat() {
  editingDeck = null;
  if (!chat) chat = { mem: newChat(mode), log: [{ who: 'bot', lines: ['¡Hola! Soy tu asistente de mazos. Dime qué mazo quieres y la IA lo monta con las cartas de tu colección (tarda 1 minuto o más; sin internet lo hago yo al momento).', 'Por ejemplo: «Hazme un mazo azul y blanco, lo más guarro posible», «Un Commander con fichas» o «¿Qué comandantes tengo?». Escribe «ayuda» para ver todo lo que entiendo.'], chips: SUGGESTIONS }] };
  chat.mem.mode = chat.mem.mode || mode;
  const list = h('div', { class: 'dc-chatlog' });
  const input = h('input', { class: 'field-input dc-chatin', placeholder: 'Escribe lo que quieres…', maxLength: 300, enterKeyHint: 'send' });
  const send = async (text) => {
    text = (text ?? input.value).trim();
    if (!text) return;
    input.value = '';
    chat.log.push({ who: 'me', lines: [text] });
    const wait = { who: 'bot', lines: ['Pensando…'], wait: true };
    chat.log.push(wait);
    paint();
    if (!(await ready())) { wait.lines = ['No se pudo cargar la base de cartas.']; wait.wait = false; paint(); return; }
    await new Promise((r) => setTimeout(r, 30)); // deja pintar «Pensando…»
    let res = null;
    // preguntas generales (colección, precios, cartas, reglas); si no, mazos
    try { res = await answerGeneral(text, generalCtx()); } catch (e) { console.error(e); res = null; }
    try { res = res || chatTurn(text, chat.mem, myPool()); } catch (e) { console.error(e); res = { lines: ['Algo ha fallado al montar el mazo. Prueba a pedírmelo de otra forma.'] }; }
    Object.assign(wait, res, { wait: false, q: text });
    // lo que el asistente no entiende se lo pregunta a la IA (con tu colección)
    if (res.askAi && reviewEnabled() && navigator.onLine !== false) return askAi(text, wait, res.candidates, res.candidateNames);
    // si pides un mazo nuevo, lo monta la IA directamente (el del asistente queda de reserva)
    if (res.deck && !res.steps && !res.save && !res.deck.ai && reviewEnabled() && navigator.onLine !== false) return aiBuild(res.deck, wait);
    if (res.steps && res.deck) { paint(); setTimeout(() => stepMode(res.deck, optsOf(res.deck), () => openChat(), chat.mem.seed), 700); return; }
    if (res.save && res.deck) {
      const deck = saveAuto(res.deck, chatDeckName(res.deck), false, true);
      wait.lines = [`💾 Guardado «${deck.name || chatDeckName(res.deck)}» en tu biblioteca.`];
      wait.savedId = deck.id;
      wait.deck = null;
    }
    paint();
  };
  // pregunta libre a la IA sobre tu colección
  const askAi = async (question, msg, candidates = msg.candidates || [], candidateNames = msg.candidateNames || []) => {
    const local = { lines: msg.lines, cards: msg.cards, chips: msg.chips };
    Object.assign(msg, { wait: true, askAi: false, chips: null, cards: null, sources: null, candidates, candidateNames,
      lines: ['🧠 Consultando la IA… Puede tardar 1 minuto o más: está mirando datos de la comunidad y tu colección.'] });
    paint();
    try {
      const lib = L.reload();
      const decks = (lib.decks || []).slice(0, 12).map((d) => `${d.name} (${d.format === 'commander' ? 'Commander' : 'Duelo'}, ${Object.values(d.cards || {}).reduce((a, c) => a + (c.n || 0), 0)} cartas)`);
      const history = chat.log.filter((m) => m !== msg && !m.wait).slice(-6).map((m) => `${m.who === 'me' ? 'Jugador' : 'Asistente'}: ${(m.lines || []).join(' ').slice(0, 300)}`);
      const a = await aiAsk(question, myPool(), { decks, history, candidates, candidateNames });
      const parts = a.text.split('\n').map((l) => l.trim()).filter(Boolean);
      Object.assign(msg, { wait: false, lines: ['🧠 ' + parts[0], ...parts.slice(1)],
        sources: a.sources, web: a.web,
        cards: a.cards.map((x) => ({ card: x.card, n: x.owned, note: x.card.typeLine })),
        // botones para montar el mazo con los comandantes que recomienda la IA (los suyos primero)
        chips: msg.keepLocal ? (() => {
          const cmd = a.cards.filter((x) => canBeCommander(x.card)).map((x) => `Commander con ${(x.card.printedName || x.card.name).split(',')[0]} de comandante`);
          return cmd.length ? [...new Set([...cmd, ...(local.chips || [])])].slice(0, 3) : local.chips;
        })() : null });
    } catch (e) {
      Object.assign(msg, { wait: false, askAi: true, ...local,
        lines: ['⚠ ' + (e.message || 'La IA no ha podido responder.') + (msg.keepLocal ? ' Mientras tanto, esto es lo que calcula la app:' : ''), ...(msg.keepLocal ? local.lines : local.lines.slice(0, 1))] });
    }
    paint();
  };
  // la IA monta el mazo con lo que has pedido en la conversación
  const aiBuild = async (base, msg = null) => {
    const asked = chat.log.filter((m) => m.who === 'me').slice(-3).map((m) => m.lines[0]).join(' · ');
    const local = msg ? { deck: msg.deck, lines: msg.lines, chips: msg.chips, cards: msg.cards } : null;
    const wait = msg || { who: 'bot' };
    Object.assign(wait, { wait: true, deck: null, chips: null, cards: null,
      lines: ['🧠 Consultando la IA… Puede tardar 1 minuto o más: está montando el mazo con las cartas de tu colección.'] });
    if (!msg) chat.log.push(wait);
    paint();
    try {
      const { deck } = await aiBuildDeck(base, myPool(), asked);
      chat.mem.deck = deck;
      Object.assign(wait, { wait: false, deck, lines: [
        `🧠 «${deck.aiName || chatDeckName(deck)}», montado por la IA con cartas de tu colección.`,
        deck.aiPlan ? 'Plan: ' + deck.aiPlan : null,
        ...(deck.combos || []).slice(0, 3).map((c) => `🔗 ${c.cards.join(' + ')}${c.result && c.result.length ? ' → ' + c.result[0] : ''}`),
        ...(deck.aiTips || []).slice(0, 2).map((t) => '• ' + t),
      ].filter(Boolean), chips: ['Carta a carta', 'Guárdalo'] });
    } catch (e) {
      Object.assign(wait, local
        ? { wait: false, ...local, lines: ['⚠ ' + (e.message || 'La IA no ha podido montar el mazo.') + ' Te dejo el mazo que calcula la app (puedes pulsar «Que la IA lo monte» para reintentarlo):', ...local.lines] }
        : { wait: false, lines: ['⚠ ' + (e.message || 'La IA no ha podido montar el mazo.'), 'El mazo del asistente sigue ahí arriba: puedes guardarlo igual.'] });
    }
    paint();
  };
  const fullView = (m) => {
    const o = optsOf(m.deck);
    autoResult(o, m.deck, myPool(), chat.mem.seed, () => openChat());
  };
  const bubble = (m, i) => h('div', { class: `dc-msg ${m.who}${m.wait ? ' wait' : ''}` },
    m.lines.map((l) => h('p', { class: l.startsWith('⚠') ? 'warn' : l.startsWith('•') ? 'li' : '' }, l)),
    m.deck ? h('div', { class: 'dc-msgdeck' },
      h('span', { class: 'dc-pips' }, m.deck.colors.map((c) => pip(c))),
      h('span', { class: 'lib-count' + (m.deck.total === m.deck.target ? ' ok' : '') }, `${m.deck.total}/${m.deck.target}`),
      h('button', { class: 'act small primary', onClick: () => fullView(m) }, '📜 Ver mazo completo'),
      h('button', { class: 'act small primary', onClick: () => stepMode(m.deck, optsOf(m.deck), () => openChat(), chat.mem.seed) }, '🃏 Carta a carta'),
      i === chat.log.length - 1 || m.deck === chat.mem.deck ? h('button', { class: 'act small', onClick: () => send('Guárdalo') }, '💾 Guardar') : null,
      reviewEnabled() && !m.deck.ai && m.deck === chat.mem.deck ? h('button', { class: 'act small primary dc-aibtn', onClick: () => aiBuild(m.deck) }, '🧠 Que la IA lo monte') : null) : null,
    m.askAi && m.q && reviewEnabled() && !m.wait ? h('div', { class: 'dc-msgdeck' }, h('button', { class: 'act small primary dc-aibtn', onClick: () => askAi(m.q, m) }, '🧠 Preguntar a la IA')) : null,
    m.sources && m.sources.length ? h('div', { class: 'dc-sources' }, h('span', { class: 'muted' }, m.web ? 'Fuentes consultadas: ' : 'Fuentes: '),
      m.sources.map((x) => h('a', { href: x.url, target: '_blank', rel: 'noopener noreferrer' }, x.title || new URL(x.url).hostname))) : null,
    m.savedId ? h('div', { class: 'dc-msgdeck' }, h('button', { class: 'act small primary', onClick: () => L.deckScreen(m.savedId) }, '📖 Abrir el mazo'), h('button', { class: 'act small', onClick: () => openBuilder(m.savedId) }, '🛠 Ajustarlo a mano')) : null,
    m.cards && m.cards.length ? h('div', { class: 'dc-list dc-msgcards' }, m.cards.map((x) => cardRow(x.card, x.n, x.note))) : null);
  const paint = () => {
    clear(list).append(chat.log.map(bubble));
    const last = chat.log[chat.log.length - 1];
    if (last && last.chips && !last.wait) list.append(h('div', { class: 'dc-chips dc-sugg' }, last.chips.map((c) => h('button', { class: 'dc-chip big', onClick: () => send(c) }, c))));
    requestAnimationFrame(() => { list.scrollTop = list.scrollHeight; setTimeout(() => { list.scrollTop = list.scrollHeight; }, 120); });
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); send(); } });
  screen('Asistente de mazos', () => L.home('creator'),
    h('p', { class: 'muted set-note' }, 'Monta mazos y responde preguntas sobre tu colección («¿cuánto suman mis cartas de 1 a 5 €?»), cartas («¿qué hace Relámpago?») y reglas («¿qué es arrollar?»). Funciona sin conexión salvo los precios. Entiende colores (también Azorius, Izzet, Golgari…), Duelo o Commander, estilo, tribus, temas y «más / sin» cada cosa. «Lo más guarro posible» activa el modo competitivo. Solo usa cartas de tu colección' + (pref('deckExclusive') !== false ? ' que no estén ya en otros mazos tuyos (se puede cambiar en el Creador).' : '.')),
    list,
    h('div', { class: 'dc-chatbar' }, input,
      h('button', { class: 'gem small', onClick: () => send() }, 'Enviar'),
      h('button', { class: 'act small', title: 'Empezar de cero', onClick: () => { chat = null; openChat(); } }, '🧹')));
  paint();
  setTimeout(() => input.focus(), 50);
}

/** Opciones con las que se hizo un mazo (para rehacerlo igual). */
function optsOf(d) {
  return {
    format: d.format, colors: d.colors, style: d.style, commander: d.commander ? d.commander.card.id : null, template: d.template,
    prefer: d.prefer, more: d.more, avoid: d.avoid, tribe: d.tribe || undefined, power: d.power,
    size: d.format === 'commander' ? undefined : d.target, creatures: d.split ? d.split.creatures : undefined, spells: d.split ? d.split.spells : undefined,
  };
}

/** Añade (o quita, con n negativo) copias de una carta a un mazo guardado. */
function deckPut(deckId, card, n, asCommander = false) {
  const lib = L.reload();
  const deck = lib.decks.find((x) => x.id === deckId);
  if (!deck) return;
  const owned = Object.entries(lib.collection).find(([, e]) => e.id === card.id);
  const e = owned ? owned[1] : L.entryOf(card);
  const k = L.keyOf(e);
  if (deck.cards[k]) deck.cards[k].n += n; else if (n > 0) deck.cards[k] = { ...e, n };
  if (deck.cards[k] && deck.cards[k].n <= 0) { delete deck.cards[k]; if (deck.commander === k) deck.commander = null; }
  else if (asCommander) deck.commander = k;
  L.save();
}

// ------------------------------------------------------------------ montarlo carta a carta
/**
 * Enseña el mazo carta a carta para montarlo en persona: la buscas en tu
 * colección, la pones en el mazo y la confirmas. Si no la encuentras, se
 * rehace el resto del mazo con lo mejor que quede (siempre con tus cartas).
 */
function stepMode(d0, o, onBack, seed = 0, name = null) {
  o = { ...o, colors: d0.colors, commander: d0.commander ? d0.commander.card.id : null, template: d0.template };
  const deckName = name || chatDeckName(d0);
  const deck = L.newDeck(deckName, d0.format);
  { const lib = L.reload(); const dd = lib.decks.find((x) => x.id === deck.id); if (dd) { dd.template = d0.template; L.save(); } }
  let d = d0;
  const added = new Map(); // id -> { card, n }
  const basicsAdded = {}; // nombre -> n
  const exclude = new Set(o.exclude || []);
  const history = [];
  const landTarget = d0.landTarget;
  const addedTotal = () => [...added.values()].reduce((a, x) => a + x.n, 0) + Object.values(basicsAdded).reduce((a, b) => a + b, 0);
  const rebuild = () => {
    const base = [...added.values()].filter((x) => !x.card.isLand && (!d.commander || x.card.id !== d.commander.card.id)).map((x) => ({ card: x.card, n: x.n }));
    d = buildDeck(myPool(), { ...o, seed, exclude: [...exclude], lockLands: landTarget, base });
  };
  const queue = () => {
    const items = [];
    const need = (card, n) => n - ((added.get(card.id) || {}).n || 0);
    if (d.commander) { const n = need(d.commander.card, 1); if (n > 0) items.push({ card: d.commander.card, n, reason: d.commander.reason, kind: 'commander' }); }
    const sp = [...d.spells].sort((a, b) => (b.card.isCreature - a.card.isCreature) || (a.card.cmc || 0) - (b.card.cmc || 0));
    for (const x of sp) { const n = need(x.card, x.n); if (n > 0) items.push({ card: x.card, n, reason: x.reason, kind: x.card.isCreature ? 'creature' : 'spell' }); }
    for (const x of d.lands) { const n = need(x.card, x.n); if (n > 0) items.push({ card: x.card, n, reason: x.reason, kind: 'land' }); }
    for (const b of d.basics) { const n = b.n - (basicsAdded[b.name] || 0); if (n > 0) items.push({ card: b.card || cardByName(b.name) || { id: b.name, name: b.name, isLand: true }, n, reason: 'Tierra básica', kind: 'basic', basic: b.name }); }
    return items;
  };
  const KIND = { commander: '👑 Comandante', creature: '🐉 Criatura', spell: '✨ Hechizo', land: '🏔 Tierra', basic: '🏔 Tierra básica' };
  const add = (it, n) => {
    if (it.kind === 'basic') basicsAdded[it.basic] = (basicsAdded[it.basic] || 0) + n;
    else { const cur = added.get(it.card.id); if (cur) cur.n += n; else added.set(it.card.id, { card: it.card, n }); }
    deckPut(deck.id, it.card, n, it.kind === 'commander');
    history.push({ it, n });
  };
  const undo = () => {
    const h0 = history.pop();
    if (!h0) return;
    const { it, n } = h0;
    if (h0.excluded) { exclude.delete(it.card.id); rebuild(); }
    if (n) {
      if (it.kind === 'basic') basicsAdded[it.basic] -= n;
      else { const cur = added.get(it.card.id); cur.n -= n; if (cur.n <= 0) added.delete(it.card.id); }
      deckPut(deck.id, it.card, -n);
    }
    paint();
  };
  const finish = () => {
    const total = addedTotal();
    screen('Mazo montado', onBack,
      h('div', { class: 'dc-stepdone' },
        h('h3', {}, total >= d.target ? '🎉 ¡Mazo completo!' : `Mazo guardado con ${total} cartas`),
        h('p', {}, `«${deckName}» está guardado en tu biblioteca con ${total}/${d.target} cartas.`),
        d.warnings.length ? h('div', { class: 'dc-warnings' }, d.warnings.map((w) => h('p', {}, '⚠ ' + w))) : null,
        h('div', { class: 'row-btns' },
          h('button', { class: 'gem small', onClick: () => L.deckScreen(deck.id) }, '📖 Abrir el mazo'),
          h('button', { class: 'gem small bronze', onClick: () => openBuilder(deck.id) }, '🛠 Ajustarlo a mano'),
          history.length ? h('button', { class: 'gem small bronze', onClick: undo }, '↶ Deshacer la última') : null)));
  };
  const paint = () => {
    const items = queue();
    if (!items.length) { finish(); return; }
    const it = items[0];
    const total = addedTotal();
    const pct = Math.min(100, Math.round((total / d.target) * 100));
    const img = it.card.image || null;
    const btnAdd = h('button', { class: 'gem dc-stepok', onClick: () => { add(it, it.n); paint(); } }, it.kind === 'basic' ? `✔ Las he puesto (${it.n})` : it.n > 1 ? `✔ He puesto las ${it.n}` : '✔ La he puesto');
    screen('Montar carta a carta', () => { if (!history.length || confirm('¿Salir? Lo que has puesto ya está guardado en tu biblioteca.')) onBack(); },
      h('div', { class: 'dc-stepbar' },
        h('div', { class: 'dc-progress' }, h('i', { style: { width: pct + '%' } })),
        h('span', {}, `${total}/${d.target} cartas en el mazo · quedan ${items.reduce((a, x) => a + x.n, 0)}`)),
      h('div', { class: 'dc-step' },
        h('button', { class: 'dc-stepimg', onClick: () => it.card.oracle != null && sheet(cardInfo(it.card, [], { price: true })) }, img ? h('img', { src: img, alt: nameOf(it.card) }) : h('div', { class: 'dc-noimg big' }, nameOf(it.card))),
        h('div', { class: 'dc-stepinfo' },
          h('span', { class: 'dc-kind' }, KIND[it.kind]),
          h('h3', {}, nameOf(it.card)),
          it.card.printedName && it.card.printedName !== it.card.name ? h('small', { class: 'muted' }, it.card.name) : null,
          h('p', { class: 'dc-take' }, it.n > 1 ? `Coge ${it.n} copias` : 'Coge 1 copia'),
          h('p', { class: 'dc-why' }, it.reason),
          h('div', { class: 'dc-stepbtns' },
            btnAdd,
            it.n > 1 && it.kind !== 'basic' ? h('button', { class: 'act', onClick: () => {
              add(it, 1); exclude.add(it.card.id); history[history.length - 1].excluded = true; rebuild(); paint();
            } }, 'Sólo encuentro 1') : null,
            it.kind !== 'basic' ? h('button', { class: 'act', onClick: () => {
              if (it.kind === 'commander') { toast('El comandante es la base del mazo: si no lo tienes, vuelve y elige otro.', 'warn'); return; }
              exclude.add(it.card.id); history.push({ it, n: 0, excluded: true }); rebuild(); toast('Busco otra carta que encaje en su lugar…', 'info'); paint();
            } }, '✖ No la tengo a mano') : null,
            history.length ? h('button', { class: 'act', onClick: undo }, '↶ Atrás') : null,
            h('button', { class: 'act', onClick: finish }, '⏹ Terminar aquí')))));
    btnAdd.focus();
  };
  paint();
}

// ------------------------------------------------------------------ hacerlo solo
function autoSetup(prev = {}) {
  const fmt = prev.format || mode || '1v1';
  const o = { format: fmt, colors: [], commander: null, basics: true, template: (TEMPLATES[fmt][fmt === 'commander' ? 0 : 1] || {}).id, ...prev };
  if (fmt !== 'commander' && !prev.template) o.template = 'auto';
  const body = h('div', {});
  const paint = async () => {
    if (!(await ready(() => clear(body).append(h('p', { class: 'muted' }, 'Abriendo el grimorio de cartas…'))))) { clear(body).append(h('p', { class: 'warn' }, 'No se pudo cargar la base de cartas.')); return; }
    const pool = myPool();
    const legends = pool.filter((x) => canBeCommander(x.card));
    const M = MODES[o.format];
    const tplOpts = Object.fromEntries([...(o.format === '1v1' ? [['auto', 'Automático']] : []), ...TEMPLATES[o.format].map((t) => [t.id, t.name])]);
    const seg = (opts, cur, set) => h('div', { class: 'seg' }, Object.entries(opts).map(([k, l]) => h('button', { class: 'sigil-opt' + (cur === k ? ' on' : ''), onClick: () => { set(k); paint(); } }, l)));
    const tpl = templateById(o.format, o.template);
    clear(body).append(
      h('div', { class: 'dc-modebar' }, h('span', { class: 'dc-modebadge' }, `${M.icon} Modo: ${M.name}`), h('span', { class: 'muted dc-rules' }, M.rules)),
      o.format === 'commander' ? [
        h('div', { class: 'field-label' }, 'Comandante'),
        legends.length ? h('div', { class: 'dc-legends' },
          h('button', { class: 'sigil-opt' + (!o.commander ? ' on' : ''), onClick: () => { o.commander = null; paint(); } }, '✨ El que mejor encaje'),
          legends.map((x) => h('button', { class: 'sigil-opt dc-legend' + (o.commander === x.card.id ? ' on' : ''), onClick: () => { o.commander = x.card.id; paint(); } },
            small(x.card.image) ? h('img', { src: small(x.card.image), alt: '' }) : null, nameOf(x.card))))
          : h('p', { class: 'warn' }, 'No tienes criaturas legendarias en tu colección: hace falta una para ser comandante.'),
      ] : [
        h('div', { class: 'field-label' }, 'Colores'),
        h('div', { class: 'dc-colors' },
          h('button', { class: 'sigil-opt' + (!o.colors.length ? ' on' : ''), onClick: () => { o.colors = []; paint(); } }, '✨ Los que mejor me vayan'),
          COLORS.map((c) => pip(c, o.colors.includes(c), () => {
            o.colors = o.colors.includes(c) ? o.colors.filter((x) => x !== c) : [...o.colors, c].slice(-3);
            paint();
          }))),
      ],
      h('div', { class: 'field-label' }, 'Estructura del mazo'),
      seg(tplOpts, o.template, (v) => { o.template = v; }),
      h('p', { class: 'muted set-note' }, tpl ? `${tpl.origin} ${tpl.rows.map((r) => `${r.label}: ${r.n}`).join(' · ')}.` : 'Elige la estructura según las cartas que tengas (agresivo, equilibrado o control).'),
      h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: o.basics, onChange: (e) => { o.basics = e.target.checked; } }), 'Usar tierras básicas aunque no estén en mi colección (las de tu caja)'),
      h('button', { class: 'gem wide', style: { marginTop: '10px' }, disabled: !pool.length || (o.format === 'commander' && !legends.length), onClick: () => runAuto({ ...o, template: o.template === 'auto' ? null : o.template }) }, '✨ Crear mazo'),
      !pool.length ? h('p', { class: 'warn' }, 'Tu colección está vacía: escanea tus cartas en «Mi colección».') : null);
  };
  screen(`Hacer el mazo solo · ${MODES[o.format].name}`, () => L.home('creator'), body);
  paint();
}

function runAuto(o, seed = 0, onBack = null) {
  const pool = myPool();
  const t0 = performance.now();
  const d = buildDeck(pool, { ...o, seed });
  d._ms = Math.round(performance.now() - t0);
  autoResult(o, d, pool, seed, onBack);
}

/** Nombre del mazo a partir de sus colores y estilo (p. ej. «Rojo-verde agresivo»). */
function deckTitle(d) {
  if (d.aiName) return d.aiName.slice(0, 40);
  const cols = d.colors.map((c) => COLOR_ES[c]);
  const base = d.commander ? nameOf(d.commander.card).split(',')[0] : cols.length ? cols[0].charAt(0).toUpperCase() + cols[0].slice(1) + (cols.length > 1 ? '-' + cols.slice(1).join('-') : '') : 'Incoloro';
  return d.commander ? `Commander de ${base}` : `${base} ${STYLE_ADJ[d.style] || ''}`.trim();
}

function curveChart(curve) {
  const max = Math.max(1, ...Object.values(curve));
  return h('div', { class: 'dc-curve', title: 'Curva de maná (cartas por coste)' },
    [0, 1, 2, 3, 4, 5, 6].map((k) => h('div', { class: 'dc-bar' },
      h('i', { style: { height: `${(curve[k] / max) * 100}%` } }), h('b', {}, curve[k] || ''), h('span', {}, k === 6 ? '6+' : k))));
}

function rolesLine(roles) {
  return h('div', { class: 'dc-roles' }, Object.entries(ROLE_LABEL).filter(([k]) => roles[k]).map(([k, l]) => h('span', { class: 'dc-chip' }, `${l} ${roles[k]}`)));
}

/** Tabla «estructura → lo que lleva el mazo». */
function structureTable(t, list, withCmd = false) {
  const cov = templateCoverage(t, list);
  return h('div', { class: 'dc-structure' },
    h('b', {}, `Estructura: ${t.name}`),
    h('table', { class: 'dc-tpl-rows' }, h('tbody', {},
      withCmd ? h('tr', { class: 'ok' }, h('td', {}, 'Comandante'), h('td', {}, '1'), h('td', {}, '1 ✔')) : null,
      cov.map((r) => {
        const ok = r.key === 'plan' || r.key === 'spells' ? r.have >= r.n : r.key === 'lands' ? Math.abs(r.have - r.n) <= 1 : r.have >= r.n;
        return h('tr', { class: ok ? 'ok' : 'low' }, h('td', {}, r.label), h('td', {}, `${r.n}`, h('small', {}, ` (${r.range})`)), h('td', {}, `${r.have} ${ok ? '✔' : ''}`));
      }))));
}

function cardRow(card, n, reason, onClick) {
  return h('button', { class: 'dc-row', onClick: onClick || (() => sheet(cardInfo(card, [], { price: true }))) },
    small(card.image) ? h('img', { src: small(card.image), alt: '', loading: 'lazy' }) : h('span', { class: 'dc-noimg' }),
    h('span', { class: 'dc-row-txt' }, h('b', {}, n ? `${n}× ${nameOf(card)}` : nameOf(card)), reason ? h('small', {}, reason) : null),
    h('span', { class: 'dc-cmc' }, card.isLand ? '' : card.cmc ?? ''));
}

function autoResult(o, d, pool, seed, onBack = null) {
  const title = deckTitle(d);
  const nameInput = h('input', { class: 'field-input lib-name', value: title, maxLength: 40 });
  const groups = [
    ['Criaturas', d.spells.filter((s) => s.card.isCreature)],
    ['Hechizos y otros permanentes', d.spells.filter((s) => !s.card.isCreature)],
  ];
  const basicCards = d.basics.map((b) => ({ ...b, card: b.card || cardByName(b.name) || { name: b.name, isLand: true } }));
  const landsN = d.lands.reduce((a, l) => a + l.n, 0) + d.basics.reduce((a, b) => a + b.n, 0);
  screen('Mazo creado', onBack || (() => autoSetup(o)),
    h('div', { class: 'lib-head' },
      nameInput,
      h('span', { class: 'lib-count' + (d.total === d.target ? ' ok' : '') }, `${d.total}/${d.target}`),
      h('span', { class: 'dc-pips' }, d.colors.map((c) => pip(c)))),
    h('p', { class: 'dc-summary' },
      `Mazo ${STYLE_ADJ[d.style] || ''}`,
      d.tribe ? ` con sinergia de ${tribeEs(d.tribe)}` : '',
      d.themes.length ? ` · temas: ${d.themes.slice(0, 3).map((t) => THEME_ES[t]).join(', ')}` : '',
      ` · coste medio ${d.stats.avgCmc} · ${d.stats.creatures} criaturas · ${landsN} tierras`),
    h('div', { class: 'dc-modebar' }, h('span', { class: 'dc-modebadge' }, `${MODES[d.format].icon} Modo: ${MODES[d.format].name}`), h('span', { class: 'muted dc-rules' }, MODES[d.format].rules)),
    h('div', { class: 'dc-stats' }, curveChart(d.stats.curve), rolesLine(d.stats.roles)),
    templateById(d.format, d.template) ? structureTable(templateById(d.format, d.template), [...d.spells, ...d.lands, ...basicCards].map((x) => ({ card: x.card, n: x.n })), !!d.commander) : null,
    d.warnings.length ? h('div', { class: 'dc-warnings' }, d.warnings.map((w) => h('p', {}, '⚠ ' + w))) : null,
    d.ai ? h('div', { class: 'dc-aiplan' }, h('b', {}, '🧠 Montado por la IA'), d.aiPlan ? h('p', {}, d.aiPlan) : null,
      d.aiTips && d.aiTips.length ? h('ul', {}, d.aiTips.map((t) => h('li', {}, t))) : null,
      h('small', { class: 'muted' }, `IA gratuita (${d.provider || 'IA'}). Solo ha usado cartas de tu colección; puede equivocarse.`)) : null,
    synergyBlock(d),
    h('div', { class: 'lib-actions' },
      h('button', { class: 'gem small', onClick: () => saveAuto(d, nameInput.value.trim() || title, false) }, '💾 Guardar mazo'),
      reviewEnabled() ? h('button', { class: 'gem small', onClick: () => openReview(reviewInput(d), pool, (sw) => { applySwapAuto(d, sw); autoResult(o, d, pool, seed, onBack); }) }, '🧠 Revisión de un experto (IA)') : null,
      h('button', { class: 'gem small bronze', onClick: () => runAuto(o, seed + 1, onBack) }, '🎲 Otra versión'),
      h('button', { class: 'gem small', onClick: () => stepMode(d, o, () => autoResult(o, d, pool, seed, onBack), seed, nameInput.value.trim() || title) }, '🃏 Montarlo carta a carta'),
      h('button', { class: 'gem small bronze', onClick: () => saveAuto(d, nameInput.value.trim() || title, true) }, '🛠 Guardar y ajustar a mano'),
      onBack ? h('button', { class: 'gem small bronze', onClick: onBack }, '💬 Volver al asistente') : h('button', { class: 'gem small bronze', onClick: () => autoSetup(o) }, '⚙ Cambiar opciones')),
    d.commander ? [h('h3', { class: 'lib-group' }, 'Comandante'), cardRow(d.commander.card, 1, d.commander.reason)] : null,
    groups.filter(([, l]) => l.length).map(([g, l]) => [
      h('h3', { class: 'lib-group' }, `${g} (${l.reduce((a, s) => a + s.n, 0)})`),
      h('div', { class: 'dc-list' }, l.map((s) => cardRow(s.card, s.n, s.reason))),
    ]),
    h('h3', { class: 'lib-group' }, `Tierras (${landsN})`),
    h('div', { class: 'dc-list' },
      d.lands.map((l) => cardRow(l.card, l.n, l.reason)),
      basicCards.map((b) => cardRow(b.card, b.n, b.owned >= b.n ? 'Tierra básica' : `Tierra básica${b.owned ? ` (tienes ${b.owned} registradas)` : ' (de tu caja)'}`))));
}

/** Planes del mazo (qué cartas los ponen en marcha y cuáles se benefician) y combos. */
function synergyBlock(d) {
  const plans = d.synergy || [];
  const combos = d.combos || [];
  if (!plans.length && !combos.length) return null;
  const names = (l) => [...new Set(l)].slice(0, 6).join(', ') + (new Set(l).size > 6 ? '…' : '');
  return h('div', { class: 'dc-synergy' },
    combos.length ? [h('b', {}, '🔗 Combos en el mazo'), combos.map((c) => h('p', {}, h('strong', {}, c.cards.join(' + ')), c.result.length ? ` → ${c.result.join(', ')}` : ''))] : null,
    plans.length ? [h('b', {}, '⚙ Cómo se ayudan las cartas'), plans.slice(0, 4).map((x) => h('p', {},
      h('strong', {}, x.label.charAt(0).toUpperCase() + x.label.slice(1)), ': ', names(x.enablers), ' lo ponen en marcha → ', names(x.payoffs), ' sacan provecho.'))] : null);
}

/** Datos del mazo creado para la revisión con IA. */
function reviewInput(d) {
  return {
    format: d.format, colors: d.colors, commander: d.commander ? d.commander.card : null,
    list: d.spells.map((s) => ({ card: s.card, n: s.n })),
    lands: d.lands.reduce((a, l) => a + l.n, 0) + d.basics.reduce((a, b) => a + b.n, 0),
  };
}

/** Aplica un cambio propuesto por la IA al mazo creado (aún sin guardar). */
function applySwapAuto(d, sw) {
  const i = d.spells.findIndex((s) => s.card.id === sw.outCard.id);
  if (i < 0) return;
  const out = d.spells[i];
  if (out.n > 1) out.n -= 1; else d.spells.splice(i, 1);
  const cur = d.spells.find((s) => s.card.id === sw.inCard.id);
  if (cur) cur.n += 1; else d.spells.push({ card: sw.inCard, n: 1, reason: 'Propuesta de la revisión con IA' });
}

/**
 * Revisión con IA: plan, fuerzas, debilidades, sinergias y cambios (sólo con
 * cartas de tu colección). onApply(swap) aplica un cambio.
 */
export async function openReview(input, pool, onApply) {
  const box = h('div', { class: 'dc-review' }, h('h3', {}, '🧠 Revisión de un experto'), h('p', { class: 'muted' }, 'Pensando… (con IA gratuita puede tardar hasta un minuto)'));
  const close = sheet(box);
  let res;
  try { res = await reviewDeck(input, pool); } catch (e) {
    clear(box).append(h('h3', {}, '🧠 Revisión de un experto'), h('p', { class: 'warn' }, e.message || 'No se pudo hacer la revisión.'));
    return;
  }
  const r = res.review;
  const list = (title, items, cls = '') => (items && items.length ? [h('b', {}, title), h('ul', { class: cls }, items.map((t) => h('li', {}, t)))] : null);
  const applied = new Set();
  clear(box).append(
    h('h3', {}, '🧠 Revisión de un experto', r.score ? h('span', { class: 'dc-score' }, ` · cohesión ${r.score}/10`) : null),
    r.plan ? h('p', { class: 'dc-plan' }, r.plan) : null,
    list('👍 Puntos fuertes', r.strengths),
    list('👎 Puntos débiles', r.weaknesses),
    r.synergies.length ? [h('b', {}, '🔗 Cartas que se potencian'), h('ul', {}, r.synergies.map((x) => h('li', {}, h('strong', {}, x.cards.join(' + ')), ': ', x.why)))] : null,
    [h('b', {}, '🔄 Cambios con cartas de tu colección'),
      r.swaps.length ? h('div', { class: 'dc-swaps' }, r.swaps.map((sw) => {
        const btn = onApply ? h('button', { class: 'act small primary', onClick: () => { if (applied.has(sw.in)) return; applied.add(sw.in); onApply(sw); setText(btn, '✔ Hecho'); btn.disabled = true; } }, 'Aplicar') : null;
        return h('div', { class: 'dc-swap' }, h('p', {}, '➖ ', h('strong', {}, nameOf(sw.outCard)), '  ➕ ', h('strong', {}, nameOf(sw.inCard))), sw.why ? h('small', {}, sw.why) : null, btn);
      })) : h('p', { class: 'muted' }, 'No propone cambios: con tu colección, el mazo ya está bien montado.')],
    list('🎯 Cómo jugarlo', r.tips),
    h('p', { class: 'muted dc-ai-note' }, `Revisión hecha con IA gratuita (${res.provider}). Puede equivocarse: tómala como la opinión de un amigo.`),
    h('div', { class: 'row-btns' }, h('button', { class: 'act', onClick: () => close() }, 'Cerrar')));
}

/** Revisión con IA de un mazo ya guardado (los cambios se aplican al mazo). */
export async function reviewSavedDeck(deckId) {
  if (!(await ready())) { toast('No se pudo cargar la base de cartas.', 'warn'); return; }
  const lib = L.reload();
  const deck = lib.decks.find((d) => d.id === deckId);
  if (!deck) return;
  const rows = Object.entries(deck.cards).map(([k, e]) => ({ k, e, card: L.cardOfEntry(e) })).filter((x) => x.card);
  const cmd = deck.commander && rows.find((x) => x.k === deck.commander);
  const list = rows.filter((x) => x !== cmd).map((x) => ({ card: x.card, n: x.e.n }));
  const colors = COLORS.filter((c) => [...rows].some((x) => (deck.format === 'commander' ? (x.card.colorIdentity || x.card.colors || []) : (x.card.colors || [])).includes(c)));
  const input = { format: deck.format === 'commander' ? 'commander' : '1v1', colors, commander: cmd ? cmd.card : null, list, lands: list.filter((x) => x.card.isLand).reduce((a, x) => a + x.n, 0) };
  openReview(input, myPool(deckId), (sw) => {
    const lib2 = L.reload();
    const d2 = lib2.decks.find((d) => d.id === deckId);
    const outK = Object.keys(d2.cards).find((k) => d2.cards[k].id === sw.outCard.id);
    if (outK) { d2.cards[outK].n -= 1; if (d2.cards[outK].n <= 0) delete d2.cards[outK]; }
    const owned = Object.entries(lib2.collection).find(([, e]) => e.id === sw.inCard.id);
    const e = owned ? owned[1] : L.entryOf(sw.inCard);
    const k = L.keyOf(e);
    if (d2.cards[k]) d2.cards[k].n += 1; else d2.cards[k] = { ...e, n: 1 };
    L.save();
    toast(`Cambiado: ${nameOf(sw.outCard)} → ${nameOf(sw.inCard)}`);
  });
}

/** Guarda el mazo creado en tu biblioteca. */
function saveAuto(d, name, thenEdit, stay = false) {
  const lib = L.reload();
  const deck = L.newDeck(name, d.format);
  deck.template = d.template;
  const entryFor = (card) => {
    const owned = Object.entries(lib.collection).find(([, e]) => e.id === card.id);
    return owned ? owned[1] : L.entryOf(card);
  };
  const put = (card, n) => {
    const e = entryFor(card);
    const k = L.keyOf(e);
    if (deck.cards[k]) deck.cards[k].n += n; else deck.cards[k] = { ...e, n };
    return k;
  };
  if (d.commander) deck.commander = put(d.commander.card, 1);
  for (const s of d.spells) put(s.card, s.n);
  for (const l of d.lands) put(l.card, l.n);
  for (const b of d.basics) { const c = b.card || cardByName(b.name); if (c) put(c, b.n); }
  L.save();
  toast(`Mazo «${name}» guardado en tu biblioteca.`, 'info');
  if (stay) return deck;
  if (thenEdit) openBuilder(deck.id); else L.deckScreen(deck.id);
  return deck;
}

// ------------------------------------------------------------------ construirlo yo
function newBuilderDialog(fmt = mode || '1v1', template = null) {
  let format = fmt;
  let tpl = template || TEMPLATES[format][format === 'commander' ? 0 : 1].id;
  const name = h('input', { class: 'field-input', placeholder: 'Nombre del mazo', maxLength: 40, value: `Mazo ${L.lib.decks.length + 1}` });
  const segs = h('div', {});
  const paint = () => clear(segs).append(
    h('div', { class: 'seg' },
      h('button', { class: 'sigil-opt' + (format === '1v1' ? ' on' : ''), onClick: () => { format = '1v1'; tpl = TEMPLATES['1v1'][1].id; paint(); } }, icon('swords'), 'Duelo (60)'),
      h('button', { class: 'sigil-opt' + (format === 'commander' ? ' on' : ''), onClick: () => { format = 'commander'; tpl = TEMPLATES.commander[0].id; paint(); } }, icon('crown'), 'Commander (100)')),
    h('p', { class: 'muted set-note' }, MODES[format].rules),
    h('label', { class: 'field-label', style: { marginTop: '8px', display: 'block' } }, 'Estructura'),
    h('div', { class: 'seg' }, TEMPLATES[format].map((t) => h('button', { class: 'sigil-opt' + (tpl === t.id ? ' on' : ''), onClick: () => { tpl = t.id; paint(); } }, t.name))),
    h('p', { class: 'muted set-note' }, templateById(format, tpl).rows.map((r) => `${r.label}: ${r.n}`).join(' · ')));
  paint();
  const close = sheet(h('div', {},
    h('h3', {}, 'Construir un mazo'),
    h('label', { class: 'field-label' }, 'Nombre'), name,
    h('label', { class: 'field-label', style: { marginTop: '10px', display: 'block' } }, 'Modo de juego'), segs,
    h('div', { class: 'actions', style: { marginTop: '14px' } },
      h('button', { class: 'act primary', onClick: () => { const d = L.newDeck(name.value.trim() || 'Mazo nuevo', format); d.template = tpl; L.save(); close(); openBuilder(d.id); } }, 'Empezar'))));
  setTimeout(() => name.select(), 80);
}

/** Constructor manual para un mazo: tu colección a un lado, el mazo al otro. */
export async function openBuilder(deckId) {
  editingDeck = deckId;
  screen('Creador de mazos', () => L.home('creator'), h('p', { class: 'muted' }, 'Abriendo el grimorio de cartas…'));
  if (!(await ready())) { toast('No se pudo cargar la base de cartas.', 'warn'); return; }
  const f = { q: '', type: 'all', colors: [], sort: 'suggest' };
  const render = () => {
    const lib = L.reload();
    const deck = lib.decks.find((x) => x.id === deckId);
    if (!deck) { L.home('decks'); return; }
    const pool = poolFrom(Object.values(lib.collection), (e) => L.cardOfEntry(e));
    const fmt = deck.format === 'commander' ? 'commander' : '1v1';
    const size = fmt === 'commander' ? 100 : 60;
    // el mazo como cartas completas
    const current = [];
    for (const [k, e] of Object.entries(deck.cards)) {
      const card = L.cardOfEntry(e);
      if (card) current.push({ k, e, card, n: e.n });
    }
    const cmdCard = deck.commander && deck.cards[deck.commander] ? L.cardOfEntry(deck.cards[deck.commander]) : null;
    const inDeck = new Map();
    for (const c of current) inDeck.set(c.card.id, (inDeck.get(c.card.id) || 0) + c.n);
    const advice = deckAdvice(current.map((c) => ({ card: c.card, n: c.n })), fmt);
    const sug = suggestCards(pool, current.filter((c) => c.k !== deck.commander).map((c) => ({ card: c.card, n: c.n })), { format: fmt, commanderCard: cmdCard, colors: f.colors, template: deck.template }, 12);
    const sugRank = new Map(sug.map((s, i) => [s.card.id, { i, reason: s.reason, score: s.score }]));
    const total = advice.stats.count;

    const addOne = (x) => {
      const n = inDeck.get(x.card.id) || 0;
      const cap = x.card.isLand && /Basic/.test(x.card.typeLine) ? 99 : fmt === 'commander' ? 1 : 4;
      if (n >= Math.min(cap, x.owned) && !/Basic/.test(x.card.typeLine)) { toast(n >= cap ? (fmt === 'commander' ? 'En Commander sólo va una copia de cada carta.' : 'Máximo 4 copias de cada carta.') : `Sólo tienes ${x.owned} ${x.owned === 1 ? 'copia' : 'copias'}.`, 'warn'); return; }
      const k = L.keyOf(x.entry);
      if (deck.cards[k]) deck.cards[k].n += 1; else deck.cards[k] = { ...x.entry, n: 1 };
      L.save();
      render();
    };
    const changeN = (k, d) => {
      const e = deck.cards[k];
      if (!e) return;
      e.n += d;
      if (e.n <= 0) { delete deck.cards[k]; if (deck.commander === k) deck.commander = null; }
      L.save();
      render();
    };

    // --- tu colección (filtrada)
    const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const q = norm(f.q);
    let list = pool.filter((x) => playable(x.card, fmt)
      && (!q || norm(x.card.name + ' ' + (x.card.printedName || '') + ' ' + x.card.typeLine).includes(q))
      && (f.type === 'all' || (f.type === 'creature' ? x.card.isCreature : f.type === 'land' ? x.card.isLand : !x.card.isCreature && !x.card.isLand))
      && (!f.colors.length || (x.card.colors || []).length === 0 || (x.card.colors || []).every((c) => f.colors.includes(c)))
      && (!cmdCard || (x.card.colorIdentity || x.card.colors || []).every((c) => (cmdCard.colorIdentity || cmdCard.colors || []).includes(c))));
    list.sort(f.sort === 'suggest'
      ? (a, b) => (sugRank.has(a.card.id) ? sugRank.get(a.card.id).i : 999) - (sugRank.has(b.card.id) ? sugRank.get(b.card.id).i : 999) || (a.card.cmc || 0) - (b.card.cmc || 0)
      : f.sort === 'cmc' ? (a, b) => (a.card.cmc || 0) - (b.card.cmc || 0) || a.card.name.localeCompare(b.card.name)
        : (a, b) => nameOf(a.card).localeCompare(nameOf(b.card)));
    const tiles = list.slice(0, 240).map((x) => {
      const n = inDeck.get(x.card.id) || 0;
      const s = sugRank.get(x.card.id);
      return h('button', { class: 'dc-tile' + (s && s.i < 8 ? ' sug' : '') + (n ? ' used' : ''), title: s ? `Sugerida: ${s.reason}` : nameOf(x.card), onClick: () => addOne(x) },
        small(x.card.image) ? h('img', { src: small(x.card.image), alt: nameOf(x.card), loading: 'lazy' }) : h('span', { class: 'dc-noimg' }, nameOf(x.card)),
        h('span', { class: 'dc-own' }, `${n}/${x.owned}`),
        s && s.i < 8 ? h('span', { class: 'dc-star', title: s.reason }, '★') : null);
    });
    const filterBar = h('div', { class: 'dc-filters' },
      h('input', { class: 'field-input', type: 'search', placeholder: 'Buscar en tu colección…', value: f.q, onChange: (e) => { f.q = e.target.value; render(); } }),
      h('div', { class: 'seg' }, Object.entries({ all: 'Todo', creature: 'Criaturas', spell: 'Hechizos', land: 'Tierras' }).map(([k, l]) => h('button', { class: 'sigil-opt' + (f.type === k ? ' on' : ''), onClick: () => { f.type = k; render(); } }, l))),
      h('div', { class: 'dc-colors' }, COLORS.map((c) => pip(c, f.colors.includes(c), () => { f.colors = f.colors.includes(c) ? f.colors.filter((x) => x !== c) : [...f.colors, c]; render(); }))),
      h('div', { class: 'seg' }, Object.entries({ suggest: '★ Sugeridas', cmc: 'Coste', name: 'Nombre' }).map(([k, l]) => h('button', { class: 'sigil-opt' + (f.sort === k ? ' on' : ''), onClick: () => { f.sort = k; render(); } }, l))));

    // --- el mazo
    const rows = current.sort((a, b) => (a.k === deck.commander ? -1 : b.k === deck.commander ? 1 : 0) || (a.card.isLand - b.card.isLand) || (a.card.cmc || 0) - (b.card.cmc || 0) || nameOf(a.card).localeCompare(nameOf(b.card)))
      .map((c) => h('div', { class: 'dc-deckrow' + (c.k === deck.commander ? ' cmd' : '') },
        h('button', { class: 'dc-deckname', onClick: () => sheet(cardInfo(c.card, [], { price: true })) }, c.k === deck.commander ? '👑 ' : '', nameOf(c.card)),
        fmt === 'commander' && c.card.isLegendary && c.card.isCreature && c.k !== deck.commander ? h('button', { class: 'act small', title: 'Hacer comandante', onClick: () => { deck.commander = c.k; L.save(); render(); } }, '👑') : null,
        h('button', { class: 'act small', onClick: () => changeN(c.k, -1) }, '−'),
        h('b', {}, c.n),
        h('button', { class: 'act small', onClick: () => { const x = pool.find((p) => p.card.id === c.card.id); if (x) addOne(x); else changeN(c.k, 1); } }, '+')));
    const complete = () => {
      const base = current.filter((c) => c.k !== deck.commander).map((c) => ({ card: c.card, n: c.n }));
      const d = buildDeck(pool, { format: fmt, commander: cmdCard ? cmdCard.id : null, colors: f.colors.length ? f.colors : undefined, base, template: tplB.id });
      let added = 0;
      const lib2 = L.lib;
      const put = (card, n) => {
        const owned = Object.values(lib2.collection).find((e) => e.id === card.id);
        const e = owned || L.entryOf(card);
        const k = L.keyOf(e);
        const have = deck.cards[k] ? deck.cards[k].n : 0;
        const add = n - have;
        if (add <= 0) return;
        if (deck.cards[k]) deck.cards[k].n = n; else deck.cards[k] = { ...e, n };
        added += add;
      };
      if (!cmdCard && d.commander) deck.commander = (() => { put(d.commander.card, 1); const e = Object.values(lib2.collection).find((x) => x.id === d.commander.card.id) || L.entryOf(d.commander.card); return L.keyOf(e); })();
      for (const s of d.spells) put(s.card, s.n);
      const landsHave = current.filter((c) => c.card.isLand).reduce((a, c) => a + c.n, 0);
      if (landsHave === 0) { for (const l of d.lands) put(l.card, l.n); for (const b of d.basics) { const c = b.card || cardByName(b.name); if (c) put(c, b.n); } }
      L.save();
      toast(added ? `Añadidas ${added} cartas que encajan con tu mazo.` : 'No hay más cartas de tu colección que encajen.', 'info', 4000);
      render();
    };
    const tplB = templateById(fmt, deck.template) || TEMPLATES[fmt][fmt === 'commander' ? 0 : 1];
    const deckPanel = h('div', { class: 'dc-deck' },
      h('div', { class: 'lib-head' },
        h('b', { class: 'dc-deckttl' }, deck.name),
        h('span', { class: 'dc-modebadge small' }, `${MODES[fmt].icon} ${MODES[fmt].name}`),
        h('span', { class: 'lib-count' + (total === size ? ' ok' : '') }, `${total}/${size}`)),
      structureTable(tplB, current.filter((c) => c.k !== deck.commander).map((c) => ({ card: c.card, n: c.n })), fmt === 'commander' && !!cmdCard),
      h('div', { class: 'seg dc-tplseg' }, TEMPLATES[fmt].map((t) => h('button', { class: 'sigil-opt' + (tplB.id === t.id ? ' on' : ''), onClick: () => { deck.template = t.id; L.save(); render(); } }, t.name))),
      curveChart(advice.stats.curve),
      rolesLine(advice.stats.roles),
      advice.tips.length ? h('div', { class: 'dc-warnings' }, advice.tips.slice(0, 3).map((t) => h('p', {}, '💡 ' + t))) : null,
      h('div', { class: 'lib-actions' },
        total < size ? h('button', { class: 'gem small', onClick: complete }, '✨ Completar con lo mejor') : null,
        h('button', { class: 'gem small bronze', onClick: () => L.deckScreen(deck.id) }, 'Ver mazo')),
      h('div', { class: 'dc-basics' }, h('span', {}, 'Tierras básicas:'), COLORS.map((c) => h('button', { class: 'dc-basic', title: `Añadir ${BASICS[c]}`, style: { '--c': manaColor(c) }, onClick: () => {
        const card = cardByName(BASICS[c]);
        if (!card) return;
        const owned = Object.values(L.lib.collection).find((e) => e.id === card.id);
        const e = owned || L.entryOf(card);
        const k = L.keyOf(e);
        if (deck.cards[k]) deck.cards[k].n += 1; else deck.cards[k] = { ...e, n: 1 };
        L.save();
        render();
      } }, '+'))),
      fmt === 'commander' && !cmdCard ? h('p', { class: 'muted set-note' }, 'Elige tu comandante: añade una criatura legendaria y pulsa 👑.') : null,
      h('div', { class: 'dc-decklist' }, rows.length ? rows : h('p', { class: 'muted' }, 'Toca cartas de tu colección para añadirlas. Las marcadas con ★ son las que mejor encajan ahora mismo.')));

    clear(L.root).append(L.shell('Creador de mazos', () => L.home('creator'), h('div', { class: 'book dc-book' },
      h('div', { class: 'dc-split' },
        h('div', { class: 'deck-view parchment dc-pool' }, filterBar,
          h('div', { class: 'dc-grid' }, tiles.length ? tiles : h('p', { class: 'muted' }, 'No hay cartas de tu colección con estos filtros.')),
          list.length > 240 ? h('p', { class: 'muted' }, `Mostrando 240 de ${list.length}: usa la búsqueda o los filtros.`) : null),
        h('div', { class: 'deck-view parchment dc-side' }, deckPanel)))));
  };
  render();
}
