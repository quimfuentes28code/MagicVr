import test from 'node:test';
import assert from 'node:assert/strict';
import { snapshot, removals, appendLog, restore } from '../src/removedlog.js';

test('apunta las cartas quitadas y las recupera', () => {
  const col = { a: { id: '1', name: 'Valley Floodcaller', n: 2 }, b: { id: '2', name: 'Forest', n: 3 } };
  const prev = snapshot(col);
  delete col.a; col.b.n = 1; col.c = { id: '3', n: 1 };
  const r = removals(prev, col, 'reescaneo', 5);
  assert.deepEqual(r.map((x) => [x.k, x.n, x.why]), [['a', 2, 'reescaneo'], ['b', 2, 'reescaneo']]);
  assert.equal(r[0].e.name, 'Valley Floodcaller');
  const log = appendLog([], r);
  restore(col, log[0]); restore(col, log[1]);
  assert.equal(col.a.n, 2); assert.equal(col.b.n, 3);
});

test('no apunta nada si no baja', () => {
  const col = { a: { n: 1 } };
  const prev = snapshot(col); col.a.n = 2;
  assert.equal(removals(prev, col).length, 0);
});
