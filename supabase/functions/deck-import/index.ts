// Invoka AR · traer un mazo desde el enlace de una web de mazos.
// Hace de intermediario para las webs que no dejan que la app las lea
// directamente (CORS). Sólo pide a las webs de mazos conocidas.
// Despliegue: supabase functions deploy deck-import (no necesita secretos).

import { sourceOf, parseSource, ALLOWED_HOSTS } from './logic.js';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, error: 'Método no permitido.' }, 405);
  let body: any;
  try { body = await req.json(); } catch { return json({ ok: false, error: 'Petición no válida.' }, 400); }
  const src = sourceOf(body?.url);
  if (!src) return json({ ok: false, error: 'Enlace no reconocido.' }, 400);
  for (const s of src.urls) {
    if (!ALLOWED_HOSTS.includes(new URL(s.url).hostname)) continue;
    try {
      const r = await fetch(s.url, { headers: { 'User-Agent': 'Mozilla/5.0 (InvokaAR deck import)', Accept: s.type === 'json' ? 'application/json' : 'text/plain,*/*' }, redirect: 'follow' });
      if (!r.ok) continue;
      const data = s.type === 'json' ? await r.json() : await r.text();
      const deck = parseSource(s.parse, data);
      if (deck) return json({ ok: true, deck: { ...deck, cards: deck.cards.slice(0, 250) } });
    } catch (e) { console.warn(s.url, e); }
  }
  return json({ ok: false, error: `${src.site} no ha devuelto el mazo.` }, 502);
});
