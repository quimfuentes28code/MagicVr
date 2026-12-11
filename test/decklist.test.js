import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDeckList, missingOf, libraryOf, shuffle } from '../src/decklist.js';

test('lee listas de Arena, Moxfield y a mano', () => {
  const rows = parseDeckList(`Commander
1 Atraxa, Praetors' Voice (CM2) 10

Deck
4x Lightning Bolt
1 Sol Ring (CMM) 410
Fire // Ice
20 Mountain
// comentario
Sideboard
2 Duress`);
  assert.deepEqual(rows, [
    { n: 1, name: "Atraxa, Praetors' Voice", cmd: true },
    { n: 4, name: 'Lightning Bolt', cmd: false },
    { n: 1, name: 'Sol Ring', cmd: false },
    { n: 1, name: 'Fire // Ice', cmd: false },
    { n: 20, name: 'Mountain', cmd: false },
  ]);
  assert.deepEqual(parseDeckList('1 Krenko, Mob Boss *CMDR*'), [{ n: 1, name: 'Krenko, Mob Boss', cmd: true }]);
});

test('lo que falta: copias que no tienes, sin contar las básicas', () => {
  const deck = { cards: {
    'a|1': { id: 'a', name: 'Bolt', type: 'Instant', n: 4 },
    'b|1': { id: 'b', name: 'Goblin', type: 'Creature', n: 2 },
    'm|1': { id: 'm', name: 'Mountain', type: 'Basic Land — Mountain', n: 20 },
  } };
  const coll = { 'a|2': { id: 'a', n: 1 }, 'a|3': { id: 'a', n: 1 }, 'b|1': { id: 'b', n: 5 } };
  const miss = missingOf(deck, coll);
  assert.equal(miss.length, 1);
  assert.equal(miss[0].e.name, 'Bolt');
  assert.equal(miss[0].miss, 2);
});

test('biblioteca para probar manos: una carta por copia y sin comandante', () => {
  const deck = { commander: 'c', cards: { c: { n: 1 }, x: { n: 3 }, y: { n: 2 } } };
  const l = libraryOf(deck);
  assert.equal(l.length, 5);
  assert.ok(!l.some((z) => z.k === 'c'));
  assert.equal(shuffle([...l]).length, 5);
});

import { freePool } from '../src/decklist.js';
test('las cartas de tus otros mazos no se vuelven a usar', () => {
  const pool = [
    { card: { id: 'bolt' }, owned: 4 },
    { card: { id: 'gob' }, owned: 2 },
    { card: { id: 'mtn' }, owned: 30 },
  ];
  const decks = [
    { id: 'd1', cards: { a: { id: 'bolt', n: 3, type: 'Instant' }, m: { id: 'mtn', n: 20, type: 'Basic Land — Mountain' } } },
    { id: 'd2', cards: { b: { id: 'gob', n: 2, type: 'Creature' }, c: { id: 'bolt', n: 1, type: 'Instant' } } },
  ];
  const r = freePool(pool, decks);
  assert.deepEqual(r.pool.map((x) => [x.card.id, x.owned]), [['mtn', 30]]);
  assert.equal(r.reserved, 6);
  // al editar d2, sus propias cartas siguen disponibles para él
  const r2 = freePool(pool, decks, 'd2');
  assert.deepEqual(r2.pool.map((x) => [x.card.id, x.owned]), [['bolt', 1], ['gob', 2], ['mtn', 30]]);
});
