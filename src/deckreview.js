// Revisión de mazos con IA: manda el mazo y las cartas de TU colección que
// podrían entrar a la función «deck-review» de Supabase, que consulta una IA con
// capa gratuita. Gratis para el jugador: no hace falta cuenta de ninguna IA.
// Los cambios que propone sólo pueden usar cartas de tu colección (se comprueba
// en el servidor y otra vez aquí).

import { SUPABASE_URL, SUPABASE_KEY, DECK_REVIEW_ENABLED } from './config.js';
import { accessToken } from './account.js';
import { baseScore, playable } from './deckbuilder.js';
import { synergyTracker } from './synergy.js';
import { sanitizeReview, LIMITS } from '../supabase/functions/deck-review/logic.js';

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
  const timer = setTimeout(() => ctrl.abort(), 90000);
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
