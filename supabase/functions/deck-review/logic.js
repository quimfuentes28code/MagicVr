// Lógica pura de la revisión de mazos con IA (sin red): la usan la Edge Function
// (index.ts), la app (src/deckreview.js) y los tests (test/deckreview.test.js).
//
// La IA recibe el mazo Y las cartas de tu colección que podrían entrar, y sólo
// puede proponer cambios con cartas de esa lista: lo que proponga fuera de ella
// se descarta (aquí y otra vez en la app).

export const LIMITS = {
  perIpPerDay: 15, // revisiones o mazos con IA al día por IP
  perUserPerDay: 15, // y por usuario con cuenta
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
  if (byIp >= LIMITS.perIpPerDay || byUser >= LIMITS.perUserPerDay) return { ok: false, reason: `Puedes usar la IA ${LIMITS.perIpPerDay} veces al día. Prueba mañana.` };
  return { ok: true };
}

/**
 * Proveedores de IA gratuitos, en orden: si uno falla o agota su cupo, se prueba
 * el siguiente. Todos hablan el formato de chat de OpenAI. env(k) lee los secretos.
 */
export function providersFrom(env) {
  const list = [];
  if (env('GROQ_API_KEY')) list.push({ name: 'Groq', url: 'https://api.groq.com/openai/v1/chat/completions', key: env('GROQ_API_KEY'), model: env('GROQ_MODEL') || 'openai/gpt-oss-120b' });
  if (env('GEMINI_API_KEY')) {
    // varios modelos: si uno está saturado (503) se prueba el siguiente
    const models = env('GEMINI_MODEL') ? [env('GEMINI_MODEL')] : ['gemini-flash-latest', 'gemini-3.5-flash', 'gemini-flash-lite-latest', 'gemini-3.5-flash-lite'];
    for (const model of models) list.push({ name: 'Gemini', url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', key: env('GEMINI_API_KEY'), model, extra: { reasoning_effort: 'low' } });
  }
  if (env('OPENROUTER_API_KEY')) list.push({ name: 'OpenRouter', url: 'https://openrouter.ai/api/v1/chat/completions', key: env('OPENROUTER_API_KEY'), model: env('OPENROUTER_MODEL') || 'openrouter/free' });
  return list;
}

// ------------------------------------------------------------------ crear el mazo con IA
// La app manda lo que pide el jugador, las cartas de su colección que encajan (con
// cuántas copias puede usar de cada una) y los combos que hay entre ellas. La IA
// elige las cartas que no son tierra; las tierras las pone la app.

export const BUILD = { maxPool: 420, maxCombos: 40, maxPrompt: 300, maxCards: 99 };

/** Valida y recorta la petición de crear un mazo. */
export function cleanBuildRequest(body) {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Petición vacía.' };
  const format = body.format === 'commander' ? 'commander' : '1v1';
  const maxCopies = format === 'commander' ? 1 : 4;
  const pool = (Array.isArray(body.pool) ? body.pool : []).slice(0, BUILD.maxPool)
    .filter((c) => c && typeof c.name === 'string' && c.name.trim())
    .map((c) => ({ name: clip(c.name, 80), es: c.es ? clip(c.es, 80) : undefined, n: Math.max(1, Math.min(maxCopies, Number(c.n) || 1)), cost: clip(c.cost, 30), type: clip(c.type, 70), text: clip(c.text, LIMITS.maxLine) }));
  const spells = Math.max(5, Math.min(BUILD.maxCards, Math.round(Number(body.spells) || 0)));
  if (pool.length < 5) return { ok: false, error: 'Tienes muy pocas cartas de esos colores para montar un mazo.' };
  const colors = (Array.isArray(body.colors) ? body.colors : []).filter((c) => 'WUBRG'.includes(c)).slice(0, 5);
  const combos = (Array.isArray(body.combos) ? body.combos : []).filter((x) => typeof x === 'string').slice(0, BUILD.maxCombos).map((x) => clip(x, 200));
  return { ok: true, req: { format, colors, commander: body.commander ? clip(body.commander, 80) : null, prompt: clip(body.prompt, BUILD.maxPrompt), style: clip(body.style, 20), spells, lands: Math.max(0, Math.min(60, Number(body.lands) || 0)), pool, combos } };
}

/** Mensajes para que la IA monte el mazo. */
export function buildBuildMessages(req) {
  const system = [
    'Eres un constructor de mazos experto de Magic: The Gathering, de nivel competitivo. Montas el mejor mazo posible con las cartas que el jugador TIENE, y lo explicas en español de España, claro y breve.',
    'Cómo construyes:',
    '- Primero decide un plan de victoria claro y elige las cartas que lo ejecutan; prioriza los combos y las sinergias reales entre cartas de la lista.',
    '- Equilibra el mazo: curva de maná sensata, suficiente eliminación/interacción, robo o ventaja de cartas, y en Commander aceleración de maná.',
    '- Respeta lo que pide el jugador (colores, estilo, temas, «más X», «sin Y»).',
    'Reglas estrictas:',
    '- Solo puedes usar cartas de la lista «CARTAS DISPONIBLES». Nunca otras.',
    '- Escribe cada nombre EXACTAMENTE como aparece en la lista (el nombre en inglés, antes del primer «|»).',
    '- El número entre corchetes [máx N] es el máximo de copias de esa carta que puedes poner.',
    `- Elige EXACTAMENTE ${req.spells} cartas en total (sumando copias). No pongas tierras: las pone la app.`,
    '- Responde SOLO con un objeto JSON, sin texto antes ni después, con esta forma:',
    '{"nombre":"nombre corto y épico para el mazo","plan":"en 1-2 frases, cómo gana","cartas":[{"nombre":"Nombre","n":1,"motivo":"por qué entra, muy breve"}],"combos":[{"cartas":["A","B"],"explicacion":"qué hacen juntas"}],"consejos":["cómo jugarlo"]}',
  ].join('\n');
  const fmt = req.format === 'commander' ? 'Commander (100 cartas, 1 copia de cada, 40 vidas, multijugador)' : 'Duelo 1 contra 1 (60 cartas, hasta 4 copias, 20 vidas)';
  const user = [
    `PETICIÓN DEL JUGADOR: ${req.prompt || '(ninguna en concreto: el mejor mazo posible)'}`,
    `FORMATO: ${fmt}`,
    `COLORES: ${req.colors.map((c) => COLOR_ES[c]).join(', ') || 'incoloro'}`,
    req.commander ? `COMANDANTE (ya incluido, no lo cuentes): ${req.commander}` : null,
    req.style ? `ESTILO: ${req.style}` : null,
    `CARTAS QUE NO SON TIERRA A ELEGIR: ${req.spells} · TIERRAS (las pone la app): ${req.lands}`,
    '',
    req.combos.length ? 'COMBOS CONOCIDOS ENTRE CARTAS DISPONIBLES:' : null,
    ...req.combos.map((c) => '- ' + c),
    req.combos.length ? '' : null,
    'CARTAS DISPONIBLES (nombre [máx copias] | coste | tipo | texto):',
    ...req.pool.map((c) => `${c.name} [máx ${c.n}]${c.es && c.es !== c.name ? ` («${c.es}»)` : ''} | ${c.cost || '—'} | ${c.type} | ${c.text}`),
  ].filter((x) => x != null).join('\n');
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

/** Deja sólo cartas de la lista, con las copias permitidas y sin pasarse del total. */
export function sanitizeBuild(r, pool, spells) {
  if (!r || typeof r !== 'object') return null;
  const byName = new Map(pool.map((c) => [normName(c.name), c]));
  const find = (name) => {
    const k = normName(name);
    if (byName.has(k)) return byName.get(k);
    for (const [kk, v] of byName) if (k.startsWith(kk + ' ') || kk.startsWith(k + ' ')) return v;
    return null;
  };
  const used = new Map();
  const cards = [];
  let total = 0;
  for (const x of Array.isArray(r.cartas) ? r.cartas : []) {
    if (!x || total >= spells) continue;
    const c = find(x.nombre);
    if (!c) continue;
    const room = c.n - (used.get(c.name) || 0);
    const n = Math.max(0, Math.min(room, Math.round(Number(x.n) || 1), spells - total));
    if (!n) continue;
    used.set(c.name, (used.get(c.name) || 0) + n);
    const prev = cards.find((y) => y.name === c.name);
    if (prev) prev.n += n; else cards.push({ name: c.name, n, why: clip(x.motivo, 200) });
    total += n;
  }
  if (!cards.length) return null;
  const strs = (a, n = 6, len = 220) => (Array.isArray(a) ? a : []).filter((s) => typeof s === 'string' && s.trim()).slice(0, n).map((s) => clip(s, len));
  const combos = (Array.isArray(r.combos) ? r.combos : []).slice(0, 6)
    .map((s) => ({ cards: (Array.isArray(s && s.cartas) ? s.cartas : []).map((n) => find(n)?.name).filter(Boolean).slice(0, 4), why: clip(s && s.explicacion, 240) }))
    .filter((s) => s.cards.length >= 2 && s.why);
  return { name: clip(r.nombre, 60), plan: clip(r.plan, 400), cards, combos, tips: strs(r.consejos, 5) };
}

// ------------------------------------------------------------------ preguntas libres
export const ASK = { maxQuestion: 400, maxPool: 380, maxDecks: 12, maxAnswer: 4500 };

/** Valida una pregunta libre sobre la colección. */
export function cleanAskRequest(body) {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Petición vacía.' };
  const question = clip(body.question, ASK.maxQuestion);
  if (question.length < 3) return { ok: false, error: 'Escribe la pregunta.' };
  const pool = (Array.isArray(body.pool) ? body.pool : []).filter((x) => typeof x === 'string' && x.trim()).slice(0, ASK.maxPool).map((x) => clip(x, LIMITS.maxLine + 120));
  const decks = (Array.isArray(body.decks) ? body.decks : []).filter((x) => typeof x === 'string').slice(0, ASK.maxDecks).map((x) => clip(x, 200));
  const history = (Array.isArray(body.history) ? body.history : []).filter((x) => typeof x === 'string').slice(-6).map((x) => clip(x, 300));
  const candidates = (Array.isArray(body.candidates) ? body.candidates : []).filter((x) => typeof x === 'string').slice(0, 20).map((x) => clip(x, 600));
  return { ok: true, req: { question, pool, decks, history, candidates, total: Math.max(0, Number(body.total) || 0) } };
}

export function buildAskMessages(req, { web = false } = {}) {
  const system = [
    'Eres un experto en Magic: The Gathering de nivel competitivo (sobre todo Commander) y asesoras a un jugador sobre SU colección. Respondes en español de España, claro, concreto y bien razonado.',
    web ? '- ANTES de responder, BUSCA EN INTERNET información actual y fiable (EDHREC, guías de Commander, artículos de estrategia, listas de mazos) sobre las cartas y comandantes de los que hables. Básate en lo que encuentres, no en suposiciones.' : null,
    '- Si te piden un comandante (o un mazo, o una carta): ELIGE UNO concreto de los que tiene y JUSTIFÍCALO: cómo gana ese comandante, por qué es fuerte o divertido, qué dice la comunidad (popularidad, nivel de poder), qué cartas de SU colección lo hacen funcionar y qué combos o sinergias tiene con ellas, y sus puntos débiles. Compáralo brevemente con las otras opciones que tiene y di por qué no las eliges.',
    '- Usa las cartas de la lista «SU COLECCIÓN» (son las que tiene). Si recomiendas cartas que no tiene, sepáralas claramente como «para mejorarlo».',
    '- Los datos «CANDIDATOS» son reales: cuántas cartas suyas caben en cada comandante, los combos conocidos (Commander Spellbook) que ya tiene con él y su popularidad en EDHREC (puesto entre todas las cartas: cuanto más bajo, más jugado). Úsalos y cítalos en la justificación, junto con tu conocimiento de cómo juega cada comandante.',
    '- No inventes textos de cartas ni datos. Si no estás seguro de algo, dilo.',
    '- Texto normal, sin Markdown (nada de ** ni #). Párrafos cortos y listas con «• ». Como mucho unos 12 puntos.',
    web
      ? '- Termina con una última línea que empiece exactamente por «CARTAS:» seguida de los nombres exactos (de la lista) de las cartas suyas que más menciones, separadas por «;» (máximo 8).'
      : '- Responde SOLO con un objeto JSON: {"respuesta":"texto","cartas":["nombres exactos de la lista que menciones, como mucho 8"]}',
  ].filter(Boolean).join('\n');
  const user = [
    req.history.length ? 'CONVERSACIÓN RECIENTE:' : null, ...req.history.map((x) => '- ' + x),
    `PREGUNTA: ${req.question}`,
    '',
    req.candidates && req.candidates.length ? 'CANDIDATOS A COMANDANTE QUE TIENE (datos reales: su colección, Commander Spellbook y EDHREC):' : null, ...(req.candidates || []).map((x) => '- ' + x),
    req.decks.length ? 'SUS MAZOS GUARDADOS:' : null, ...req.decks.map((x) => '- ' + x),
    `SU COLECCIÓN (${req.total || req.pool.length} cartas; aquí las más relevantes: nombre [copias] | coste | tipo | texto):`,
    ...req.pool,
  ].filter((x) => x != null).join('\n');
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

/** Respuesta en texto libre (con búsqueda web): separa la línea «CARTAS:». */
export function parseWebAnswer(text, pool) {
  const raw = String(text || '');
  const m = raw.match(/\n?\s*CARTAS:\s*(.*)\s*$/i);
  const body = m ? raw.slice(0, m.index) : raw;
  const cards = m ? m[1].split(/\s*;\s*/).filter(Boolean) : [];
  return sanitizeAnswer({ respuesta: body, cartas: cards }, pool);
}

/** Respuesta limpia: texto recortado y sólo nombres de cartas de la lista. */
export function sanitizeAnswer(r, pool) {
  if (!r || typeof r !== 'object') return null;
  // sin formato Markdown (la app muestra texto normal): **negrita**, *cursiva*, # títulos
  const text = String(r.respuesta || r.answer || '').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s.,;:)!?]|$)/g, '$1$2').replace(/^#{1,6}\s*/gm, '').replace(/^\s*[-*]\s+/gm, '• ').trim();
  if (!text) return null;
  const names = new Map(pool.map((l) => { const n = String(l).split(/\s*(?:\(«|\[|\|)/)[0].trim(); return [normName(n), n]; }));
  const cards = (Array.isArray(r.cartas) ? r.cartas : []).map((n) => names.get(normName(n))).filter(Boolean).slice(0, 8);
  return { text: text.length > ASK.maxAnswer ? text.slice(0, ASK.maxAnswer - 1) + '…' : text, cards: [...new Set(cards)] };
}
