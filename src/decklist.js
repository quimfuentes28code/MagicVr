// Funciones puras de la biblioteca (sin pantalla): listas de mazo, lo que falta
// y la biblioteca de juego para probar manos. Las usa src/ui/libextra.js y los tests.

/** Cartas del mazo que no tienes (o no tienes suficientes copias) en la colección. */
export function missingOf(deck, collection) {
  const owned = new Map();
  for (const e of Object.values(collection)) owned.set(e.id, (owned.get(e.id) || 0) + e.n);
  const need = new Map();
  for (const [k, e] of Object.entries(deck.cards)) {
    if (/Basic Land/.test(e.type)) continue; // las básicas no se cuentan: las tiene todo el mundo
    const cur = need.get(e.id) || { k, e, n: 0 };
    cur.n += e.n;
    need.set(e.id, cur);
  }
  return [...need.values()].map((x) => ({ ...x, miss: Math.max(0, x.n - (owned.get(x.e.id) || 0)) })).filter((x) => x.miss > 0);
}

export function shuffle(a, rnd = Math.random) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** Biblioteca de juego: una entrada por copia (sin el comandante). */
export function libraryOf(deck) {
  const out = [];
  for (const [k, e] of Object.entries(deck.cards)) {
    if (k === deck.commander || (deck.commander && k === deck.partner)) continue;
    for (let i = 0; i < e.n; i++) out.push({ k, e });
  }
  return out;
}

/** Lee una lista de mazo: «4 Lightning Bolt», «1x Sol Ring (CMM) 410», «Commander», «Sideboard»… */
export function parseDeckList(text) {
  const out = [];
  let section = 'main';
  for (let raw of String(text || '').split(/\r?\n/)) {
    raw = raw.trim();
    if (!raw || raw.startsWith('//') || raw.startsWith('#')) continue;
    const head = raw.toLowerCase().replace(/[:\s]+$/, '');
    if (/^(deck|mazo|main|mainboard|principal)$/.test(head)) { section = 'main'; continue; }
    if (/^(commander|comandante)$/.test(head)) { section = 'cmd'; continue; }
    if (/^(sideboard|banquillo|maybeboard|companion|compañero)$/.test(head)) { section = 'side'; continue; }
    const m = /^(\d+)\s*x?\s+(.+)$/i.exec(raw) || /^()(.+)$/.exec(raw);
    let name = m[2].trim();
    const isCmd = /\*cmdr\*/i.test(name) || section === 'cmd';
    name = name.replace(/\*cmdr\*/ig, '').replace(/\s+\*[^*]+\*$/, '').replace(/\s+\([A-Z0-9]{2,6}\)(\s+\S+)?$/i, '').replace(/\s+#\S+$/, '').trim();
    if (section === 'side' || !name) continue;
    out.push({ n: Math.max(1, Math.min(99, Number(m[1]) || 1)), name, cmd: isCmd });
  }
  return out;
}


/**
 * Cartas de la colección que quedan libres: a lo que tienes se le restan las
 * copias que ya usan tus otros mazos (las tierras básicas no cuentan: siempre hay).
 * pool: [{ card, owned, entry }] · decks: los mazos guardados · ignoreId: el mazo que
 * se está editando (sus cartas siguen disponibles para él).
 * Devuelve { pool, reserved } (reserved: copias apartadas en otros mazos).
 */
export function freePool(pool, decks, ignoreId = null) {
  const used = new Map();
  for (const d of decks || []) {
    if (d.id === ignoreId) continue;
    for (const e of Object.values(d.cards || {})) {
      if (/Basic Land/.test(e.type || '')) continue;
      used.set(e.id, (used.get(e.id) || 0) + (e.n || 0));
    }
  }
  let reserved = 0;
  const out = [];
  for (const x of pool) {
    const u = used.get(x.card.id) || 0;
    const left = x.owned - u;
    reserved += Math.min(u, x.owned);
    if (left > 0) out.push(u ? { ...x, owned: left } : x);
  }
  return { pool: out, reserved };
}
