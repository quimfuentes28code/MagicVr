import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startRescan, claim, unclaim, missingOf, summary, removeMissing } from '../src/rescan.js';

const coll = () => ({
  'a|1': { id: 'a', n: 2 },
  'b|1': { id: 'b', n: 1, foil: 1 },
  'c|1': { id: 'c', n: 3 },
});

test('las que ya tenías se marcan, las copias de más son nuevas', () => {
  const st = startRescan(coll());
  assert.equal(claim(st, 'a|1', 'a'), 'a|1');
  assert.equal(claim(st, 'a|1', 'a'), 'a|1');
  assert.equal(claim(st, 'a|1', 'a'), null); // tercera copia: nueva
  assert.equal(claim(st, 'z|1', 'z'), null); // carta que no tenías
});

test('otra edición de la misma carta cuenta como la que tenías', () => {
  const st = startRescan(coll());
  assert.equal(claim(st, 'c|2', 'c'), 'c|1');
  assert.equal(st.claimed['c|1'], 1);
});

test('resumen y cartas que faltan', () => {
  const c = coll();
  const st = startRescan(c);
  claim(st, 'a|1', 'a'); claim(st, 'c|1', 'c');
  st.added = 4;
  const s = summary(st, c);
  assert.deepEqual(s, { scanned: 6, already: 2, added: 4, before: 6, missing: 4, missingDistinct: 3 });
  assert.deepEqual(missingOf(st, c).map((m) => [m.key, m.missing]), [['c|1', 2], ['a|1', 1], ['b|1', 1]]);
  unclaim(st, 'a|1');
  assert.equal(summary(st, c).already, 1);
});

test('quitar las que faltan deja sólo lo escaneado', () => {
  const c = coll();
  const st = startRescan(c);
  claim(st, 'a|1', 'a'); claim(st, 'c|1', 'c'); claim(st, 'c|1', 'c');
  assert.equal(removeMissing(st, c), 3);
  assert.deepEqual(Object.fromEntries(Object.entries(c).map(([k, e]) => [k, e.n])), { 'a|1': 1, 'c|1': 2 });
  assert.equal(summary(st, c).missing, 0);
});
