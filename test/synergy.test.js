import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize } from '../src/engine/cards.js';
import { synergyOf } from '../src/synergy.js';
import { buildDeck, reasonOf } from '../src/deckbuilder.js';

let uid = 0;
const mk = (name, manaCost, typeLine, oracle = '', power, toughness, keywords = []) => {
  const c = normalize({ id: 'id' + uid++, name, manaCost, typeLine, oracle, power, toughness, keywords });
  c.colorIdentity = c.colors;
  c.commanderLegal = true;
  return c;
};

const artist = mk('Blood Artist', '{1}{B}', 'Creature — Vampire', 'Whenever Blood Artist or another creature dies, target player loses 1 life and you gain 1 life.', 0, 1);
const altar = mk('Carrion Feeder Altar', '{1}{B}', 'Artifact', 'Sacrifice a creature: Scry 1.');
const maker = mk('Bitterblossom Lite', '{1}{B}', 'Enchantment', 'At the beginning of your upkeep, create a 1/1 black Faerie Rogue creature token with flying.');
const pact = mk('Demonic Pact', '{2}{B}{B}', 'Enchantment', "At the beginning of your upkeep, choose one that hasn't been chosen —\n• This enchantment deals 4 damage to any target and you gain 4 life.\n• Target opponent discards two cards.\n• Draw two cards.\n• You lose the game.");
const tokenLord = mk('Token Payoff', '{2}{B}', 'Creature — Zombie', 'Whenever a creature token you control enters, each opponent loses 1 life.', 2, 2);

test('motores y beneficiarias de cada carta', () => {
  assert.ok(synergyOf(artist).wants.has('death'));
  assert.ok(synergyOf(altar).gives.has('death'));
  assert.ok(synergyOf(altar).wants.has('fodder'));
  assert.ok(synergyOf(maker).gives.has('tokens'));
  assert.ok(synergyOf(maker).gives.has('fodder'));
  assert.ok(synergyOf(tokenLord).wants.has('tokens'));
});

// montón de relleno negro sin sinergias, para ver que las parejas ganan
// (cada una de un tipo distinto, para que no salga un mazo tribal)
const TYPES = ['Horror', 'Rat', 'Bat', 'Skeleton', 'Spirit', 'Zombie Knight', 'Imp', 'Shade', 'Specter', 'Wraith'];
const filler = Array.from({ length: 40 }, (_, i) => mk('Relleno ' + i, i % 2 ? '{1}{B}' : '{2}{B}', 'Creature — ' + TYPES[i % TYPES.length], '', 2, 2));

test('el mazo junta las cartas que funcionan entre sí y lo explica', () => {
  const pool = [artist, altar, maker, tokenLord, ...filler].map((card) => ({ card, owned: 4 }));
  const d = buildDeck(pool, { format: '1v1', colors: ['B'], style: 'midrange' });
  const names = d.spells.map((s) => s.card.name);
  for (const n of ['Blood Artist', 'Carrion Feeder Altar', 'Bitterblossom Lite', 'Token Payoff']) assert.ok(names.includes(n), n);
  const axes = d.synergy.map((x) => x.axis);
  assert.ok(axes.includes('death') || axes.includes('tokens'));
  const why = d.spells.find((s) => s.card.name === 'Token Payoff').reason;
  assert.match(why, /combina con/i);
});

test('una beneficiaria sin motores en la colección pierde puntos', () => {
  const lonely = mk('Lonely Payoff', '{2}{B}', 'Creature — Zombie', 'Whenever you gain life, put a +1/+1 counter on Lonely Payoff.', 2, 2);
  const pool = [lonely, ...filler].map((card) => ({ card, owned: 4 }));
  const d = buildDeck(pool, { format: '1v1', colors: ['B'], style: 'midrange', size: 40, lands: 17 });
  assert.ok(!d.spells.some((s) => s.card.name === 'Lonely Payoff'));
});

test('combos conocidos: si están las piezas, entran juntas', () => {
  const a = mk('Combo Piece A', '{3}{B}', 'Enchantment', 'Whenever you gain life, target opponent loses that much life.');
  const b = mk('Combo Piece B', '{4}{B}', 'Enchantment', 'Whenever an opponent loses life, you gain that much life.');
  const pool = [a, b, ...filler].map((card) => ({ card, owned: 1 }));
  const combos = [{ cards: [a.id, b.id], result: ['Vidas infinitas'] }];
  const d = buildDeck(pool, { format: '1v1', colors: ['B'], style: 'midrange', combos });
  const names = d.spells.map((s) => s.card.name);
  assert.ok(names.includes('Combo Piece A') && names.includes('Combo Piece B'));
  assert.equal(d.combos.length, 1);
  assert.deepEqual(d.combos[0].cards.sort(), ['Combo Piece A', 'Combo Piece B']);
  assert.match(reasonOf(b, ['combo:Combo Piece A']), /combo con Combo Piece A/i);
});
