// Genera public/carddb.json: TODAS las cartas de Magic (una entrada por carta
// distinta, ~37.000) con todo lo necesario para jugar, en inglés y en español.
//
// Fuente: datos masivos de Scryfall (https://scryfall.com/docs/api/bulk-data).
//   - oracle_cards: una versión de cada carta (texto oficial, coste, tipo...)
//   - all_cards: todas las impresiones; de aquí sacamos nombre, tipo, texto e
//     imagen en español.
//
// Uso: node scripts/build-carddb.mjs [--force]
// (detrás de un proxy: NODE_USE_ENV_PROXY=1 node scripts/build-carddb.mjs)

import { createGunzip } from 'node:zlib';
import { Readable } from 'node:stream';
import { createInterface } from 'node:readline';
import { existsSync, writeFileSync, mkdirSync, statSync } from 'node:fs';

const OUT = 'public/carddb.json';
const OUT_TOKENS = 'public/tokendb.json'; // fichas y emblemas (para escanearlas y contarlas)
const HEADERS = { 'User-Agent': 'MagicVR/1.0', Accept: 'application/json' };

if (existsSync(OUT) && existsSync(OUT_TOKENS) && !process.argv.includes('--force')) {
  console.log(`${OUT} ya existe (${(statSync(OUT).size / 1e6).toFixed(1)} MB). Usa --force para regenerarlo.`);
  process.exit(0);
}

async function bulkUrl(type) {
  const res = await fetch('https://api.scryfall.com/bulk-data', { headers: HEADERS });
  const { data } = await res.json();
  const b = data.find((x) => x.type === type);
  return b.jsonl_download_uri;
}

async function* lines(url) {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(res.status + ' ' + url);
  const stream = Readable.fromWeb(res.body).pipe(createGunzip());
  const rl = createInterface({ input: stream, crlfDelay: Infinity });
  for await (const line of rl) {
    const t = line.trim().replace(/,$/, '');
    if (t.startsWith('{')) yield JSON.parse(t);
  }
}

// La imagen se guarda como el id de Scryfall: la URL se reconstruye en la app.
const imgId = (uri) => (uri ? uri.split('/').pop().split('.')[0] : null);
const imageOf = (c) => imgId((c.image_uris || c.card_faces?.[0]?.image_uris || {}).normal);
const SKIP_LAYOUTS = new Set(['token', 'double_faced_token', 'emblem', 'art_series', 'vanguard', 'scheme', 'planar']);
const TOKEN_LAYOUTS = new Set(['token', 'double_faced_token', 'emblem']);

function faceData(f) {
  return {
    n: f.name, m: f.mana_cost || '', t: f.type_line || '', x: f.oracle_text || '',
    p: f.power ?? null, d: f.toughness ?? null, l: f.loyalty ?? null,
    i: imgId(f.image_uris?.normal),
  };
}

console.log('1/2 Descargando el texto oficial de todas las cartas…');
const cards = new Map(); // oracle_id -> registro
const tokens = new Map(); // oracle_id -> registro de ficha
for await (const c of lines(await bulkUrl('oracle_cards'))) {
  if (TOKEN_LAYOUTS.has(c.layout) && c.oracle_id) {
    const front = c.card_faces?.[0] || c;
    const rec = {
      o: c.oracle_id, n: c.name, m: '', v: 0, t: c.type_line ?? front.type_line ?? '', x: c.oracle_text ?? front.oracle_text ?? '',
      p: c.power ?? front.power ?? null, d: c.toughness ?? front.toughness ?? null,
      c: (c.colors || front.colors || []).join(''), i: imageOf(c), s: c.set, tk: 1,
    };
    if (c.card_faces && c.card_faces.length > 1) { rec.f = c.card_faces.map(faceData); rec.y = c.layout; }
    for (const k of ['p', 'd']) if (rec[k] == null) delete rec[k];
    tokens.set(c.oracle_id, rec);
    continue;
  }
  if (SKIP_LAYOUTS.has(c.layout) || !c.oracle_id || c.set_type === 'memorabilia') continue;
  const front = c.card_faces?.[0] || c;
  const rec = {
    o: c.oracle_id,
    n: c.name,
    m: c.mana_cost ?? front.mana_cost ?? '',
    v: c.cmc,
    t: c.type_line ?? front.type_line ?? '',
    x: c.oracle_text ?? front.oracle_text ?? '',
    p: c.power ?? front.power ?? null,
    d: c.toughness ?? front.toughness ?? null,
    l: c.loyalty ?? front.loyalty ?? null,
    c: (c.colors || front.colors || []).join(''),
    ci: (c.color_identity || []).join(''),
    k: c.keywords || [],
    cmd: c.legalities?.commander === 'legal' ? 1 : 0,
    i: imageOf(c),
    s: c.set,
    r: c.rarity?.[0],
  };
  if (c.card_faces && c.card_faces.length > 1) rec.f = c.card_faces.map(faceData);
  if (c.layout && !['normal'].includes(c.layout)) rec.y = c.layout;
  cards.set(c.oracle_id, rec);
}
console.log(`   ${cards.size} cartas.`);

console.log('2/2 Buscando las versiones en español (archivo grande, tarda un poco)…');
let es = 0;
let alias = 0;
for await (const c of lines(await bulkUrl('all_cards'))) {
  if (!c.oracle_id) continue;
  const tok = tokens.get(c.oracle_id);
  if (tok) {
    // nombre en español de la ficha, si hay impresión española
    const name = c.lang === 'es' && (c.printed_name || c.card_faces?.[0]?.printed_name);
    if (name && !tok.en) { tok.en = name; tok.et = c.printed_type_line || c.card_faces?.[0]?.printed_type_line || undefined; }
    continue;
  }
  const rec = cards.get(c.oracle_id);
  if (!rec) continue;
  // Nombres alternativos impresos (p. ej. Final Fantasy o Godzilla: «Battle at the Big
  // Bridge» es Fatal Push). Así el escáner y el buscador también los encuentran.
  for (const fl of [c.flavor_name, ...(c.card_faces || []).map((f) => f.flavor_name)]) {
    if (!fl || fl === rec.n || (rec.a && rec.a.includes(fl))) continue;
    (rec.a ||= []).push(fl);
    alias++;
  }
  if (c.lang !== 'es') continue;
  const front = c.card_faces?.[0] || c;
  const name = c.printed_name || front.printed_name;
  if (!name) continue;
  const scan = /scan/.test(c.image_status || '');
  // Preferimos la impresión española más reciente con escaneo real.
  const better = !rec.en || (scan && !rec.eScan) || (scan === !!rec.eScan && c.released_at > rec.eDate);
  if (!better) continue;
  if (!rec.en) es++;
  rec.en = name; // "en" = nombre en español (printed name)
  rec.et = c.printed_type_line || front.printed_type_line || null;
  rec.ex = c.printed_text || front.printed_text || null;
  rec.eScan = scan;
  rec.eDate = c.released_at;
  if (!/missing|placeholder/.test(c.image_status || '')) rec.ei = imageOf(c);
}
console.log(`   ${es} cartas con nombre en español, ${alias} nombres alternativos.`);

const out = [];
for (const r of cards.values()) {
  delete r.eScan;
  delete r.eDate;
  if (!r.ei) delete r.ei;
  for (const k of ['p', 'd', 'l', 'et', 'ex', 'en']) if (r[k] == null) delete r[k];
  if (!r.k.length) delete r.k;
  if (!r.cmd) delete r.cmd;
  out.push(r);
}
out.sort((a, b) => a.n.localeCompare(b.n));
mkdirSync('public', { recursive: true });
writeFileSync(OUT, JSON.stringify({ v: 1, generated: new Date().toISOString().slice(0, 10), count: out.length, cards: out }));
console.log(`Guardado ${OUT}: ${out.length} cartas, ${(statSync(OUT).size / 1e6).toFixed(1)} MB.`);
const toks = [...tokens.values()].sort((a, b) => a.n.localeCompare(b.n));
writeFileSync(OUT_TOKENS, JSON.stringify({ v: 1, generated: new Date().toISOString().slice(0, 10), count: toks.length, cards: toks }));
console.log(`Guardado ${OUT_TOKENS}: ${toks.length} fichas y emblemas, ${(statSync(OUT_TOKENS).size / 1e6).toFixed(2)} MB.`);
