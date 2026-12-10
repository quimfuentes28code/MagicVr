import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answerGeneral, parsePriceRange, rulesAnswer } from '../src/assistant.js';
import { normalize } from '../src/deckchat.js';

const C = (name, extra = {}) => ({ id: name, name, typeLine: 'Instant', colors: ['R'], cmc: 1, oracle: name + ' text', manaCost: '{R}', ...extra });
const bolt = C('Lightning Bolt', { printedName: 'Relámpago' });
const ring = C('Sol Ring', { typeLine: 'Artifact', colors: [], cmc: 1 });
const angel = C('Serra Angel', { typeLine: 'Creature — Angel', colors: ['W'], cmc: 5, isCreature: true, power: 4, toughness: 4 });
const cs = C('Counterspell', { colors: ['U'], cmc: 2, printedName: 'Contrahechizo' });
const entries = [[bolt, 4, 2], [ring, 1, 1.1], [angel, 1, 0.3], [cs, 2, 6]].map(([card, n, p]) => ({ card, entry: { n, p } }));
const ctx = { entries, decks: [{ name: 'Rojo', cards: { a: { id: 'Lightning Bolt', n: 4 } } }], prices: async (l) => l.map((e) => e.p), findCard: (n) => (normalize(n).includes('llanowar') ? C('Llanowar Elves') : null) };
const ask = async (t) => { const r = await answerGeneral(t, ctx); return r && r.lines.join(' | '); };

test('rango de precios', () => {
  assert.deepEqual(parsePriceRange(' entre 1 y 5 € '), { min: 1, max: 5 });
  assert.deepEqual(parsePriceRange(' mas de 10 euros '), { min: 10, max: Infinity });
  assert.deepEqual(parsePriceRange(' menos de 0p5 '), { min: 0, max: 0.5 });
});

test('precios de la colección', async () => {
  assert.match(await ask('Todas mis cartas que rondan entre 1 y 5€ cuanto suman?'), /5 cartas \(2 distintas\) que suman 9,10 €/);
  assert.match(await ask('¿Cuál es mi carta más cara?'), /Contrahechizo: 6,00 €/);
  assert.match(await ask('¿Cuánto vale mi colección?'), /8 cartas .* suman 21,40 €/);
  assert.match(await ask('cuánto vale Sol Ring'), /Sol Ring: 1,10 €/);
  assert.match(await ask('¿cuánto valen mis cartas rojas?'), /4 cartas .* 8,00 €/);
  assert.match(await ask('cartas de más de 1,5 euros'), /6 cartas/);
});

test('cartas, mazos y reglas', async () => {
  assert.match(await ask('¿Tengo Relámpago?'), /4 copias de Relámpago.*Rojo/);
  assert.match(await ask('¿Tengo Llanowar Elves?'), /No, no tienes Llanowar Elves/);
  assert.match(await ask('¿Qué hace Serra Angel?'), /Serra Angel — \{R\} · 4\/4/);
  assert.match(await ask('¿Qué es arrollar?'), /^Arrollar/);
  assert.match(await ask('¿Qué es el mulligan?'), /^Mulligan/);
  assert.match(await ask('¿Cómo funciona el daño de comandante?'), /21/);
  assert.match(await ask('¿Qué mazos tengo?'), /1 mazo/);
  assert.match(await ask('¿Cuál es mi coste medio de maná?'), /coste medio/);
  assert.equal(rulesAnswer(' que es la prisa ').slice(0, 5), 'Prisa');
});

test('no se mete en lo de los mazos', async () => {
  assert.equal(await ask('Hazme un mazo rojo con voladores'), null);
  assert.equal(await ask('¿Cuántas criaturas voladoras tengo?'), null);
  assert.equal(await ask('¿Qué cartas de robo tengo?'), null);
  assert.equal(await ask('¿Qué comandantes tengo?'), null);
  assert.equal(await ask('más eliminación y sin contrahechizos'), null);
});
