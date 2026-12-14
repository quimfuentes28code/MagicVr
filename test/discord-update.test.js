import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isInternal, cleanBody } from '../.github/scripts/discord-update.mjs';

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
