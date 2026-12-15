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
