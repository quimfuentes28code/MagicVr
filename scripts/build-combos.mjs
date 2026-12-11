// Genera public/combos.json: los combos de Magic más jugados (de 2 o 3 cartas)
// según Commander Spellbook (https://commanderspellbook.com), para que el creador
// de mazos sepa qué cartas de tu colección combinan entre sí.
//
// Uso: node scripts/build-combos.mjs [--force]
// Si no hay conexión o la web falla, deja una lista vacía y el build sigue.

import { existsSync, writeFileSync, statSync } from 'node:fs';

const OUT = 'public/combos.json';
const API = 'https://backend.commanderspellbook.com/variants/';
const PAGES = 80; // ×100 combos, de más a menos populares
const HEADERS = { 'User-Agent': 'InvokaAR/1.0 (github.com/quimfuentes28code/MagicVr)', Accept: 'application/json' };

// Resultados más habituales, en español (el resto se queda en inglés)
const RESULT_ES = {
  'Win the game': 'Ganas la partida',
  'Infinite colorless mana': 'Maná incoloro infinito',
  'Infinite mana': 'Maná infinito',
  'Infinite lifegain': 'Vidas infinitas',
  'Infinite lifeloss': 'Pérdida de vidas infinita para tus rivales',
  'Infinite damage': 'Daño infinito',
  'Infinite death triggers': 'Muertes infinitas',
  'Infinite sacrifice triggers': 'Sacrificios infinitos',
  'Infinite creature tokens': 'Fichas de criatura infinitas',
  'Infinite tokens': 'Fichas infinitas',
  'Infinite card draw': 'Robo de cartas infinito',
  'Infinite draw triggers': 'Robos infinitos',
  'Infinite mill': 'Molienda infinita',
  'Infinite turns': 'Turnos infinitos',
  'Infinite combat phases': 'Combates infinitos',
  'Infinite ETB': 'Entradas al campo infinitas',
  'Infinite creature ETB': 'Entradas de criaturas infinitas',
  'Infinite storm count': 'Tormenta infinita',
  'Infinite magecraft triggers': 'Magecraft infinito',
  'Infinite +1/+1 counters': 'Contadores +1/+1 infinitos',
  'Infinite scry': 'Adivinar infinito',
  'Infinite untap': 'Enderezar infinito',
  'Exile your library': 'Exilias tu biblioteca',
  'Lock': 'Bloqueo del rival',
};

if (existsSync(OUT) && !process.argv.includes('--force') && statSync(OUT).size > 100) {
  console.log(`${OUT} ya existe. Usa --force para regenerarlo.`);
  process.exit(0);
}

const out = [];
try {
  let url = `${API}?format=json&limit=100&ordering=-popularity&q=${encodeURIComponent('cards<=3')}`;
  for (let page = 0; page < PAGES && url; page++) {
    let j = null;
    for (let tries = 0; tries < 3 && !j; tries++) {
      const r = await fetch(url, { headers: HEADERS }).catch(() => null);
      if (r && r.ok) j = await r.json();
      else await new Promise((res) => setTimeout(res, 1500 * (tries + 1)));
    }
    if (!j) throw new Error('Commander Spellbook no responde');
    for (const v of j.results || []) {
      // sólo combos de cartas concretas (sin «cualquier criatura que…») y revisados
      if (v.status && v.status !== 'OK') continue;
      if ((v.requires || []).length) continue;
      const cards = (v.uses || []).map((u) => u.card && u.card.oracleId).filter(Boolean);
      if (cards.length < 2 || cards.length !== (v.uses || []).length) continue;
      const result = (v.produces || []).map((p) => p.feature && p.feature.name).filter(Boolean)
        .sort((a, b) => (RESULT_ES[b] ? 1 : 0) - (RESULT_ES[a] ? 1 : 0)).slice(0, 3).map((n) => RESULT_ES[n] || n);
      const l = v.legalities || {};
      out.push({ cards, result, p: v.popularity || 0, cmd: l.commander !== false, modern: !!l.modern, legacy: !!l.legacy });
    }
    url = j.next;
    process.stdout.write(`\rcombos: ${out.length} (página ${page + 1})`);
  }
  console.log('');
} catch (e) {
  console.warn('\nNo se pudieron descargar los combos:', e.message, '(se sigue sin ellos)');
}
// sin repetir el mismo conjunto de cartas
const seen = new Set();
const combos = out.filter((c) => { const k = [...c.cards].sort().join(','); if (seen.has(k)) return false; seen.add(k); return true; });
writeFileSync(OUT, JSON.stringify({ v: 1, source: 'Commander Spellbook', generated: new Date().toISOString().slice(0, 10), combos }));
console.log(`${OUT}: ${combos.length} combos`);
