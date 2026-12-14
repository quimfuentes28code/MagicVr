import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize } from '../src/engine/cards.js';
import { parseRequest, parseColors, chatTurn, newChat, mergeOpts, chatDeckName } from '../src/deckchat.js';
import { buildDeck, classify } from '../src/deckbuilder.js';

let uid = 0;
const mk = (name, manaCost, typeLine, oracle = '', power, toughness, keywords = [], extra = {}) => {
  const c = normalize({ id: 'c' + uid++, name, manaCost, typeLine, oracle, power, toughness, keywords });
  c.colorIdentity = extra.ci || c.colors;
  c.commanderLegal = true;
  return Object.assign(c, extra);
};
const pool = [];
const add = (n, ...a) => { pool.push({ card: mk(...a), owned: n }); return pool[pool.length - 1].card; };
for (let i = 0; i < 8; i++) {
  add(4, `Soldado ${i}`, '{1}{W}', 'Creature — Human Soldier', '', 2, 2);
  add(4, `Mago ${i}`, '{1}{U}', 'Creature — Human Wizard', i % 2 ? 'Flying' : '', 1, 2, i % 2 ? ['flying'] : []);
  add(4, `Bruto ${i}`, '{2}{R}', 'Creature — Ogre', '', 3, 2);
  add(4, `Zombi ${i}`, '{1}{B}', 'Creature — Zombie', '', 2, 1);
}
const counter = add(4, 'Counterspell', '{U}{U}', 'Instant', 'Counter target spell.');
const neg = add(4, 'Negate', '{1}{U}', 'Instant', 'Counter target noncreature spell.');
const path = add(4, 'Swords', '{W}', 'Instant', 'Exile target creature. Its controller gains life equal to its power.');
const ring = add(4, 'Pacify Ray', '{1}{W}', 'Instant', 'Destroy target creature.');
const big = add(4, 'Huge Wurm', '{6}{U}{U}', 'Creature — Wurm', '', 5, 5);
const draw = add(4, 'Opt Plus', '{U}', 'Instant', 'Draw a card.');
const tok = add(4, 'Raise Alarm', '{1}{W}', 'Instant', 'Create two 1/1 white Soldier creature tokens.');
const lord = add(2, 'Zombie Lord', '{1}{B}{B}', 'Creature — Zombie', 'Other Zombie creatures you control get +1/+1.', 2, 2);
const ezuri = add(1, 'Ezuri, Renegade Leader', '{1}{W}{U}', 'Legendary Creature — Human Wizard', 'Other Human creatures you control get +1/+1.', 2, 2);
for (const b of ['Plains', 'Island', 'Swamp', 'Mountain']) add(20, b, '', `Basic Land — ${b}`);

test('colores: palabras, gremios, mono y «sin»', () => {
  assert.deepEqual(parseColors(normalize0('un mazo azul y blanco')).colors, ['W', 'U']);
  assert.deepEqual(parseColors(normalize0('algo izzet')).colors, ['U', 'R']);
  assert.deepEqual(parseColors(normalize0('esper pero sin negro')).colors, ['W', 'U']);
  assert.deepEqual(parseColors(normalize0('mono rojo')).colors, ['R']);
  assert.deepEqual(parseColors(normalize0('cartas verdes y negras')).colors, ['B', 'G']);
});
function normalize0(t) { return ` ${t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()} `; }

test('petición completa: colores, potencia, formato, más/sin', () => {
  const r = parseRequest('Hazme un mazo azul y blanco con las mejores cartas, lo más guarro posible', pool);
  assert.equal(r.intent, 'build');
  assert.deepEqual(r.opts.colors, ['W', 'U']);
  assert.equal(r.opts.power, true);
  const r2 = parseRequest('Un commander agresivo con fichas, más eliminación y sin contrahechizos', pool);
  assert.equal(r2.opts.format, 'commander');
  assert.equal(r2.opts.style, 'aggro');
  assert.deepEqual(r2.opts.prefer, ['tokens']);
  assert.deepEqual(r2.opts.more, ['removal']);
  assert.deepEqual(r2.opts.avoid, ['counter']);
  assert.equal(parseRequest('mono negro de zombis', pool).opts.tribe, 'Zombie');
  assert.equal(parseRequest('estructura 10/10/10', pool).opts.template, 'tcz');
});

test('comandante por su nombre e intenciones', () => {
  const r = parseRequest('Commander con Ezuri de comandante', pool);
  assert.equal(r.opts.commander, ezuri.id);
  assert.equal(r.opts.format, 'commander');
  assert.equal(parseRequest('¿Qué comandantes tengo?', pool).intent, 'question');
  assert.equal(parseRequest('guárdalo', pool).intent, 'save');
  assert.equal(parseRequest('otra versión', pool).intent, 'again');
  assert.equal(parseRequest('ayuda', pool).intent, 'help');
  assert.equal(parseRequest('más robo', pool).intent, 'modify');
});

test('las preferencias cambian el mazo', () => {
  const base = buildDeck(pool, { format: '1v1', colors: ['W', 'U'], style: 'control' });
  const noCounter = buildDeck(pool, { format: '1v1', colors: ['W', 'U'], style: 'control', avoid: ['counter'] });
  const has = (d, c) => d.spells.some((s) => s.card === c);
  assert.ok(has(base, counter));
  assert.ok(!has(noCounter, counter) && !has(noCounter, neg));
  const power = buildDeck(pool, { format: '1v1', colors: ['W', 'U'], power: true });
  assert.ok(!has(power, big), 'el modo competitivo quita lo caro y flojo');
  assert.equal(power.total, 60);
  const zomb = buildDeck(pool, { format: '1v1', colors: ['B'], tribe: 'Zombie' });
  assert.equal(zomb.tribe, 'Zombie');
});

test('conversación: pedir, ajustar, otra versión, guardar y preguntar', () => {
  const mem = newChat('1v1');
  const a = chatTurn('Hazme un mazo azul y blanco, lo más guarro posible', mem, pool);
  assert.ok(a.deck);
  assert.deepEqual(a.deck.colors, ['W', 'U']);
  assert.ok(a.deck.power);
  assert.ok(a.deck.spells.every((s) => (s.card.colors || []).every((c) => c === 'W' || c === 'U')));
  assert.match(chatDeckName(a.deck), /Azorius competitivo/);
  const b = chatTurn('sin contrahechizos', mem, pool);
  assert.deepEqual(b.deck.colors, ['W', 'U'], 'mantiene los colores');
  assert.ok(b.deck.power, 'mantiene el modo competitivo');
  assert.ok(!b.deck.spells.some((s) => classify(s.card).roles.has('counter')));
  const c = chatTurn('otra versión', mem, pool);
  assert.equal(mem.seed, 1);
  assert.ok(c.deck);
  const s = chatTurn('guárdalo', mem, pool);
  assert.equal(s.save, true);
  const q = chatTurn('¿Qué comandantes tengo?', mem, pool);
  assert.ok(q.lines.join(' ').includes('Ezuri'));
  const n = chatTurn('¿Cuántas cartas rojas tengo?', mem, pool);
  assert.match(n.lines[0], /Tienes 32 cartas de color rojo/);
});

test('mergeOpts: añadir color, cambiarlo y quitar', () => {
  assert.deepEqual(mergeOpts({ colors: ['W'] }, { colors: ['U'] }, ' anade azul ').colors, ['W', 'U']);
  assert.deepEqual(mergeOpts({ colors: ['W'] }, { colors: ['R'] }, ' cambialo a rojo ').colors, ['R']);
  assert.deepEqual(mergeOpts({ more: ['removal', 'draw'] }, { avoid: ['draw'] }).more, ['removal']);
});

test('colección vacía', () => {
  const r = chatTurn('hazme un mazo rojo', newChat(), []);
  assert.match(r.lines[0], /colección está vacía/);
});

test('cantidades: tamaño, tierras, criaturas y hechizos (también con letras)', () => {
  const r = parseRequest('quiero un mazo blanco y azul de cuarenta cartas con 17 tierras, quince criaturas y 8 hechizos', pool);
  assert.equal(r.opts.size, 40);
  assert.equal(r.opts.lands, 17);
  assert.equal(r.opts.creatures, 15);
  assert.equal(r.opts.spells, 8);
  assert.equal(r.opts.format, '1v1');
  assert.ok(!r.opts.prefer, '«8 hechizos» no es el tema «hechizos»');
  const d = buildDeck(pool, { format: '1v1', colors: ['W', 'U'], size: 40, lands: 17, creatures: 15, spells: 8 });
  assert.equal(d.total, 40);
  assert.equal(d.stats.creatures, 15);
  assert.equal(d.landTarget, 17);
  assert.equal(parseRequest('muéstramelo carta a carta', pool).intent, 'steps');
});

test('excluir cartas y mantener las que ya están puestas', () => {
  const d = buildDeck(pool, { format: '1v1', colors: ['W', 'U'], exclude: [path.id], base: [{ card: draw, n: 2 }] });
  assert.ok(!d.spells.some((s) => s.card === path));
  assert.ok(d.spells.find((s) => s.card === draw).n >= 2);
  assert.equal(d.total, 60);
});

test('conversación: al cambiar las tierras se recalcula el resto', () => {
  const mem = newChat('1v1');
  chatTurn('mazo blanco y azul de 60 cartas con 24 tierras, 20 criaturas y 16 hechizos', mem, pool);
  const b = chatTurn('con 22 tierras', mem, pool);
  assert.equal(b.deck.landTarget, 22);
  assert.equal(b.deck.total, 60);
  assert.equal(b.deck.stats.creatures, 20);
});

test('«qué commander me recomiendas y por qué»: recomienda uno y explica los motivos', () => {
  const mem = newChat();
  const r = chatTurn('QUE COMMANDER DE LOS QUE TENGO ME RECOMIENDAS Y PORQUE', mem, pool);
  assert.ok(r.keepLocal && r.candidates.length, 'respuesta propia + datos para la IA');
  assert.match(r.lines[0], /te recomiendo/);
  assert.match(r.lines.join(' '), /cartas tuyas caben en sus colores/);
  assert.ok(r.chips && r.chips[0].startsWith('Commander con'));
});

test('lo que no entiende se marca para preguntárselo a la IA', () => {
  const r = chatTurn('¿Qué opinas de la meta actual frente a mis cartas?', newChat(), pool);
  assert.equal(r.askAi, true);
});
