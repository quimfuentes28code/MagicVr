// Traer un mazo desde el enlace de una web de mazos. Prueba, en orden:
//   1. en el móvil (APK), la petición nativa (no tiene las limitaciones del navegador);
//   2. leerlo directamente desde la app (algunas webs lo permiten);
//   3. la función «deck-import» de Supabase, que lo lee desde el servidor.
// Si nada funciona, se explica cómo copiar la lista en texto.

import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { sourceOf, parseSource } from '../supabase/functions/deck-import/logic.js';

export { sourceOf };

async function getNative(url, type) {
  if (!Capacitor.isNativePlatform || !Capacitor.isNativePlatform()) return null;
  const r = await CapacitorHttp.get({ url, headers: { Accept: type === 'json' ? 'application/json' : 'text/plain,*/*' }, responseType: type === 'json' ? 'json' : 'text' });
  return r.status >= 200 && r.status < 300 ? r.data : null;
}
async function getDirect(url, type) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 12000);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { Accept: type === 'json' ? 'application/json' : 'text/plain,*/*' } });
    if (!r.ok) return null;
    return type === 'json' ? await r.json() : await r.text();
  } finally { clearTimeout(t); }
}
// Último recurso si el servidor propio aún no está desplegado: intermediarios públicos
// gratuitos (sólo ven el enlace público del mazo). Pueden fallar o desaparecer.
const PUBLIC_PROXIES = [
  (u) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`,
  (u) => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(u)}`,
  (u) => `https://corsproxy.io/?url=${encodeURIComponent(u)}`,
];
async function viaPublic(url, type) {
  for (const p of PUBLIC_PROXIES) {
    try { const d = await getDirect(p(url), type); if (d != null) return d; } catch { /* siguiente */ }
  }
  return null;
}
async function viaServer(link) {
  if (!SUPABASE_URL || !SUPABASE_KEY) return null;
  const r = await fetch(`${SUPABASE_URL}/functions/v1/deck-import`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY }, body: JSON.stringify({ url: link }) });
  const j = await r.json().catch(() => null);
  return j && j.ok ? j.deck : null;
}

/** { name, format, cards: [{ n, name, cmd }], site } o lanza un error con la explicación. */
export async function deckFromUrl(link) {
  const src = sourceOf(link);
  if (!src) throw new Error('No reconozco ese enlace. Funciona con Moxfield, Archidekt, MTGGoldfish, TappedOut, Deckstats, MTGTop8, AetherHub y Scryfall.');
  for (const s of src.urls) {
    for (const get of [getNative, getDirect]) {
      try {
        const data = await get(s.url, s.type);
        const deck = data != null ? parseSource(s.parse, data) : null;
        if (deck) return { ...deck, site: src.site };
      } catch { /* la web no lo deja leer desde aquí: probamos otra forma */ }
    }
  }
  try { const deck = await viaServer(link); if (deck && deck.cards && deck.cards.length) return { ...deck, site: src.site }; } catch { /* */ }
  for (const s of src.urls) {
    try {
      const data = await viaPublic(s.url, s.type);
      const deck = data != null ? parseSource(s.parse, data) : null;
      if (deck) return { ...deck, site: src.site };
    } catch { /* */ }
  }
  throw new Error(`${src.site} no deja leer el mazo desde la app ahora mismo. Abre el enlace, usa «Exportar» → texto, cópialo y pégalo abajo.`);
}
