import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, apply } from '../src/engine/game.js';

const bear = { id: 'b', name: 'Grizzly Bears', typeLine: 'Creature — Bear', manaCost: '{1}{G}', cmc: 2, power: '2', toughness: '2', colors: ['G'], isCreature: true, isPermanent: true, oracle: '' };
const game = () => createGame({ mode: '1v1', first: 0, players: [{ id: 'me', name: 'Yo', virtual: true }, { id: 'o', name: 'Otro' }] });

test('mazo virtual: descartar desde la mano baja la mano y va al cementerio', () => {
  let s = game();
  const hc = s.players[0].handCount;
  s = apply(s, { t: 'zoneCard', by: 'me', card: bear, to: 'graveyard', fromHand: true });
  assert.equal(s.players[0].handCount, hc - 1);
  assert.equal(s.players[0].graveyard.at(-1).name, 'Grizzly Bears');
});

test('mazo virtual: poner una carta en el campo sin lanzarla', () => {
  let s = game();
  s = apply(s, { t: 'virtualPut', by: 'me', card: bear, tapped: true });
  const p = s.players[0].battlefield.find((x) => x.card.name === 'Grizzly Bears');
  assert.ok(p && p.tapped);
});

test('mazo virtual: recoger las cartas apuntadas vacía las colas', () => {
  let s = game();
  s.players[0].toHand = [bear]; s.players[0].toLibrary = [{ card: bear, pos: 'top' }];
  s = apply(s, { t: 'takeQueued', by: 'me', hand: 1, library: 1 });
  assert.deepEqual(s.players[0].toHand, []);
  assert.deepEqual(s.players[0].toLibrary, []);
});

test('sin mazo virtual, estas acciones no hacen nada', () => {
  let s = createGame({ mode: '1v1', first: 0, players: [{ id: 'me', name: 'Yo' }, { id: 'o', name: 'Otro' }] });
  s = apply(s, { t: 'virtualPut', by: 'me', card: bear });
  assert.equal(s.players[0].battlefield.length, 0);
});
