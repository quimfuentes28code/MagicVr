// Lógica pura de la revisión de mazos con IA (sin red): la usan la Edge Function
// (index.ts), la app (src/deckreview.js) y los tests (test/deckreview.test.js).
//
// La IA recibe el mazo Y las cartas de tu colección que podrían entrar, y sólo
// puede proponer cambios con cartas de esa lista: lo que proponga fuera de ella
// se descarta (aquí y otra vez en la app).

export const LIMITS = {
  perIpPerDay: 8, // revisiones al día por IP
  perUserPerDay: 8, // y por usuario con cuenta
  globalPerDay: 900, // red de seguridad para no agotar la capa gratuita de las IA
  maxDeckLines: 110,
  maxPoolLines: 350,
  maxLine: 260,
  maxSwaps: 6,
};

export const normName = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

/** Valida y recorta lo que manda la app. Devuelve { ok, req } o { ok: false, error }. */
export function cleanRequest(body) {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Petición vacía.' };
  const card = (c) => (c && typeof c.name === 'string' && c.name.trim()
    ? { name: clip(c.name, 80), es: c.es ? clip(c.es, 80) : undefined, n: Math.max(1, Math.min(99, Number(c.n) || 1)), cost: clip(c.cost, 30), type: clip(c.type, 70), text: clip(c.text, LIMITS.maxLine) }
    : null);
  const deck = (Array.isArray(body.deck) ? body.deck : []).slice(0, LIMITS.maxDeckLines).map(card).filter(Boolean);
  const pool = (Array.isArray(body.pool) ? body.pool : []).slice(0, LIMITS.maxPoolLines).map(card).filter(Boolean);
  if (deck.length < 5) return { ok: false, error: 'El mazo tiene muy pocas cartas para revisarlo.' };
  const format = body.format === 'commander' ? 'commander' : '1v1';
  const colors = (Array.isArray(body.colors) ? body.colors : []).filter((c) => 'WUBRG'.includes(c)).slice(0, 5);
  return { ok: true, req: { format, colors, commander: body.commander ? clip(body.commander, 80) : null, deck, pool, lands: Math.max(0, Math.min(60, Number(body.lands) || 0)) } };
}

const COLOR_ES = { W: 'blanco', U: 'azul', B: 'negro', R: 'rojo', G: 'verde' };
const line = (c) => `${c.n > 1 ? c.n + 'x ' : ''}${c.name}${c.es && c.es !== c.name ? ` («${c.es}»)` : ''} | ${c.cost || '—'} | ${c.type} | ${c.text}`;

/** Mensajes para la IA (formato de chat compatible con OpenAI). */
export function buildMessages(req) {
  const system = [
    'Eres un jugador experto de Magic: The Gathering que revisa mazos de jugadores casuales y les da consejos claros, en español de España, como un amigo que sabe mucho.',
    'Reglas estrictas:',
    '- Solo puedes proponer meter cartas que aparezcan en la lista «CARTAS DE SU COLECCIÓN QUE NO ESTÁN EN EL MAZO». El jugador no tiene otras: nunca recomiendes cartas genéricas ni cartas que tenga que comprar.',
    '- Solo puedes proponer sacar cartas que estén en «MAZO».',
    '- Escribe los nombres de las cartas EXACTAMENTE como aparecen en las listas (el nombre en inglés, antes del primer «|»).',
    '- Fíjate sobre todo en la cohesión: qué cartas se potencian entre sí, qué plan tiene el mazo, si hay cartas que no aportan a ese plan, la curva de maná, la eliminación, el robo y las tierras.',
    '- Responde SOLO con un objeto JSON, sin texto antes ni después, con esta forma:',
    '{"plan":"en 1-2 frases, cómo gana este mazo","fuerzas":["..."],"debilidades":["..."],"sinergias":[{"cartas":["A","B"],"explicacion":"..."}],"cambios":[{"sacar":"Nombre","meter":"Nombre","motivo":"..."}],"consejos":["cómo jugarlo"],"nota":"del 1 al 10, cohesión del mazo"}',
    `- Como mucho ${LIMITS.maxSwaps} cambios; si el mazo ya está bien, propón pocos o ninguno. Frases cortas.`,
  ].join('\n');
  const fmt = req.format === 'commander' ? 'Commander (100 cartas, 1 copia de cada, 40 vidas, multijugador)' : 'Duelo 1 contra 1 (60 cartas, hasta 4 copias, 20 vidas)';
  const user = [
    `FORMATO: ${fmt}`,
    `COLORES: ${req.colors.map((c) => COLOR_ES[c]).join(', ') || 'incoloro'}`,
    req.commander ? `COMANDANTE: ${req.commander}` : null,
    `TIERRAS: ${req.lands}`,
    '',
    'MAZO (nombre | coste | tipo | texto):',
    ...req.deck.map(line),
    '',
    'CARTAS DE SU COLECCIÓN QUE NO ESTÁN EN EL MAZO (las únicas que puede meter):',
    ...(req.pool.length ? req.pool.map(line) : ['(ninguna: no propongas cambios, solo consejos)']),
  ].filter((x) => x != null).join('\n');
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

/** Saca el JSON de la respuesta de la IA (aunque venga con texto o ```json alrededor). */
export function parseReply(text) {
  if (!text) return null;
  let t = String(text).trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  t = t.slice(a, b + 1);
  try { return JSON.parse(t); } catch { return null; }
}

/**
 * Deja sólo lo válido: cambios con una carta del mazo que sale y una de la
 * colección que entra (por nombre, sin tildes ni mayúsculas), textos recortados.
 */
export function sanitizeReview(r, deckNames, poolNames) {
  if (!r || typeof r !== 'object') return null;
  const deckMap = new Map(deckNames.map((n) => [normName(n), n]));
  const poolMap = new Map(poolNames.map((n) => [normName(n), n]));
  const find = (map, name) => {
    const k = normName(name);
    if (map.has(k)) return map.get(k);
    // «Nombre («Nombre español»)» o con el coste pegado: probamos el principio
    for (const [kk, v] of map) if (k.startsWith(kk + ' ') || kk.startsWith(k + ' ')) return v;
    return null;
  };
  const strs = (a, n = 6, len = 220) => (Array.isArray(a) ? a : []).filter((x) => typeof x === 'string' && x.trim()).slice(0, n).map((x) => clip(x, len));
  const swaps = [];
  const used = new Set();
  for (const s of Array.isArray(r.cambios) ? r.cambios : []) {
    if (!s) continue;
    const out = find(deckMap, s.sacar);
    const inn = find(poolMap, s.meter);
    if (!out || !inn || used.has(inn)) continue;
    used.add(inn);
    swaps.push({ out, in: inn, why: clip(s.motivo, 240) });
    if (swaps.length >= LIMITS.maxSwaps) break;
  }
  const syn = (Array.isArray(r.sinergias) ? r.sinergias : []).slice(0, 5)
    .map((s) => ({ cards: strs(s && s.cartas, 4, 80), why: clip(s && s.explicacion, 240) }))
    .filter((s) => s.cards.length && s.why);
  const score = Math.max(0, Math.min(10, Math.round(Number(r.nota) || 0)));
  return {
    plan: clip(r.plan, 400),
    strengths: strs(r.fuerzas),
    weaknesses: strs(r.debilidades),
    synergies: syn,
    swaps,
    tips: strs(r.consejos, 5),
    score: score || null,
  };
}

/** ¿Se puede hacer otra revisión? */
export function rateDecision({ byIp = 0, byUser = 0, total = 0 }) {
  if (total >= LIMITS.globalPerDay) return { ok: false, reason: 'Hoy ya se han hecho muchas revisiones con IA. Prueba mañana.' };
  if (byIp >= LIMITS.perIpPerDay || byUser >= LIMITS.perUserPerDay) return { ok: false, reason: `Puedes pedir ${LIMITS.perIpPerDay} revisiones al día. Prueba mañana.` };
  return { ok: true };
}

/**
 * Proveedores de IA gratuitos, en orden: si uno falla o agota su cupo, se prueba
 * el siguiente. Todos hablan el formato de chat de OpenAI. env(k) lee los secretos.
 */
export function providersFrom(env) {
  const list = [];
  if (env('GROQ_API_KEY')) list.push({ name: 'Groq', url: 'https://api.groq.com/openai/v1/chat/completions', key: env('GROQ_API_KEY'), model: env('GROQ_MODEL') || 'openai/gpt-oss-120b' });
  if (env('GEMINI_API_KEY')) list.push({ name: 'Gemini', url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', key: env('GEMINI_API_KEY'), model: env('GEMINI_MODEL') || 'gemini-flash-latest' });
  if (env('OPENROUTER_API_KEY')) list.push({ name: 'OpenRouter', url: 'https://openrouter.ai/api/v1/chat/completions', key: env('OPENROUTER_API_KEY'), model: env('OPENROUTER_MODEL') || 'openrouter/free' });
  return list;
}
