import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanRequest, buildMessages, parseReply, sanitizeReview, rateDecision, providersFrom, LIMITS } from '../supabase/functions/deck-review/logic.js';

const card = (name, extra = {}) => ({ name, n: 1, cost: '{1}{B}', type: 'Creature — Vampire', text: 'Algo.', ...extra });
const deck = ['Blood Artist', 'Viscera Seer', 'Murder', 'Duress', 'Gravecrawler', 'Night\'s Whisper'].map((n) => card(n));
const pool = ['Zulaport Cutthroat', 'Carrion Feeder', 'Demonic Pact'].map((n) => card(n));

test('valida y recorta la petición', () => {
  assert.equal(cleanRequest(null).ok, false);
  assert.equal(cleanRequest({ deck: [card('A')] }).ok, false);
  const r = cleanRequest({ format: 'commander', colors: ['B', 'X'], deck, pool: [...pool, { nope: 1 }], lands: 999 });
  assert.ok(r.ok);
  assert.equal(r.req.format, 'commander');
  assert.deepEqual(r.req.colors, ['B']);
  assert.equal(r.req.pool.length, 3);
  assert.equal(r.req.lands, 60);
  const long = cleanRequest({ deck: [...deck, card('X', { text: 'a'.repeat(5000) })] });
  assert.ok(long.req.deck.at(-1).text.length <= LIMITS.maxLine);
});

test('la IA recibe el mazo y SOLO las cartas de la colección para cambiar', () => {
  const { req } = cleanRequest({ format: '1v1', colors: ['B'], deck, pool });
  const [sys, user] = buildMessages(req);
  assert.match(sys.content, /Solo puedes proponer meter cartas que aparezcan en la lista/);
  assert.match(sys.content, /nunca recomiendes cartas genéricas/);
  assert.match(user.content, /Zulaport Cutthroat/);
  assert.match(user.content, /MAZO/);
});

test('lee el JSON aunque venga envuelto', () => {
  assert.deepEqual(parseReply('```json\n{"plan":"x"}\n```'), { plan: 'x' });
  assert.deepEqual(parseReply('Claro: {"a":1} espero que ayude'), { a: 1 });
  assert.equal(parseReply('nada'), null);
});

test('descarta los cambios con cartas que no tienes', () => {
  const r = sanitizeReview({
    plan: 'Drenar con muertes.', nota: 8,
    cambios: [
      { sacar: 'Duress', meter: 'Zulaport Cutthroat', motivo: 'Otra copia del efecto de Blood Artist.' },
      { sacar: 'Murder', meter: 'Sol Ring', motivo: 'Genérica: no la tiene.' },
      { sacar: 'Carta inventada', meter: 'Carrion Feeder', motivo: 'No está en el mazo.' },
      { sacar: 'murder', meter: 'demonic pact', motivo: 'Sin mayúsculas también vale.' },
    ],
    sinergias: [{ cartas: ['Blood Artist', 'Viscera Seer'], explicacion: 'Sacrificas y drenas.' }],
  }, deck.map((d) => d.name), pool.map((p) => p.name));
  assert.deepEqual(r.swaps.map((s) => [s.out, s.in]), [['Duress', 'Zulaport Cutthroat'], ['Murder', 'Demonic Pact']]);
  assert.equal(r.score, 8);
  assert.equal(r.synergies.length, 1);
});

test('límites diarios y proveedores gratuitos en orden', () => {
  assert.equal(rateDecision({ byIp: 0 }).ok, true);
  assert.equal(rateDecision({ byIp: LIMITS.perIpPerDay }).ok, false);
  assert.equal(rateDecision({ total: LIMITS.globalPerDay }).ok, false);
  const env = { GROQ_API_KEY: 'g', OPENROUTER_API_KEY: 'o' };
  const p = providersFrom((k) => env[k] || '');
  assert.deepEqual(p.map((x) => x.name), ['Groq', 'OpenRouter']);
  assert.equal(p[1].model, 'openrouter/free');
});

import { cleanBuildRequest, buildBuildMessages, sanitizeBuild } from '../supabase/functions/deck-review/logic.js';
const bpool = Array.from({ length: 30 }, (_, i) => ({ name: `Card ${i}`, n: 4, cost: '{1}{R}', type: 'Creature', text: 'Haste' }));

test('crear mazo: valida la petición y limita copias en Commander', () => {
  assert.equal(cleanBuildRequest({ pool: [] }).ok, false);
  const c = cleanBuildRequest({ mode: 'build', format: 'commander', pool: bpool, spells: 62, colors: ['R', 'X'], prompt: 'agresivo' });
  assert.ok(c.ok);
  assert.ok(c.req.pool.every((p) => p.n === 1));
  assert.deepEqual(c.req.colors, ['R']);
  const msgs = buildBuildMessages(c.req);
  assert.match(msgs[0].content, /EXACTAMENTE 62/);
  assert.match(msgs[1].content, /Card 3 \[máx 1\]/);
});

test('crear mazo: sólo cartas de la lista, sin pasarse de copias ni del total', () => {
  const pool = bpool.slice(0, 5).map((p) => ({ ...p, n: 2 }));
  const b = sanitizeBuild({ nombre: 'Furia', plan: 'Atacar', cartas: [
    { nombre: 'Card 0', n: 4, motivo: 'a' }, { nombre: 'Black Lotus', n: 1 }, { nombre: 'card 1', n: 2 }, { nombre: 'Card 2', n: 2 }, { nombre: 'Card 3', n: 2 },
  ], combos: [{ cartas: ['Card 0', 'Card 1'], explicacion: 'juntas' }, { cartas: ['Black Lotus', 'Card 0'], explicacion: 'x' }] }, pool, 5);
  assert.deepEqual(b.cards.map((c) => [c.name, c.n]), [['Card 0', 2], ['Card 1', 2], ['Card 2', 1]]);
  assert.equal(b.combos.length, 1);
  assert.equal(sanitizeBuild({ cartas: [{ nombre: 'Nada' }] }, pool, 5), null);
});

test('pregunta libre: se valida y la respuesta sólo cita cartas de la colección', async () => {
  const { cleanAskRequest, buildAskMessages, sanitizeAnswer } = await import('../supabase/functions/deck-review/logic.js');
  assert.equal(cleanAskRequest({ question: '' }).ok, false);
  const c = cleanAskRequest({ question: '¿Qué commander me recomiendas?', pool: ['Sol Ring [1] | {1} | Artifact | Add {C}{C}.'], decks: ['Elfos (Commander, 100 cartas)'] });
  assert.ok(c.ok);
  const msgs = buildAskMessages(c.req);
  assert.match(msgs[1].content, /SU COLECCIÓN/);
  const a = sanitizeAnswer({ respuesta: 'Usa Sol Ring.', cartas: ['sol ring', 'Black Lotus'] }, c.req.pool);
  assert.deepEqual(a.cards, ['Sol Ring']);
  assert.equal(sanitizeAnswer({ respuesta: '' }, []), null);
});

test('respuesta con búsqueda web: separa la línea CARTAS y limpia el formato', async () => {
  const { parseWebAnswer, buildAskMessages, cleanAskRequest } = await import('../supabase/functions/deck-review/logic.js');
  const pool = ['Atraxa, Praetors\' Voice («Atraxa, voz de los pretores») [1] | {G}{W}{U}{B} | Legendary Creature | Flying.', 'Sol Ring [1] | {1} | Artifact | Add {C}{C}.'];
  const a = parseWebAnswer('Te recomiendo **Atraxa**.\n• Según EDHREC es muy popular.\nCARTAS: Atraxa, Praetors\' Voice; Sol Ring; Black Lotus', pool);
  assert.equal(a.text, 'Te recomiendo Atraxa.\n• Según EDHREC es muy popular.');
  assert.deepEqual(a.cards, ['Atraxa, Praetors\' Voice', 'Sol Ring']);
  const c = cleanAskRequest({ question: '¿Qué commander?', pool, candidates: ['Atraxa — 80 cartas caben'] });
  const [sys, usr] = buildAskMessages(c.req, { web: true });
  assert.match(sys.content, /BUSCA EN INTERNET/);
  assert.match(usr.content, /CANDIDATOS A COMANDANTE/);
});
