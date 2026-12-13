// Importar un mazo desde el enlace de una web de mazos (Moxfield, Archidekt,
// MTGGoldfish, TappedOut, Deckstats, MTGTop8, AetherHub, Scryfall).
// Lógica pura: la usan la app (src/deckurl.js) y la función de Supabase
// «deck-import» (index.ts), que hace de intermediario cuando la web no deja que
// la app la lea directamente.
//
// Resultado común: { name, format: 'commander' | '1v1', cards: [{ n, name, cmd }] }
// (sin banquillo ni «maybeboard»).

/** De qué web es el enlace y de dónde se saca la lista. null si no la conocemos. */
export function sourceOf(raw) {
  let u;
  try { u = new URL(String(raw || '').trim()); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const host = u.hostname.replace(/^www\./, '').toLowerCase();
  const path = u.pathname;
  let m;
  if (host === 'moxfield.com' && (m = /^\/decks\/([\w-]+)/.exec(path))) {
    return { site: 'Moxfield', id: m[1], urls: [{ url: `https://api2.moxfield.com/v3/decks/all/${m[1]}`, type: 'json', parse: 'moxfield' }, { url: `https://api.moxfield.com/v2/decks/all/${m[1]}`, type: 'json', parse: 'moxfield' }] };
  }
  if (host === 'archidekt.com' && (m = /^\/(?:api\/)?decks\/(\d+)/.exec(path))) {
    return { site: 'Archidekt', id: m[1], urls: [{ url: `https://archidekt.com/api/decks/${m[1]}/`, type: 'json', parse: 'archidekt' }] };
  }
  if (host === 'mtggoldfish.com' && (m = /^\/deck\/(?:download\/)?(\d+)/.exec(path))) {
    return { site: 'MTGGoldfish', id: m[1], urls: [{ url: `https://www.mtggoldfish.com/deck/download/${m[1]}`, type: 'text', parse: 'text' }] };
  }
  if (host === 'tappedout.net' && (m = /^\/mtg-decks\/([\w-]+)/.exec(path))) {
    return { site: 'TappedOut', id: m[1], urls: [{ url: `https://tappedout.net/mtg-decks/${m[1]}/?fmt=txt`, type: 'text', parse: 'text' }] };
  }
  if (host === 'deckstats.net' && /^\/decks\/\d+\/[\w-]+/.test(path)) {
    return { site: 'Deckstats', id: path, urls: [{ url: `https://deckstats.net${path.replace(/\/$/, '')}/?include_comments=0&export_txt=1`, type: 'text', parse: 'text' }] };
  }
  if (host === 'mtgtop8.com' && u.searchParams.get('d')) {
    const d = u.searchParams.get('d').replace(/\D/g, '');
    return { site: 'MTGTop8', id: d, urls: [{ url: `https://www.mtgtop8.com/mtgo?d=${d}`, type: 'text', parse: 'text' }] };
  }
  if (host === 'aetherhub.com' && (m = /\/Deck\/(?:Public|Details)\/(\d+)/i.exec(path))) {
    return { site: 'AetherHub', id: m[1], urls: [{ url: `https://aetherhub.com/Deck/MtgoDeckExport/${m[1]}`, type: 'text', parse: 'text' }] };
  }
  if (host === 'scryfall.com' && (m = /\/decks\/([0-9a-f-]{36})/.exec(path))) {
    return { site: 'Scryfall', id: m[1], urls: [{ url: `https://api.scryfall.com/decks/${m[1]}/export/text`, type: 'text', parse: 'text' }] };
  }
  return null;
}

/** Hosts a los que se puede pedir la lista (el intermediario sólo acepta estos). */
export const ALLOWED_HOSTS = ['api2.moxfield.com', 'api.moxfield.com', 'archidekt.com', 'www.mtggoldfish.com', 'tappedout.net', 'deckstats.net', 'www.mtgtop8.com', 'aetherhub.com', 'api.scryfall.com'];

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();

/** Lista en texto: «4 Lightning Bolt», «1x Sol Ring (CMM) 410», secciones Commander / Sideboard… */
export function parseText(text) {
  const out = [];
  let section = 'main';
  let sawBlank = false;
  for (let raw of String(text || '').split(/\r?\n/)) {
    raw = raw.trim();
    if (!raw) { if (out.length) sawBlank = true; continue; }
    if (raw.startsWith('//') || raw.startsWith('#')) {
      if (/side/i.test(raw)) section = 'side';
      else if (/command/i.test(raw)) section = 'cmd';
      continue;
    }
    const head = raw.toLowerCase().replace(/[:\s]+$/, '');
    if (/^(deck|mazo|main|mainboard|principal)$/.test(head)) { section = 'main'; continue; }
    if (/^(commander|commanders|comandante)$/.test(head)) { section = 'cmd'; continue; }
    if (/^(sideboard|banquillo|maybeboard|companion|compañero|tokens?)$/.test(head)) { section = 'side'; continue; }
    if (/^sb:\s*/i.test(raw)) continue;
    const m = /^(\d+)\s*x?\s+(.+)$/i.exec(raw);
    if (!m) continue;
    // MTGO/MTGGoldfish: el banquillo va tras una línea en blanco
    if (sawBlank && section === 'main' && out.reduce((a, c) => a + c.n, 0) >= 40) section = 'side';
    let name = m[2].trim();
    const isCmd = /\*cmdr\*/i.test(name) || section === 'cmd';
    name = name.replace(/\*cmdr\*/ig, '').replace(/\s+\*[^*]+\*$/, '').replace(/\s+\([A-Z0-9]{2,6}\)(\s+\S+)?$/i, '').replace(/\s+#\S+$/, '').replace(/\s+\[[^\]]+\]$/, '').trim();
    if (section === 'side' || !name) continue;
    out.push({ n: Math.max(1, Math.min(99, Number(m[1]) || 1)), name: clean(name), cmd: isCmd });
  }
  return out;
}

/** Moxfield (v3 «boards» o v2 «mainboard»). */
export function parseMoxfield(j) {
  if (!j || typeof j !== 'object') return null;
  const cards = [];
  const board = (b, cmd) => {
    if (!b) return;
    const list = b.cards ? Object.values(b.cards) : Object.entries(b).map(([name, v]) => ({ ...v, card: v.card || { name } }));
    for (const x of list) if (x && x.card && x.card.name) cards.push({ n: Number(x.quantity) || 1, name: clean(x.card.name), cmd });
  };
  if (j.boards) { board(j.boards.commanders, true); board(j.boards.mainboard, false); board(j.boards.companions, false); }
  else { board(j.commanders, true); board(j.mainboard, false); }
  const fmt = String(j.format || '').toLowerCase();
  return { name: clean(j.name), format: /commander|edh|brawl/.test(fmt) || cards.some((c) => c.cmd) ? 'commander' : '1v1', cards };
}

/** Archidekt: cartas con categorías («Commander», «Sideboard», «Maybeboard»…). */
export function parseArchidekt(j) {
  if (!j || !Array.isArray(j.cards)) return null;
  const outCats = new Set((j.categories || []).filter((c) => c.includedInDeck === false).map((c) => c.name));
  for (const n of ['Maybeboard', 'Sideboard', 'Considering']) outCats.add(n);
  const cards = [];
  for (const x of j.cards) {
    const cats = x.categories || [];
    if (cats.some((c) => outCats.has(c))) continue;
    const name = x.card && ((x.card.oracleCard && x.card.oracleCard.name) || x.card.name || (x.card.displayName));
    if (!name) continue;
    cards.push({ n: Number(x.quantity) || 1, name: clean(name), cmd: cats.includes('Commander') });
  }
  return { name: clean(j.name), format: j.deckFormat === 3 || cards.some((c) => c.cmd) ? 'commander' : '1v1', cards };
}

/** Convierte la respuesta de una fuente en el resultado común. */
export function parseSource(parse, data, fallbackName = '') {
  let r = null;
  if (parse === 'moxfield') r = parseMoxfield(typeof data === 'string' ? safeJson(data) : data);
  else if (parse === 'archidekt') r = parseArchidekt(typeof data === 'string' ? safeJson(data) : data);
  else {
    const text = String(data || '');
    if (/<html|<!doctype/i.test(text.slice(0, 300))) return null; // nos han devuelto una página, no la lista
    const cards = parseText(text);
    r = { name: fallbackName, format: cards.reduce((a, c) => a + c.n, 0) >= 90 || cards.some((c) => c.cmd) ? 'commander' : '1v1', cards };
  }
  if (!r || !r.cards || !r.cards.length) return null;
  return r;
}
function safeJson(s) { try { return JSON.parse(s); } catch { return null; } }
