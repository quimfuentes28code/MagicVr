import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isInternal, cleanBody, pickBackfill } from '../.github/scripts/discord-update.mjs';

test('las actualizaciones internas no se anuncian', () => {
  assert.equal(isInternal({ title: 'Supabase: --yes al guardar claves' }), true);
  assert.equal(isInternal({ title: 'Discord: publicar las últimas' }), true);
  assert.equal(isInternal({ title: 'IA de mazos: tope de tiempo', body: 'Arreglo.\n<!-- discord: no -->' }), true);
  assert.equal(isInternal({ title: 'Nueva interfaz (fase 3): tienda de sobres', body: 'Sobres.' }), false);
  assert.equal(isInternal({ title: 'Enlace al Discord de Invoka' }), false);
});

test('la marca no aparece en el mensaje', () => {
  assert.equal(cleanBody('Hola\n<!-- discord: no -->'), 'Hola');
});

test('el botón manual publica todas o un tramo, en orden y sin las internas', () => {
  const prs = [1, 2, 3, 4, 5].map(n => ({ number: n, title: n === 3 ? 'Interno: algo' : `Cambio ${n}` }));
  const nums = (l) => l.map(p => p.number);
  assert.deepEqual(nums(pickBackfill(prs, { backfill: 'todas' })), [1, 2, 4, 5]);
  assert.deepEqual(nums(pickBackfill(prs, { backfill: 'Todas', hasta: '4' })), [1, 2, 4]);
  assert.deepEqual(nums(pickBackfill(prs, { backfill: 'todas', desde: '2', hasta: '4' })), [2, 4]);
  assert.deepEqual(nums(pickBackfill(prs, { backfill: '2' })), [4, 5]);
});
