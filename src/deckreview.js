// Revisión de mazos con IA: manda el mazo y las cartas de TU colección que
// podrían entrar a la función «deck-review» de Supabase, que consulta una IA con
// capa gratuita. Gratis para el jugador: no hace falta cuenta de ninguna IA.
// Los cambios que propone sólo pueden usar cartas de tu colección (se comprueba
// en el servidor y otra vez aquí).

import { SUPABASE_URL, SUPABASE_KEY, DECK_REVIEW_ENABLED } from './config.js';
import { accessToken } from './account.js';
import { baseScore, playable, combosAmong, deckStats } from './deckbuilder.js';
import { synergyTracker } from './synergy.js';
import { sanitizeReview, sanitizeBuild, sanitizeAnswer, LIMITS, BUILD, ASK } from '../supabase/functions/deck-review/logic.js';

const ENDPOINT = `${SUPABASE_URL}/functions/v1/deck-review`;
export const reviewEnabled = () => !!(DECK_REVIEW_ENABLED && SUPABASE_URL && SUPABASE_KEY);

const line = (card, n) => ({
  name: card.name, es: card.printedName || undefined, n,
  cost: card.manaCost || '', type: card.typeLine || '', text: (card.oracle || '').replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim(),
});

/**
 * Cartas de la colección que podrían entrar: de los colores del mazo, que no
 * estén ya en él, ordenadas por lo bien que encajan (las mejores primero).
 */
export function reviewPool(pool, { format, colors, list, commander }) {
  const inDeck = new Set(list.map((x) => x.card.id));
  if (commander) inDeck.add(commander.id);
  const ident = new Set(colors || []);
  const fits = (c) => (format === 'commander' ? (c.colorIdentity || c.colors || []) : (c.colors || [])).every((x) => ident.has(x));
  const syn = synergyTracker([]);
  for (const x of list) syn.add(x.card, x.n);
  if (commander) syn.add(commander, 1);
  return pool
    .filter((x) => !x.card.isLand && !inDeck.has(x.card.id) && playable(x.card, format) && fits(x.card))
    .map((x) => ({ x, s: baseScore(x.card, 'midrange', format) + syn.score(x.card).s }))
    .sort((a, b) => b.s - a.s)
    .slice(0, LIMITS.maxPoolLines)
    .map(({ x }) => x);
}

async function callAi(body) {
  const headers = { 'Content-Type': 'application/json', apikey: SUPABASE_KEY };
  const token = await accessToken().catch(() => null);
  if (token) headers.Authorization = 'Bearer ' + token;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 140000);
  try {
    const r = await fetch(ENDPOINT, { method: 'POST', headers, body: JSON.stringify(body), signal: ctrl.signal });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error(j.error || 'No se pudo conectar con la IA.');
    return j;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('La IA está tardando demasiado. Prueba otra vez en un rato.');
    if (e instanceof TypeError) throw new Error('Sin conexión: la IA necesita internet. El asistente normal sí funciona sin conexión.');
    throw e;
  } finally { clearTimeout(timer); }
}

/**
 * Que la IA monte el mazo. Parte del mazo que ha hecho el asistente (colores, formato,
 * comandante, tierras) y le pasa a la IA tus cartas que encajan y los combos que hay
 * entre ellas. Ella elige las cartas que no son tierra; si se queda corta, se rellena
 * con las del asistente. Devuelve un mazo con la misma forma que buildDeck().
 */
export async function aiBuildDeck(d, pool, prompt = '') {
  const format = d.format;
  const maxCopies = format === 'commander' ? 1 : 4;
  const spellsN = d.spells.reduce((a, s) => a + s.n, 0);
  const landsN = d.lands.reduce((a, l) => a + l.n, 0) + d.basics.reduce((a, b) => a + b.n, 0);
  const cmdId = d.commander ? d.commander.card.id : null;
  // las del asistente van seguro; luego el resto de tu colección que encaja, de mejor a peor
  const ranked = reviewPool(pool, { format, colors: d.colors, list: d.spells.map((s) => ({ card: s.card, n: s.n })), commander: d.commander ? d.commander.card : null });
  const mine = d.spells.map((s) => pool.find((x) => x.card.id === s.card.id)).filter(Boolean);
  const cands = [...new Map([...mine, ...ranked].filter((x) => x.card.id !== cmdId).map((x) => [x.card.id, x])).values()].slice(0, BUILD.maxPool);
  const ids = new Set(cands.map((x) => x.card.id));
  if (cmdId) ids.add(cmdId);
  const nameOf = new Map([...cands.map((x) => [x.card.id, x.card.name]), ...(cmdId ? [[cmdId, d.commander.card.name]] : [])]);
  const combos = combosAmong(ids, format).slice(0, BUILD.maxCombos)
    .map((c) => `${c.cards.map((id) => nameOf.get(id)).join(' + ')}${c.result && c.result.length ? ' → ' + c.result.slice(0, 2).join(', ') : ''}`);
  const poolLines = cands.map((x) => line(x.card, Math.min(x.owned, maxCopies)));
  const j = await callAi({
    mode: 'build', format, colors: d.colors, commander: d.commander ? d.commander.card.name : null,
    prompt: String(prompt || '').slice(0, 300), style: d.style, spells: spellsN, lands: landsN, pool: poolLines, combos,
  });
  // otra comprobación aquí: sólo tus cartas y las copias que tienes
  const b = sanitizeBuild({ nombre: j.build.name, plan: j.build.plan, consejos: j.build.tips,
    cartas: (j.build.cards || []).map((c) => ({ nombre: c.name, n: c.n, motivo: c.why })),
    combos: (j.build.combos || []).map((c) => ({ cartas: c.cards, explicacion: c.why })) }, poolLines, spellsN);
  if (!b) throw new Error('La IA no ha dado un mazo válido. Prueba otra vez.');
  const byName = new Map(cands.map((x) => [x.card.name, x.card]));
  const spells = b.cards.map((c) => ({ card: byName.get(c.name), n: c.n, reason: c.why || 'Elegida por la IA' })).filter((s) => s.card);
  let total = spells.reduce((a, s) => a + s.n, 0);
  for (const s of d.spells) { // si la IA se queda corta, completa con las del asistente
    if (total >= spellsN) break;
    if (spells.some((x) => x.card.id === s.card.id)) continue;
    const n = Math.min(s.n, spellsN - total);
    spells.push({ card: s.card, n, reason: s.reason });
    total += n;
  }
  spells.sort((a, c) => (a.card.cmc || 0) - (c.card.cmc || 0) || a.card.name.localeCompare(c.card.name));
  const inDeck = new Set([...spells.map((s) => s.card.id), ...(cmdId ? [cmdId] : [])]);
  const known = combosAmong(inDeck, format).map((c) => ({ cards: c.cards.map((id) => nameOf.get(id)), result: c.result || [], steps: c.steps || '' }));
  const aiCombos = b.combos.filter((c) => !known.some((k) => c.cards.every((n) => k.cards.includes(n)))).map((c) => ({ cards: c.cards.map((n) => byName.get(n)?.printedName || n), result: [c.why], steps: '' }));
  return {
    deck: {
      ...d, spells, ai: true, aiName: b.name, aiPlan: b.plan, aiTips: b.tips, provider: j.provider,
      combos: [...known, ...aiCombos],
      stats: deckStats(spells.map((s) => ({ card: s.card, n: s.n }))),
      total: (d.commander ? 1 : 0) + total + landsN,
    },
    provider: j.provider,
  };
}

/** Pide la revisión. input: { format, colors, commander (carta o null), list: [{ card, n }], lands }. */
export async function reviewDeck(input, pool) {
  const cands = reviewPool(pool, input);
  const deck = input.list.filter((x) => !x.card.isLand).map((x) => line(x.card, x.n));
  const body = {
    format: input.format, colors: input.colors, commander: input.commander ? input.commander.name : null, lands: input.lands || 0,
    deck, pool: cands.map((x) => line(x.card, x.owned)),
  };
  const headers = { 'Content-Type': 'application/json', apikey: SUPABASE_KEY };
  const token = await accessToken().catch(() => null);
  if (token) headers.Authorization = 'Bearer ' + token;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 140000);
  try {
    const r = await fetch(ENDPOINT, { method: 'POST', headers, body: JSON.stringify(body), signal: ctrl.signal });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error(j.error || 'No se pudo conectar con la revisión.');
    // otra comprobación aquí: sólo cartas del mazo y de tu colección
    const review = sanitizeReview({
      plan: j.review.plan, fuerzas: j.review.strengths, debilidades: j.review.weaknesses, consejos: j.review.tips, nota: j.review.score,
      sinergias: (j.review.synergies || []).map((s) => ({ cartas: s.cards, explicacion: s.why })),
      cambios: (j.review.swaps || []).map((s) => ({ sacar: s.out, meter: s.in, motivo: s.why })),
    }, deck.map((d) => d.name), body.pool.map((p) => p.name));
    const byName = new Map(cands.map((x) => [x.card.name, x.card]));
    const deckByName = new Map(input.list.map((x) => [x.card.name, x.card]));
    review.swaps = review.swaps.map((s) => ({ ...s, inCard: byName.get(s.in), outCard: deckByName.get(s.out) })).filter((s) => s.inCard && s.outCard);
    return { review, provider: j.provider };
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('La IA está tardando demasiado. Prueba otra vez en un rato.');
    throw e;
  } finally { clearTimeout(timer); }
}

/**
 * Pregunta libre a la IA sobre tu colección (lo que el asistente normal no entiende).
 * Se le pasan las cartas más relevantes: legendarias primero (comandantes), luego las mejores.
 */
/** Popularidad en EDHREC (puesto entre todas las cartas) de cada nombre, vía Scryfall. */
async function edhrecRanks(names) {
  const out = new Map();
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    const r = await fetch('https://api.scryfall.com/cards/collection', {
      method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifiers: names.slice(0, 75).map((name) => ({ name })) }),
    }).finally(() => clearTimeout(t));
    const j = await r.json();
    for (const c of j.data || []) if (c.edhrec_rank) out.set(c.name, c.edhrec_rank);
  } catch { /* sin datos de popularidad: no pasa nada */ }
  return out;
}

export async function aiAsk(question, pool, { decks = [], history = [], candidates = [], candidateNames = [] } = {}) {
  // datos de la comunidad: popularidad de cada comandante en EDHREC
  if (candidateNames.length) {
    const ranks = await edhrecRanks(candidateNames);
    candidates = candidates.map((line, i) => {
      const rk = ranks.get(candidateNames[i]);
      return rk ? `${line}; popularidad en EDHREC: puesto ${rk} entre todas las cartas (cuanto más bajo, más jugada)` : line;
    });
  }
  const ranked = pool.filter((x) => !x.card.isBasicLand && !/\bBasic\b/.test(x.card.typeLine || ''))
    .map((x) => ({ x, s: (x.card.isLegendary && x.card.isCreature ? 100 : 0) + baseScore(x.card, 'midrange', 'commander') }))
    .sort((a, b) => b.s - a.s).slice(0, ASK.maxPool).map(({ x }) => x);
  const lines = ranked.map((x) => {
    const c = x.card;
    const text = (c.oracle || '').replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim().slice(0, 150);
    return `${c.name}${c.printedName && c.printedName !== c.name ? ` («${c.printedName}»)` : ''} [${x.owned}] | ${c.manaCost || '—'} | ${c.typeLine || ''} | ${text}`;
  });
  const total = pool.reduce((a, x) => a + (x.owned || 1), 0);
  const j = await callAi({ mode: 'ask', question: String(question).slice(0, ASK.maxQuestion), pool: lines, decks, history, candidates, total });
  const a = sanitizeAnswer({ respuesta: j.answer && j.answer.text, cartas: j.answer && j.answer.cards }, lines);
  if (!a) throw new Error('La IA no ha dado una respuesta válida. Prueba otra vez.');
  const byName = new Map(ranked.map((x) => [x.card.name, x]));
  const sources = ((j.answer && j.answer.sources) || []).filter((x) => x && /^https:\/\//.test(x.url)).slice(0, 6);
  return { text: a.text, cards: a.cards.map((n) => byName.get(n)).filter(Boolean), sources, web: !!(j.answer && j.answer.web), provider: j.provider };
}
