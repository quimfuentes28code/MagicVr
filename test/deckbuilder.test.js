import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize } from '../src/engine/cards.js';
import { classify, buildDeck, suggestCards, deckAdvice, deckStats, poolFrom, baseScore, TEMPLATES, templateById, collectionReport, templateCoverage, canBeCommander } from '../src/deckbuilder.js';

let uid = 0;
const mk = (name, manaCost, typeLine, oracle = '', power, toughness, keywords = [], extra = {}) => {
  const c = normalize({ id: 'id' + uid++, name, manaCost, typeLine, oracle, power, toughness, keywords });
  c.colorIdentity = extra.ci || c.colors;
  c.commanderLegal = true;
  return Object.assign(c, extra);
};
const P = (card, owned) => ({ card, owned });

// Cartas de prueba
const bolt = mk('Lightning Bolt', '{R}', 'Instant', 'Lightning Bolt deals 3 damage to any target.');
const shock = mk('Shock', '{R}', 'Instant', 'Shock deals 2 damage to any target.');
const divination = mk('Divination', '{2}{U}', 'Sorcery', 'Draw two cards.');
const counter = mk('Counterspell', '{U}{U}', 'Instant', 'Counter target spell.');
const wrath = mk('Wrath of God', '{2}{W}{W}', 'Sorcery', 'Destroy all creatures. They can\'t be regenerated.');
const growth = mk('Rampant Growth', '{1}{G}', 'Sorcery', 'Search your library for a basic land card, put that card onto the battlefield tapped, then shuffle.');
const murder = mk('Murder', '{1}{B}{B}', 'Instant', 'Destroy target creature.');
const elfMana = mk('Llanowar Elves', '{G}', 'Creature — Elf Druid', '{T}: Add {G}.', 1, 1);
const elfLord = mk('Elvish Archdruid', '{1}{G}{G}', 'Creature — Elf Druid', 'Other Elf creatures you control get +1/+1.', 2, 2);
const elfWar = mk('Elvish Warrior', '{G}{G}', 'Creature — Elf Warrior', '', 2, 3);
const elfMystic = mk('Elvish Visionary', '{1}{G}', 'Creature — Elf Shaman', 'When Elvish Visionary enters, draw a card.', 1, 1);
const bear = mk('Grizzly Bears', '{1}{G}', 'Creature — Bear', '', 2, 2);
const giant = mk('Hill Giant', '{3}{R}', 'Creature — Giant', '', 3, 3);
const goblin = mk('Goblin Piker', '{1}{R}', 'Creature — Goblin Warrior', '', 2, 1);
const behemoth = mk('Enormous Behemoth', '{6}{G}', 'Creature — Beast', '', 5, 5);
const dragon = mk('Ancient Dragon', '{6}{R}{R}', 'Creature — Dragon', '', 6, 6, ['flying']);
const forest = mk('Forest', '', 'Basic Land — Forest');
const mountain = mk('Mountain', '', 'Basic Land — Mountain');
const crag = mk('Rootbound Crag', '', 'Land', '{T}: Add {R} or {G}.');
const angel = mk('Serra Angel', '{3}{W}{W}', 'Creature — Angel', '', 4, 4, ['flying', 'vigilance']);
const ezuri = mk('Ezuri, Renegade Leader', '{1}{G}{G}', 'Legendary Creature — Elf Warrior', 'Other Elf creatures you control get +1/+1 and gain trample.', 2, 2);

test('papeles de cada carta según su texto', () => {
  assert.ok(classify(bolt).roles.has('removal'));
  assert.ok(classify(murder).roles.has('removal'));
  assert.ok(classify(divination).roles.has('draw'));
  assert.ok(classify(counter).roles.has('counter'));
  assert.ok(classify(wrath).roles.has('sweeper'));
  assert.ok(classify(growth).roles.has('ramp'));
  assert.ok(classify(elfMana).roles.has('ramp'));
  assert.ok(classify(elfLord).roles.has('anthem'));
  assert.ok(classify(elfLord).refs.includes('Elf'));
  assert.deepEqual(classify(elfWar).tribes, ['Elf', 'Warrior']);
  assert.ok(classify(angel).roles.has('evasion'));
});

test('«mejor» no es lo más caro: la eliminación barata vale más que un bicho enorme', () => {
  assert.ok(baseScore(bolt) > baseScore(behemoth));
  assert.ok(baseScore(bolt) > baseScore(dragon));
  assert.ok(baseScore(elfWar) > baseScore(behemoth)); // 2/3 por 2 rinde más que 5/5 por 7
});

const bigPool = () => [
  P(bolt, 4), P(shock, 4), P(elfMana, 4), P(elfLord, 3), P(elfWar, 4), P(elfMystic, 4), P(bear, 4),
  P(giant, 4), P(goblin, 4), P(behemoth, 4), P(dragon, 2), P(growth, 3), P(forest, 30), P(mountain, 20), P(crag, 4),
  P(divination, 4), P(counter, 2), P(murder, 2), P(angel, 2),
];

test('mazo de Duelo: 60 cartas, sin pasar de lo que tienes ni de 4 copias', () => {
  const pool = bigPool();
  const d = buildDeck(pool, { format: '1v1' });
  const owned = new Map(pool.map((x) => [x.card.id, x.owned]));
  for (const s of d.spells) {
    assert.ok(s.n <= 4, s.card.name);
    assert.ok(s.n <= owned.get(s.card.id), s.card.name);
    assert.ok((s.card.colors || []).every((c) => d.colors.includes(c)), `${s.card.name} fuera de colores`);
    assert.ok(s.reason.length > 3);
  }
  assert.equal(d.total, 60);
  const lands = d.lands.reduce((a, l) => a + l.n, 0) + d.basics.reduce((a, b) => a + b.n, 0);
  assert.ok(lands >= 21 && lands <= 26, `tierras: ${lands}`);
  assert.deepEqual(d.colors, ['R', 'G']); // donde la colección es más fuerte
  const names = d.spells.map((s) => s.card.name);
  assert.ok(names.includes('Lightning Bolt'));
  assert.ok(d.lands.some((l) => l.card.name === 'Rootbound Crag')); // tierra doble de sus colores
  const beh = d.spells.find((s) => s.card.name === 'Enormous Behemoth');
  assert.ok(!beh || beh.n <= 1, 'no llena el mazo de bichos caros');
});

test('detecta la tribu y la aprovecha', () => {
  const pool = [P(elfMana, 4), P(elfLord, 4), P(elfWar, 4), P(elfMystic, 4), P(bear, 4), P(forest, 30),
    P(mk('Generic Wolf', '{1}{G}', 'Creature — Wolf', '', 2, 2), 4), P(mk('Elf Scout', '{1}{G}', 'Creature — Elf Scout', '', 2, 2), 4)];
  const d = buildDeck(pool, { format: '1v1' });
  assert.equal(d.tribe, 'Elf');
  const n = (name) => (d.spells.find((s) => s.card.name === name) || { n: 0 }).n;
  assert.ok(n('Elf Scout') >= n('Generic Wolf'), 'el elfo 2/2 entra antes que el lobo 2/2');
  assert.ok(n('Elvish Archdruid') >= 3);
});

test('Commander: comandante legendario, una copia de cada y sus colores', () => {
  const pool = [...bigPool(), P(ezuri, 1)];
  const d = buildDeck(pool, { format: 'commander' });
  assert.equal(d.commander.card.name, 'Ezuri, Renegade Leader');
  assert.deepEqual(d.colors, ['G']);
  for (const s of d.spells) {
    assert.equal(s.n, 1, s.card.name);
    assert.ok((s.card.colorIdentity || []).every((c) => c === 'G'), s.card.name);
  }
  assert.ok(d.total <= 100);
  assert.ok(d.warnings.some((w) => /faltan/.test(w)), 'avisa de que faltan cartas');
});

test('colores elegidos a mano y avisos si faltan cartas', () => {
  const d = buildDeck(bigPool(), { format: '1v1', colors: ['U'] });
  assert.deepEqual(d.colors, ['U']);
  assert.ok(d.spells.every((s) => (s.card.colors || []).every((c) => c === 'U')));
  assert.ok(d.warnings.some((w) => /faltan \d+ cartas/.test(w)));
});

test('otra versión: misma semilla → mismo mazo', () => {
  const a = buildDeck(bigPool(), { format: '1v1', seed: 7 });
  const b = buildDeck(bigPool(), { format: '1v1', seed: 7 });
  assert.deepEqual(a.spells.map((s) => [s.card.name, s.n]), b.spells.map((s) => [s.card.name, s.n]));
});

test('estilo agresivo: curva más baja que control', () => {
  const pool = bigPool();
  const ag = buildDeck(pool, { format: '1v1', style: 'aggro', colors: ['R', 'G'] });
  const co = buildDeck(pool, { format: '1v1', style: 'control', colors: ['R', 'G'] });
  assert.ok(ag.stats.avgCmc <= co.stats.avgCmc, `${ag.stats.avgCmc} vs ${co.stats.avgCmc}`);
  assert.ok(ag.landTarget <= co.landTarget);
});

test('sugerencias para un mazo a medio hacer', () => {
  const pool = bigPool();
  const current = [{ card: elfWar, n: 4 }, { card: bear, n: 4 }, { card: giant, n: 4 }];
  const sug = suggestCards(pool, current, { format: '1v1' }, 5);
  assert.ok(sug.length === 5);
  assert.ok(sug.some((s) => s.card.name === 'Lightning Bolt'), 'le falta eliminación: sugiere el rayo');
  assert.ok(!sug.some((s) => s.card.name === 'Grizzly Bears'), 'no sugiere lo que ya tiene al máximo');
  assert.ok(sug.every((s) => (s.card.colors || []).every((c) => ['R', 'G'].includes(c))));
});

test('consejos para mazos hechos a mano', () => {
  const list = [{ card: bear, n: 4 }, { card: elfWar, n: 4 }, { card: giant, n: 4 }, { card: goblin, n: 4 }, { card: behemoth, n: 4 }, { card: dragon, n: 4 }, { card: forest, n: 10 }, { card: elfMystic, n: 4 }, { card: angel, n: 2 }];
  const a = deckAdvice(list, '1v1');
  assert.ok(a.tips.some((t) => /Pocas tierras/.test(t)));
  assert.ok(a.tips.some((t) => /eliminación/.test(t)));
  assert.equal(deckStats(list).lands, 10);
});

test('junta copias de ediciones distintas', () => {
  const entries = [{ id: 'a', n: 2 }, { id: 'a', n: 1 }, { id: 'b', n: 1 }];
  const pool = poolFrom(entries, (e) => ({ id: e.id, name: e.id }));
  assert.equal(pool.length, 2);
  assert.equal(pool.find((x) => x.card.id === 'a').owned, 3);
});

test('sin cartas de broma ni fuentes de maná de otros colores', () => {
  const joke = mk('Joke Ogre', '{1}{R}', 'Creature — Ogre', '', 9, 9, [], { set: 'unh' });
  const rock = mk('Azorius Cluestone', '{3}', 'Artifact', '{T}: Add {W} or {U}.');
  const pool = [...bigPool(), P(joke, 4), P(rock, 4)];
  const d = buildDeck(pool, { format: '1v1', colors: ['R', 'G'] });
  assert.ok(!d.spells.some((s) => s.card.name === 'Joke Ogre'));
  assert.ok(!d.spells.some((s) => s.card.name === 'Azorius Cluestone'));
});

test('estructuras: suman el tamaño del mazo', () => {
  for (const t of TEMPLATES.commander) assert.equal(t.rows.reduce((a, r) => a + r.n, 0) + 1, 100, t.name); // + comandante
  for (const t of TEMPLATES['1v1']) assert.equal(t.rows.reduce((a, r) => a + r.n, 0), 60, t.name);
  assert.equal(templateById('commander', '8x8').lands, 35);
  assert.equal(templateById('1v1', 'control').lands, 26);
});

test('el mazo automático sigue la estructura elegida', () => {
  const pool = [...bigPool(), P(ezuri, 1), P(forest, 99)];
  const lands = (d) => d.lands.reduce((a, l) => a + l.n, 0) + d.basics.reduce((a, b) => a + b.n, 0);
  const a = buildDeck(pool, { format: 'commander', template: 'tcz' });
  const b = buildDeck(pool, { format: 'commander', template: '8x8' });
  assert.equal(a.template, 'tcz');
  assert.equal(b.template, '8x8');
  assert.equal(lands(a), 37);
  assert.equal(lands(b), 35);
  const c = buildDeck(bigPool(), { format: '1v1', template: 'control' });
  assert.equal(c.style, 'control');
});

test('informe de la colección para Commander', () => {
  const pool = [...bigPool(), P(ezuri, 1)];
  const r = collectionReport(pool, 'commander');
  assert.equal(r.commanders.length, 1);
  assert.equal(r.commanders[0].card.name, 'Ezuri, Renegade Leader');
  assert.ok(r.commanders[0].fit > 3);
  assert.ok(canBeCommander(ezuri) && !canBeCommander(elfLord));
  assert.ok(r.byType.creature.length > 5);
  assert.ok(r.byType.land.length >= 2);
  assert.ok(r.byFunc.removal.some((x) => x.card.name === 'Lightning Bolt'));
  assert.ok(r.byFunc.ramp.length >= 2);
  const d = collectionReport(pool, '1v1');
  assert.equal(d.commanders.length, 0);
});

test('cobertura de una estructura', () => {
  const t = templateById('commander', 'tcz');
  const rows = templateCoverage(t, [{ card: forest, n: 30 }, { card: bolt, n: 1 }, { card: growth, n: 1 }, { card: elfMana, n: 1 }, { card: bear, n: 1 }]);
  const get = (k) => rows.find((r) => r.key === k).have;
  assert.equal(get('lands'), 30);
  assert.equal(get('removal'), 1);
  assert.equal(get('ramp'), 2);
  assert.equal(get('plan'), 1); // el oso
});
