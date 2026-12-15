// Reglas de construcción de un mazo de Commander (reglas oficiales 903.3–903.5):
//  - 100 cartas exactas contando el comandante;
//  - el comandante: una criatura legendaria (o una carta que diga «can be your commander");
//  - una sola copia de cada carta (por nombre), salvo tierras básicas y cartas que
//    digan que puedes tener las que quieras (Relentless Rats, Persistent Petitioners…);
//  - todas las cartas dentro de la identidad de color del comandante (símbolos de maná
//    en el coste y en el texto, regla 903.4);
//  - ninguna carta prohibida en Commander.
// Sin DOM, para poder probarlo.

const BASIC = /^(Basic )?(Snow )?(Basic )?Land\b.*\b(Plains|Island|Swamp|Mountain|Forest|Wastes)\b/;
const isBasic = (c) => /\bBasic\b/.test(c.typeLine || c.type || '') || BASIC.test(c.typeLine || '');
const anyNumber = (c) => /A deck can have any number of cards named|A deck can have up to \w+ cards named/i.test(c.oracle || '');
const identity = (c) => (c.colorIdentity && c.colorIdentity.length ? c.colorIdentity : (c.colors || []));
const nameOf = (c) => c.printedName || c.name;

export function canBeCommander(c) {
  if (!c) return false;
  const t = c.typeLine || c.type || '';
  return (/\bLegendary\b/.test(t) && /\bCreature\b/.test(t)) || /can be your commander/i.test(c.oracle || '');
}

/**
 * cards: las cartas del mazo SIN el comandante (una entrada por copia).
 * Devuelve una lista de problemas en español (vacía si el mazo es legal).
 */
export function commanderDeckIssues(cards, commander) {
  const out = [];
  if (!commander) return ['Falta el comandante: elige una criatura legendaria del mazo como comandante.'];
  if (!canBeCommander(commander)) out.push(`${nameOf(commander)} no puede ser comandante: tiene que ser una criatura legendaria.`);
  if (commander.commanderLegal === false) out.push(`${nameOf(commander)} está prohibida en Commander.`);
  const total = cards.length + 1;
  if (total !== 100) out.push(`El mazo tiene ${total} cartas contando el comandante: en Commander son exactamente 100.`);
  const ident = new Set(identity(commander));
  const count = new Map();
  const offColor = [];
  const banned = [];
  for (const c of cards) {
    if (!c) continue;
    if (!isBasic(c) && !anyNumber(c)) count.set(c.name, (count.get(c.name) || 0) + 1);
    if (c.name === commander.name) count.set(c.name, (count.get(c.name) || 0) + 1);
    if (identity(c).some((x) => !ident.has(x)) && !offColor.includes(nameOf(c))) offColor.push(nameOf(c));
    if (c.commanderLegal === false && !banned.includes(nameOf(c))) banned.push(nameOf(c));
  }
  const dup = [...count.entries()].filter(([, n]) => n > 1).map(([n, k]) => `${n} (×${k})`);
  if (dup.length) out.push(`Sólo se permite una copia de cada carta (salvo tierras básicas). Repetidas: ${dup.slice(0, 8).join(', ')}${dup.length > 8 ? '…' : ''}.`);
  if (offColor.length) out.push(`Fuera de la identidad de color de ${nameOf(commander)} (${[...ident].join('') || 'incolora'}): ${offColor.slice(0, 8).join(', ')}${offColor.length > 8 ? '…' : ''}.`);
  if (banned.length) out.push(`Prohibidas en Commander: ${banned.slice(0, 8).join(', ')}.`);
  return out;
}
