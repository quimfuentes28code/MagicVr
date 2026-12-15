import test from 'node:test';
import assert from 'node:assert/strict';
import { commanderDeckIssues, canBeCommander } from '../src/commanderrules.js';

const cmd = { name: 'Krenko, Mob Boss', typeLine: 'Legendary Creature — Goblin Warrior', colorIdentity: ['R'] };
const bolt = { name: 'Lightning Bolt', typeLine: 'Instant', colorIdentity: ['R'] };
const mountain = { name: 'Mountain', typeLine: 'Basic Land — Mountain', colorIdentity: [] };
const pick = (n) => Array.from({ length: n }, (_, i) => ({ name: 'Card ' + i, typeLine: 'Creature', colorIdentity: ['R'] }));

test('un mazo legal no tiene problemas', () => {
  assert.deepEqual(commanderDeckIssues([...pick(60), ...Array(39).fill(mountain)], cmd), []);
  assert.ok(canBeCommander(cmd));
});

test('detecta copias repetidas, colores de fuera, tamaño y comandante no legendario', () => {
  const deck = [...pick(58), bolt, bolt, { name: 'Counterspell', typeLine: 'Instant', colorIdentity: ['U'] }, ...Array(38).fill(mountain)];
  const issues = commanderDeckIssues(deck, cmd);
  assert.equal(issues.length, 2);
  assert.match(issues[0], /Repetidas: Lightning Bolt \(×2\)/);
  assert.match(issues[1], /Counterspell/);
  assert.match(commanderDeckIssues(pick(10), cmd)[0], /11 cartas/);
  assert.match(commanderDeckIssues(pick(99), { name: 'Shock', typeLine: 'Instant', colorIdentity: ['R'] })[0], /no puede ser comandante/);
});

test('las cartas que permiten varias copias no cuentan como repetidas', () => {
  const rats = { name: 'Relentless Rats', typeLine: 'Creature', colorIdentity: [], oracle: 'A deck can have any number of cards named Relentless Rats.' };
  assert.deepEqual(commanderDeckIssues([...pick(80), ...Array(19).fill(rats)], cmd), []);
});

test('dos comandantes: Partner, Partner with, Trasfondo y parejas no válidas', async () => {
  const { canPartner, hasPartnerAbility } = await import('../src/commanderrules.js');
  const L = 'Legendary Creature — Human';
  const tymna = { name: 'Tymna the Weaver', typeLine: L, colorIdentity: ['W', 'B'], oracle: 'Lifelink\nAt the beginning of your postcombat main phase, you may pay X life…\nPartner (You can have two commanders if both have partner.)' };
  const thrasios = { name: 'Thrasios, Triton Hero', typeLine: L, colorIdentity: ['G', 'U'], oracle: '{4}: Scry 1…\nPartner (You can have two commanders if both have partner.)' };
  const pir = { name: "Pir, Imaginative Rascal", typeLine: L, colorIdentity: ['G'], oracle: 'Partner with Toothy, Imaginary Friend (When this creature enters…)\nIf one or more counters…' };
  const toothy = { name: 'Toothy, Imaginary Friend', typeLine: L, colorIdentity: ['U'], oracle: 'Partner with Pir, Imaginative Rascal (When this creature enters…)\nWhenever you draw a card…' };
  const wilson = { name: 'Wilson, Refined Grizzly', typeLine: L, colorIdentity: ['G'], oracle: 'Choose a Background (You can have a Background as a second commander.)\nReach, trample, ward {2}' };
  const bg = { name: 'Raised by Giants', typeLine: 'Legendary Enchantment — Background', colorIdentity: ['G'], oracle: 'Commander creatures you own have base power and toughness 10/10…' };
  assert.ok(canPartner(tymna, thrasios));
  assert.ok(canPartner(pir, toothy));
  assert.ok(!canPartner(pir, tymna));
  assert.ok(canPartner(wilson, bg) && canPartner(bg, wilson));
  assert.ok(!canPartner(tymna, cmd));
  assert.ok(hasPartnerAbility(bg) && !hasPartnerAbility(cmd));
  const four = (n) => Array.from({ length: n }, (_, i) => ({ name: 'C' + i, typeLine: 'Creature', colorIdentity: [['W', 'U', 'B', 'G'][i % 4]] }));
  assert.deepEqual(commanderDeckIssues(four(98), tymna, thrasios), []);
  assert.match(commanderDeckIssues(four(98), tymna, cmd).join(' '), /no pueden ir juntos/);
  assert.match(commanderDeckIssues(four(99), tymna, thrasios).join(' '), /101 cartas/);
  assert.deepEqual(commanderDeckIssues([...Array(98).fill(mountain)], wilson, bg).length, 0);
});
