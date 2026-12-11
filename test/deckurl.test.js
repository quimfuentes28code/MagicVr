import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sourceOf, parseText, parseMoxfield, parseArchidekt, parseSource } from '../supabase/functions/deck-import/logic.js';

test('reconoce los enlaces de las webs de mazos', () => {
  assert.equal(sourceOf('https://www.moxfield.com/decks/AbC-123_x').site, 'Moxfield');
  assert.equal(sourceOf('https://moxfield.com/decks/AbC-123_x?tab=x').urls[0].url, 'https://api2.moxfield.com/v3/decks/all/AbC-123_x');
  assert.equal(sourceOf('https://archidekt.com/decks/1585124/baby_lasagna').urls[0].url, 'https://archidekt.com/api/decks/1585124/');
  assert.equal(sourceOf('https://www.mtggoldfish.com/deck/6543210#paper').urls[0].url, 'https://www.mtggoldfish.com/deck/download/6543210');
  assert.equal(sourceOf('https://tappedout.net/mtg-decks/my-deck/').urls[0].url, 'https://tappedout.net/mtg-decks/my-deck/?fmt=txt');
  assert.equal(sourceOf('https://www.mtgtop8.com/event?e=1&d=555&f=MO').urls[0].url, 'https://www.mtgtop8.com/mtgo?d=555');
  assert.equal(sourceOf('https://aetherhub.com/Deck/Public/12345').site, 'AetherHub');
  assert.equal(sourceOf('https://scryfall.com/@pepe/decks/0b4a3b5e-1111-2222-3333-444455556666').site, 'Scryfall');
  assert.equal(sourceOf('https://example.com/decks/1'), null);
  assert.equal(sourceOf('no es un enlace'), null);
});

test('texto de MTGO/MTGGoldfish: el banquillo (tras la línea en blanco) no entra', () => {
  const main = Array.from({ length: 15 }, (_, i) => `4 Card ${i}`).join('\n');
  const r = parseText(`${main}\n\n2 Duress\n1 Negate`);
  assert.equal(r.length, 15);
  assert.equal(r.reduce((a, c) => a + c.n, 0), 60);
});

test('Moxfield v3 y v2', () => {
  const v3 = { name: 'Elfos', format: 'commander', boards: { commanders: { cards: { a: { quantity: 1, card: { name: 'Lathril, Blade of the Elves' } } } }, mainboard: { cards: { b: { quantity: 1, card: { name: 'Llanowar Elves' } } } }, sideboard: { cards: { c: { quantity: 1, card: { name: 'X' } } } } } };
  const r = parseMoxfield(v3);
  assert.equal(r.format, 'commander');
  assert.deepEqual(r.cards, [{ n: 1, name: 'Lathril, Blade of the Elves', cmd: true }, { n: 1, name: 'Llanowar Elves', cmd: false }]);
  const v2 = { name: 'Burn', format: 'modern', mainboard: { 'Lightning Bolt': { quantity: 4, card: { name: 'Lightning Bolt' } } }, commanders: {} };
  assert.deepEqual(parseMoxfield(v2), { name: 'Burn', format: '1v1', cards: [{ n: 4, name: 'Lightning Bolt', cmd: false }] });
});

test('Archidekt: comandante y sin maybeboard', () => {
  const j = { name: 'Baba', deckFormat: 3, categories: [{ name: 'Maybeboard', includedInDeck: false }], cards: [
    { quantity: 1, categories: ['Commander'], card: { oracleCard: { name: 'Baba Lysaga, Night Witch' } } },
    { quantity: 1, categories: ['Ramp'], card: { oracleCard: { name: 'Sol Ring' } } },
    { quantity: 1, categories: ['Maybeboard'], card: { oracleCard: { name: 'Bitterblossom' } } },
  ] };
  const r = parseArchidekt(j);
  assert.equal(r.format, 'commander');
  assert.deepEqual(r.cards.map((c) => [c.name, c.cmd]), [['Baba Lysaga, Night Witch', true], ['Sol Ring', false]]);
});

test('si la web devuelve una página en vez de la lista, no se inventa nada', () => {
  assert.equal(parseSource('text', '<!DOCTYPE html><html>Cloudflare</html>'), null);
});

test('Archidekt y Moxfield traen la edición exacta (id de Scryfall)', async () => {
  const { parseArchidekt, parseMoxfield } = await import('../supabase/functions/deck-import/logic.js');
  const a = parseArchidekt({ name: 'cloud standard', deckFormat: 1, categories: [{ name: 'Land', includedInDeck: true }, { name: 'Maybeboard', includedInDeck: false }], cards: [
    { quantity: 3, categories: ['Evasion'], card: { uid: 'bd2db3f5-fd0d-4817-af90-6bea1f07e16b', oracleCard: { name: 'Item Shopkeep' } } },
    { quantity: 13, categories: ['Land'], card: { uid: '09ac862f-0a51-44dd-b86f-9412b8218b13', oracleCard: { name: 'Plains' } } },
    { quantity: 1, categories: ['Maybeboard'], card: { uid: 'x', oracleCard: { name: 'Nope' } } },
  ] });
  assert.equal(a.name, 'cloud standard');
  assert.deepEqual(a.cards.map((c) => [c.n, c.name, c.sid]), [[3, 'Item Shopkeep', 'bd2db3f5-fd0d-4817-af90-6bea1f07e16b'], [13, 'Plains', '09ac862f-0a51-44dd-b86f-9412b8218b13']]);
  const m = parseMoxfield({ name: 'x', format: 'standard', boards: { mainboard: { cards: { a: { quantity: 4, card: { name: 'Opt', scryfall_id: '11111111-2222-3333-4444-555555555555' } } } } } });
  assert.equal(m.cards[0].sid, '11111111-2222-3333-4444-555555555555');
});
