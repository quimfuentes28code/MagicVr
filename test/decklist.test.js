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
