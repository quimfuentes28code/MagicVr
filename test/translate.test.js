import { test } from 'node:test';
import assert from 'node:assert/strict';
import { systemLang, resolveLang, pickPrint, cardText } from '../src/translate.js';

test('idioma del sistema', () => {
  assert.equal(systemLang(['es-ES']), 'es');
  assert.equal(systemLang(['ca-ES', 'fr-FR']), 'fr');
  assert.equal(systemLang(['zh-TW']), 'zht');
  assert.equal(systemLang(['zh-CN']), 'zhs');
  assert.equal(systemLang(['pt-BR']), 'pt');
  assert.equal(systemLang(['ca']), 'en');
  assert.equal(resolveLang('de'), 'de');
});

test('impresión traducida (también cartas de dos caras)', () => {
  assert.deepEqual(pickPrint([{ lang: 'fr', printed_name: 'Foudre', printed_type_line: 'Éphémère', printed_text: 'La Foudre inflige 3 blessures…' }]),
    { name: 'Foudre', type: 'Éphémère', text: 'La Foudre inflige 3 blessures…', lang: 'fr' });
  assert.equal(pickPrint([{ lang: 'de', card_faces: [{ printed_name: 'A', printed_type_line: 'T', printed_text: 'x' }, { printed_name: 'B' }] }]).name, 'A');
  assert.equal(pickPrint([{ lang: 'en' }]), null);
  assert.equal(pickPrint([{ lang: 'fr', printed_name: 'Foudre', printed_text: 'x' }, { lang: 'fr', printed_name: 'Foudre', printed_type_line: 'Éphémère', printed_text: 'y' }]).type, 'Éphémère');
});

test('español e inglés sin conexión', async () => {
  const card = { id: 'x', name: 'Lightning Bolt', typeLine: 'Instant', oracle: 'Lightning Bolt deals 3 damage to any target.', printedName: 'Relámpago', printedType: 'Instantáneo', printedText: 'El Relámpago hace 3 puntos de daño a cualquier objetivo.' };
  assert.equal((await cardText(card, 'es')).name, 'Relámpago');
  assert.equal((await cardText(card, 'en')).text, card.oracle);
});

test('tipos en español sin conexión', async () => {
  const { typeEs } = await import('../src/translate.js');
  assert.equal(typeEs('Instant'), 'Instantáneo');
  assert.equal(typeEs('Legendary Creature — Angel'), 'Criatura legendaria — Angel');
  assert.equal(typeEs('Artifact Creature — Golem'), 'Criatura artefacto — Golem');
  assert.equal(typeEs('Basic Land — Island'), 'Tierra básica — Island');
  assert.equal(typeEs('Legendary Artifact'), 'Artefacto legendario');
});
