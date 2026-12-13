import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyFilter, emptyFilter, activeCount } from '../src/libfilter.js';

const list = [
  ['a', { name: 'Lightning Bolt', printed: 'Relámpago', type: 'Instant', cmc: 1, colors: ['R'], n: 4, image: 'a' }],
  ['b', { name: 'Serra Angel', type: 'Creature — Angel', cmc: 5, colors: ['W'], n: 1, image: 'b' }],
  ['c', { name: 'Sol Ring', type: 'Artifact', cmc: 1, colors: [], n: 1, image: 'c' }],
  ['d', { name: 'Island', type: 'Basic Land — Island', cmc: 0, colors: [], n: 10, image: 'd' }],
  ['e', { name: 'Niv-Mizzet, Parun', type: 'Legendary Creature — Dragon Wizard', cmc: 6, colors: ['U', 'R'], n: 1, legendary: true, image: 'e' }],
  ['f', { name: 'Emrakul', type: 'Legendary Creature — Eldrazi', cmc: 15, colors: [], n: 1, image: 'f' }],
];
const price = { a: 2, b: 0.3, c: 1.1, e: 25 };
const priceOf = (e) => price[e.image] ?? null;
const names = (f) => applyFilter(list, { ...emptyFilter(), ...f }, priceOf).map(([k]) => k).join('');

test('orden', () => {
  assert.equal(names({ sort: 'recent' }), 'fedcba');
  assert.equal(names({ sort: 'name' }), 'fdeabc');
  assert.equal(names({ sort: 'priceDesc' }), 'eacbfd'); // sin precio al final
  assert.equal(names({ sort: 'priceAsc' }), 'bcaefd');
  assert.equal(names({ sort: 'cmcAsc' }), 'dacbef');
  assert.equal(names({ sort: 'cmcDesc' }), 'febacd');
  assert.equal(names({ sort: 'qty' }), 'dafebc');
});

test('filtros', () => {
  assert.equal(names({ sort: 'name', cmc: ['1'] }), 'ac');
  assert.equal(names({ sort: 'name', cmc: ['7+'] }), 'f');
  assert.equal(names({ sort: 'name', types: ['creature'] }), 'fbe'.split('').sort((x, y) => names({ sort: 'name' }).indexOf(x) - names({ sort: 'name' }).indexOf(y)).join(''));
  assert.equal(names({ sort: 'name', types: ['legendary'] }), 'fe');
  assert.equal(names({ sort: 'name', types: ['instant', 'land'] }), 'da');
  assert.equal(names({ sort: 'name', colors: ['R'] }), 'ea');
  assert.equal(names({ sort: 'name', colors: ['M'] }), 'e');
  assert.equal(names({ sort: 'name', colors: ['C'] }), 'fdc');
  assert.equal(names({ sort: 'name', prices: ['p0'] }), 'b');
  assert.equal(names({ sort: 'name', prices: ['p1', 'p20'] }), 'aec'.split('').sort((x, y) => names({ sort: 'name' }).indexOf(x) - names({ sort: 'name' }).indexOf(y)).join(''));
  assert.equal(names({ sort: 'name', types: ['creature'], colors: ['W'] }), 'b');
  assert.equal(names({ sort: 'name', q: 'relampago' }), 'a');
  assert.equal(activeCount({ ...emptyFilter(), cmc: ['1', '2'], colors: ['R'] }), 3);
});

test('filtro foil: sólo las entradas con copias foil', () => {
  const list = [['a', { name: 'A', type: 'Instant', n: 2, foil: 1 }], ['b', { name: 'B', type: 'Instant', n: 1 }]];
  const f = { ...emptyFilter(), types: ['foil'] };
  assert.deepEqual(applyFilter(list, f).map(([k]) => k), ['a']);
});
