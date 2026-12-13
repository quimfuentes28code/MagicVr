import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPack, poolByRarity, payPacks, packCost, pickSets, highlights, slimCard, PACK_PRICE, BUNDLE, PACK_SIZE } from '../src/boosters.js';

const mk = (r, n) => Array.from({ length: n }, (_, i) => ({ id: `${r}${i}`, name: `${r} ${i}`, rarity: r, image: 'x' }));
const pool = poolByRarity([...mk('common', 80), ...mk('uncommon', 60), ...mk('rare', 40), ...mk('mythic', 15)]);
function seeded(s) { return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

test('un sobre trae 13 cartas: 7 comunes, 3 infrecuentes, una rara al final y una foil', () => {
  const p = openPack(pool, seeded(7));
  assert.equal(p.length, PACK_SIZE);
  assert.deepEqual(p.slice(0, 7).map((c) => c.rarity), Array(7).fill('common'));
  assert.deepEqual(p.slice(7, 10).map((c) => c.rarity), Array(3).fill('uncommon'));
  assert.ok(['rare', 'mythic'].includes(p[12].rarity));
  assert.equal(p.filter((c) => c.foil).length, 1);
  assert.equal(new Set(p.map((c) => c.id)).size, p.length, 'sin repetidas');
});

test('las míticas salen más o menos 1 de cada 8 sobres', () => {
  const rng = seeded(42);
  let m = 0;
  for (let i = 0; i < 4000; i++) if (openPack(pool, rng)[12].rarity === 'mythic') m++;
  assert.ok(m > 380 && m < 640, `míticas: ${m}`);
});

test('sin infrecuentes en la edición, usa la rareza más cercana', () => {
  const small = poolByRarity([...mk('common', 5), ...mk('rare', 2)]);
  const p = openPack(small, seeded(3));
  assert.equal(p.length, PACK_SIZE);
  assert.ok(p.every((c) => c));
});

test('rarezas especiales cuentan como míticas', () => {
  assert.equal(poolByRarity([{ id: 'a', rarity: 'special' }]).mythic.length, 1);
});

test('cobrar sobres', () => {
  assert.equal(packCost(1), PACK_PRICE);
  assert.equal(packCost(BUNDLE.n), BUNDLE.price);
  assert.equal(payPacks({ gold: 150 }, 1), null);
  assert.equal(payPacks({ gold: 1000 }, 1).gold, 1000 - PACK_PRICE);
  assert.equal(payPacks({ gold: 1000 }, 3).gold, 1000 - BUNDLE.price);
});

test('ediciones a la venta: grandes, de papel, publicadas y de la más nueva a la más vieja', () => {
  const sets = [
    { code: 'old', name: 'Old', set_type: 'expansion', released_at: '2020-01-01', card_count: 250 },
    { code: 'new', name: 'New', set_type: 'expansion', released_at: '2026-06-01', card_count: 280 },
    { code: 'fut', name: 'Future', set_type: 'expansion', released_at: '2027-01-01', card_count: 280 },
    { code: 'cmd', name: 'Cmd', set_type: 'commander', released_at: '2026-01-01', card_count: 300 },
    { code: 'arn', name: 'Digital', set_type: 'expansion', released_at: '2026-01-01', card_count: 300, digital: true },
    { code: 'm26', name: 'Core', set_type: 'core', released_at: '2025-07-01', card_count: 300 },
  ];
  assert.deepEqual(pickSets(sets, '2026-12-13').map((s) => s.code), ['new', 'm26', 'old']);
});

test('lo destacado: míticas, raras y foils primero', () => {
  const best = highlights([{ rarity: 'common' }, { rarity: 'rare' }, { rarity: 'common', foil: true }, { rarity: 'mythic' }]);
  assert.deepEqual(best.map((c) => c.rarity), ['mythic', 'rare', 'common']);
});

test('carta de Scryfall en español, de doble cara y sin el ?parámetro de la imagen', () => {
  const c = slimCard({ oracle_id: 'o1', name: 'Front // Back', printed_name: 'Delante', rarity: 'rare', type_line: 'Legendary Creature — Elf', cmc: 3,
    card_faces: [{ image_uris: { normal: 'https://cards.scryfall.io/normal/front/a.jpg?123', art_crop: 'https://cards.scryfall.io/art_crop/front/a.jpg?1' } }] });
  assert.equal(c.image, 'https://cards.scryfall.io/normal/front/a.jpg');
  assert.equal(c.printedName, 'Delante');
  assert.ok(c.isLegendary && c.isCreature);
});
