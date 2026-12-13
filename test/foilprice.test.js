import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unitPrices, foilCount, entryValue, entryUnit } from '../src/prices.js';

const p = { eur: 2, eurFoil: 10 };

test('precio normal y foil, con respaldo si falta uno', () => {
  assert.deepEqual(unitPrices(p), { normal: 2, foil: 10 });
  assert.deepEqual(unitPrices({ eur: 3, eurFoil: null }), { normal: 3, foil: 3 });
  assert.deepEqual(unitPrices({ eur: null, eurFoil: 7 }), { normal: 7, foil: 7 });
  assert.deepEqual(unitPrices(null), { normal: null, foil: null });
});

test('copias foil entre 0 y n', () => {
  assert.equal(foilCount({ n: 3 }), 0);
  assert.equal(foilCount({ n: 3, foil: 2 }), 2);
  assert.equal(foilCount({ n: 2, foil: 5 }), 2);
  assert.equal(foilCount({ n: 2, foil: -1 }), 0);
});

test('valor de una entrada con foil', () => {
  assert.equal(entryValue({ n: 3 }, p), 6);
  assert.equal(entryValue({ n: 3, foil: 1 }, p), 14);
  assert.equal(entryValue({ n: 1, foil: 1 }, p), 10);
  assert.equal(entryValue({ n: 1 }, {}), null);
  assert.equal(entryUnit({ n: 2, foil: 2 }, p), 10);
  assert.equal(entryUnit({ n: 2, foil: 1 }, p), 6);
});
