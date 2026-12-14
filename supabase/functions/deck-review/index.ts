// Invoka AR · revisión de mazos con IA (gratis para quien usa la app).
//
// La app manda el mazo y las cartas de la colección que podrían entrar; esta
// función se lo pasa a una IA con capa gratuita y devuelve consejos y cambios
// (sólo con cartas de esa colección). Las claves de las IA viven como secretos
// de Supabase, nunca en la app: el jugador no paga ni pone ninguna cuenta.
//
// Secretos (Supabase → Edge Functions → Secrets). Con uno basta; si hay varios,
// se prueban en orden cuando uno agota su cupo gratuito:
//   GROQ_API_KEY        (console.groq.com, gratis sin tarjeta)   GROQ_MODEL opcional
//   GEMINI_API_KEY      (aistudio.google.com, gratis)            GEMINI_MODEL opcional
//   OPENROUTER_API_KEY  (openrouter.ai, modelos «free»)          OPENROUTER_MODEL opcional
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los pone Supabase solo.
// Tabla de límites: supabase/deckreview.sql.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { cleanRequest, buildMessages, parseReply, sanitizeReview, rateDecision, providersFrom, cleanBuildRequest, buildBuildMessages, sanitizeBuild, cleanAskRequest, buildAskMessages, sanitizeAnswer, parseWebAnswer } from './logic.js';

const env = (k: string) => Deno.env.get(k) || '';
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const fail = (error: string, status = 400) => json({ ok: false, error }, status);
const dayAgo = () => new Date(Date.now() - 24 * 3600e3).toISOString();
const clientIp = (h: Headers) => (String(h.get('x-forwarded-for') || '').split(',')[0] || h.get('x-real-ip') || 'desconocida').trim();

async function userId(req: Request): Promise<string | null> {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token || token.startsWith('sb_') || token.split('.').length !== 3) return null;
  try { const { data } = await db.auth.getUser(token); return data.user?.id || null; } catch { return null; }
}

async function allowed(ip: string, user: string | null) {
  const base = () => db.from('deck_reviews').select('id', { count: 'exact', head: true }).gte('created_at', dayAgo());
  const [a, b, c] = await Promise.all([
    base().eq('ip', ip),
    user ? base().eq('user_id', user) : Promise.resolve({ count: 0 }),
    base(),
  ]);
  return rateDecision({ byIp: a.count || 0, byUser: (b as any).count || 0, total: c.count || 0 });
}

async function ask(messages: unknown[], maxTokens = 1800, think = 'low') {
  const providers = providersFrom(env);
  if (!providers.length) throw Object.assign(new Error('Sin IA configurada'), { status: 503 });
  let last: unknown = null;
  const deadline = Date.now() + 110000; // Supabase corta la función hacia los 150 s
  for (const p of providers) {
    const left = deadline - Date.now();
    if (left < 12000) break;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), Math.min(60000, left));
      const r = await fetch(p.url, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { Authorization: 'Bearer ' + p.key, 'Content-Type': 'application/json', 'HTTP-Referer': 'https://github.com/quimfuentes28code/MagicVr', 'X-Title': 'Invoka AR' },
        body: JSON.stringify({ model: p.model, messages, temperature: 0.4, max_tokens: maxTokens, response_format: { type: 'json_object' }, ...(p.extra || {}), ...(p.extra?.reasoning_effort ? { reasoning_effort: think } : {}) }),
      }).finally(() => clearTimeout(timer));
      const raw = await r.text().catch(() => '');
      let j: any = null;
      try { j = JSON.parse(raw); } catch { j = null; }
      if (!r.ok) {
        const msg = j?.error?.message || (Array.isArray(j) ? j[0]?.error?.message : '') || raw.slice(0, 160);
        last = `${p.name} (${p.model}) ${r.status}: ${msg}`; console.warn(last); continue;
      }
      const text = j?.choices?.[0]?.message?.content || '';
      const parsed = parseReply(text);
      if (parsed) return { parsed, provider: p.name };
      last = `${p.name}: respuesta sin JSON`;
    } catch (e) { last = `${p.name}: ${(e as any)?.name === 'AbortError' ? 'tardó demasiado' : e}`; console.warn(last); }
  }
  throw Object.assign(new Error(String(last || 'Sin respuesta')), { detail: String(last || '').slice(0, 300) });
}

// Gemini con búsqueda de Google: la IA consulta internet (guías, EDHREC, artículos) antes
// de responder y devuelve las fuentes. Texto libre (con búsqueda no se puede pedir JSON).
// Necesita una clave de Gemini con facturación activada y el secreto GEMINI_WEB=1.
async function askWeb(system: string, user: string, maxTokens = 2500) {
  const key = env('GEMINI_API_KEY');
  if (!key) throw new Error('sin Gemini');
  const models = env('GEMINI_WEB_MODEL') ? [env('GEMINI_WEB_MODEL')] : ['gemini-flash-latest', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest'];
  const errs: string[] = [];
  let last = '';
  const deadline = Date.now() + 100000;
  for (const model of models) {
    const left = deadline - Date.now();
    if (left < 15000) break;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), Math.min(70000, left));
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST', signal: ctrl.signal,
        headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: user }] }],
          tools: [{ google_search: {} }],
          generationConfig: { temperature: 0.4, maxOutputTokens: maxTokens },
        }),
      }).finally(() => clearTimeout(timer));
      const raw = await r.text().catch(() => '');
      let j: any = null;
      try { j = JSON.parse(raw); } catch { j = null; }
      if (!r.ok) { last = `${model} ${r.status}: ${String(j?.error?.message || raw).slice(0, 110)}`; errs.push(last); console.warn(last); continue; }
      const cand = j?.candidates?.[0];
      const text = (cand?.content?.parts || []).map((x: any) => x.text || '').join('').trim();
      if (!text) { last = `${model}: sin texto (${cand?.finishReason || '?'})`; errs.push(last); continue; }
      const sources = (cand?.groundingMetadata?.groundingChunks || []).map((c: any) => c.web).filter((w: any) => w && w.uri)
        .map((w: any) => ({ title: String(w.title || '').slice(0, 80), url: String(w.uri) })).slice(0, 6);
      const queries = (cand?.groundingMetadata?.webSearchQueries || []).slice(0, 6);
      return { text, sources, queries, provider: 'Gemini + Google' };
    } catch (e) { last = `${model}: ${(e as any)?.name === 'AbortError' ? 'tardó demasiado' : e}`; errs.push(last); console.warn(last); }
  }
  throw Object.assign(new Error(last || 'sin respuesta'), { detail: errs.join(' || ').slice(0, 600) });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return fail('Método no permitido.', 405);
  if (Number(req.headers.get('content-length') || 0) > 200_000) return fail('El mazo es demasiado grande.', 413);
  let body: any;
  try { body = await req.json(); } catch { return fail('Petición no válida.'); }
  const building = body && body.mode === 'build';
  const asking = body && body.mode === 'ask';
  const c = building ? cleanBuildRequest(body) : asking ? cleanAskRequest(body) : cleanRequest(body);
  if (!c.ok) return fail(c.error!);
  const ip = clientIp(req.headers);
  const user = await userId(req);
  try {
    const gate = await allowed(ip, user);
    if (!gate.ok) return fail(gate.reason!, 429);
    await db.from('deck_reviews').insert({ ip, user_id: user });
    if (asking) {
      // pregunta libre sobre la colección: primero consultando internet; si no se puede, sin internet
      const r = c.req as any;
      let webError = '';
      // la búsqueda de Google no entra en la capa gratuita de Gemini: sólo si se activa (GEMINI_WEB=1)
      if (env('GEMINI_WEB') === '1') try {
        const [sys, usr] = buildAskMessages(r, { web: true }).map((m: any) => m.content);
        const w = await askWeb(sys, usr);
        const answer = parseWebAnswer(w.text, r.pool);
        if (answer) return json({ ok: true, answer: { ...answer, sources: w.sources, queries: w.queries, web: true }, provider: w.provider });
        webError = 'respuesta vacía';
      } catch (e) { webError = String((e as any)?.detail || (e as any)?.message || e).slice(0, 600); console.warn('sin búsqueda web:', webError); }
      const { parsed, provider } = await ask(buildAskMessages(r), 6000, 'medium'); // pensando más, como en el chat de Gemini
      const answer = sanitizeAnswer(parsed, r.pool);
      if (!answer) return fail('La IA no ha dado una respuesta válida. Prueba otra vez.', 502);
      return json({ ok: true, answer: { ...answer, web: false }, provider, webError });
    }
    if (building) {
      // crear el mazo: la IA elige las cartas que no son tierra
      const r = c.req as any;
      const { parsed, provider } = await ask(buildBuildMessages(r), 4000);
      const build = sanitizeBuild(parsed, r.pool, r.spells);
      if (!build) return fail('La IA no ha dado un mazo válido. Prueba otra vez.', 502);
      return json({ ok: true, build, provider });
    }
    const { parsed, provider } = await ask(buildMessages(c.req!));
    const review = sanitizeReview(parsed, c.req!.deck.map((x) => x.name), c.req!.pool.map((x) => x.name));
    if (!review) return fail('La IA no ha dado una respuesta válida. Prueba otra vez.', 502);
    return json({ ok: true, review, provider });
  } catch (e: any) {
    console.error(e);
    if (e?.status === 503) return fail('La revisión con IA no está configurada.', 503);
    return json({ ok: false, error: 'Las IA gratuitas están saturadas ahora mismo. Prueba en un rato.', detail: e?.detail || null }, 502);
  }
});
