import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tierOf, frameOk, imgIdOf, topCardsOf, statsOf, cleanPatch, winrate, artUrl } from '../src/profile.js';

const ID = '2430f223-edb2-402b-a85b-5d328323992d';
const ID2 = 'c7ca6a54-f4e9-45f0-abb0-db14922cf157';
const url = (id) => `https://cards.scryfall.io/normal/front/${id[0]}/${id[1]}/${id}.jpg?123`;

test('rangos y marcos según la puntuación', () => {
  assert.equal(tierOf(0).name, 'Bronce');
  assert.equal(tierOf(260).name, 'Oro');
  assert.equal(tierOf(260).toNext, 240);
  assert.equal(tierOf(5000).next, null);
  assert.equal(frameOk('oro', 249), false);
  assert.equal(frameOk('oro', 250), true);
  assert.equal(frameOk('inventado', 9999), false);
});

test('cartas más usadas en los mazos y resumen', () => {
  const lib = {
    decks: [
      { cards: { a: { id: 'x', name: 'Sol Ring', image: url(ID), n: 1 }, b: { id: 'f', name: 'Forest', image: url(ID2), n: 30 } } },
      { cards: { a: { id: 'x', name: 'Sol Ring', printed: 'Anillo solar', image: url(ID), n: 1 }, c: { id: 'y', name: 'Shock', image: url(ID2), n: 4 } } },
    ],
    collection: { a: { n: 3 }, b: { n: 2 } },
    progress: { games: 7, wins: 4 },
  };
  const top = topCardsOf(lib);
  assert.equal(top[0].n, 'Sol Ring');
  assert.equal(top[0].c, 2);
  assert.ok(!top.some((x) => x.n === 'Forest'), 'sin básicas');
  assert.deepEqual(statsOf(lib), { cards: 5, decks: 2, games: 7, botwins: 4 });
  assert.equal(imgIdOf(url(ID)), ID);
  assert.match(artUrl(ID), /art_crop/);
});

test('los cambios del perfil se validan', () => {
  const p = cleanPatch({ avatar: ID, banner: 'javascript:alert(1)', frame: 'mitico', motto: '  Hola   mundo  ' + 'x'.repeat(80), showcase: [{ i: ID, n: 'A' }, { i: 'mal' }, { i: ID2, n: 'B' }, { i: ID, n: 'C' }, { i: ID2, n: 'D' }] }, 100);
  assert.equal(p.avatar, ID);
  assert.equal(p.banner, null);
  assert.equal(p.frame, 'basico');
  assert.equal(p.motto.length, 60);
  assert.equal(p.showcase.length, 3);
  assert.equal(winrate(3, 1), 75);
  assert.equal(winrate(0, 0), null);
});
