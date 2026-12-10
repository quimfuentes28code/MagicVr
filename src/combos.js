// Combos conocidos de Magic (public/combos.json, sacado de Commander Spellbook al
// compilar la app con scripts/build-combos.mjs). Se cargan una vez y se pasan al
// creador de mazos para que priorice las cartas de tu colección que combinan.

import { setCombos } from './deckbuilder.js';

let loading = null;
let count = 0;

export function loadCombos() {
  if (loading) return loading;
  loading = fetch(new URL('./combos.json', document.baseURI).href)
    .then((r) => (r.ok ? r.json() : { combos: [] }))
    .then((j) => { const list = j.combos || []; count = list.length; setCombos(list); return list; })
    .catch(() => { setCombos([]); return []; });
  return loading;
}

export const combosCount = () => count;
