// Registro de cartas quitadas de la colección física: cada vez que baja el número
// de copias de una carta (o desaparece) se apunta aquí con sus datos, para poder
// recuperarla si se quitó por error (reescaneo, sincronización, un toque sin querer).
// Sin DOM, para poder probarlo.

export const MAX_LOG = 600;

/** Foto de la colección: clave -> copia de la entrada. */
export function snapshot(collection) {
  const m = new Map();
  for (const [k, e] of Object.entries(collection || {})) if (e && e.n > 0) m.set(k, { ...e });
  return m;
}

/** Lo que ha bajado entre la foto anterior y la colección actual: [{ k, e, n, t, why }]. */
export function removals(prev, collection, why = '', t = Date.now()) {
  const out = [];
  for (const [k, old] of prev) {
    const now = collection && collection[k] ? collection[k].n || 0 : 0;
    if (now < old.n) out.push({ k, e: { ...old }, n: old.n - now, t, why });
  }
  return out;
}

/** Añade al registro (lo más nuevo primero) y lo recorta. */
export function appendLog(log, items) {
  return [...items, ...(log || [])].slice(0, MAX_LOG);
}

/** Recupera una línea del registro en la colección (devuelve la colección cambiada). */
export function restore(collection, item) {
  const c = collection[item.k];
  if (c) c.n += item.n;
  else { collection[item.k] = { ...item.e, n: item.n }; delete collection[item.k].foil; }
  return collection;
}
