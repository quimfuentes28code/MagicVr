// Reescaneo de la colección: se vuelven a pasar las cartas por la cámara. Las que ya
// estaban en la biblioteca se «marcan» (no se suman otra vez) y sólo se añaden las
// copias de más. Al terminar se sabe qué cartas de antes no han aparecido.
// Sin DOM, para poder probarlo. Se puede guardar y seguir otro día.

/**
 * base: { clave: { id, n } } (la colección al empezar).
 * Devuelve el estado { base, claimed, added, t }.
 */
export function startRescan(collection) {
  const base = {};
  for (const [k, e] of Object.entries(collection || {})) if (e && e.n > 0) base[k] = { id: e.id, n: e.n };
  return { base, claimed: {}, added: 0, t: Date.now() };
}

/**
 * Una carta escaneada (clave exacta de su edición y su id de carta).
 * Si quedaba alguna copia de antes sin marcar, la marca y devuelve su clave
 * (primero la misma edición; si no, otra edición de la misma carta).
 * Si no, devuelve null: es una copia nueva que hay que añadir.
 */
export function claim(st, key, id) {
  const free = (k) => st.base[k] && (st.claimed[k] || 0) < st.base[k].n;
  let k = free(key) ? key : null;
  if (!k && id) k = Object.keys(st.base).find((x) => st.base[x].id === id && free(x)) || null;
  if (k) st.claimed[k] = (st.claimed[k] || 0) + 1;
  return k;
}

/** Deshace una marca (botón «Deshacer»). */
export function unclaim(st, k) {
  if (st.claimed[k] > 0) st.claimed[k] -= 1;
  if (!st.claimed[k]) delete st.claimed[k];
}

/** Cartas de antes que no han aparecido: [{ key, had, seen, missing }], las que más faltan primero. */
export function missingOf(st, collection = null) {
  const out = [];
  for (const [k, b] of Object.entries(st.base)) {
    // si mientras tanto se ha quitado de la colección, ya no cuenta
    const had = collection ? Math.min(b.n, collection[k] ? collection[k].n : 0) : b.n;
    const seen = Math.min(st.claimed[k] || 0, had);
    if (seen < had) out.push({ key: k, had, seen, missing: had - seen });
  }
  return out.sort((a, b) => b.missing - a.missing);
}

/** Resumen: escaneadas, ya las tenías, nuevas, antes tenías, faltan. */
export function summary(st, collection = null) {
  const already = Object.values(st.claimed).reduce((a, v) => a + v, 0);
  const before = Object.values(st.base).reduce((a, b) => a + b.n, 0);
  const miss = missingOf(st, collection);
  return {
    scanned: already + st.added,
    already,
    added: st.added,
    before,
    missing: miss.reduce((a, x) => a + x.missing, 0),
    missingDistinct: miss.length,
  };
}

/** Quita de la colección las copias que no han aparecido. Devuelve cuántas se han quitado. */
export function removeMissing(st, collection) {
  let n = 0;
  for (const m of missingOf(st, collection)) {
    const e = collection[m.key];
    if (!e) continue;
    e.n -= m.missing;
    n += m.missing;
    if (e.n <= 0) delete collection[m.key];
    else if (e.foil) e.foil = Math.min(e.foil, e.n);
    st.base[m.key].n = Math.max(0, st.base[m.key].n - m.missing);
  }
  return n;
}
