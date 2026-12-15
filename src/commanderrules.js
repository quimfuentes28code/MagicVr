// Reglas de construcción de un mazo de Commander (reglas oficiales 903.3–903.5):
//  - 100 cartas exactas contando el comandante;
//  - el comandante: una criatura legendaria (o una carta que diga «can be your commander");
//  - una sola copia de cada carta (por nombre), salvo tierras básicas y cartas que
//    digan que puedes tener las que quieras (Relentless Rats, Persistent Petitioners…);
//  - todas las cartas dentro de la identidad de color del comandante (símbolos de maná
//    en el coste y en el texto, regla 903.4);
//  - ninguna carta prohibida en Commander.
//  - dos comandantes (702.124): «Partner», «Partner with X» (con esa carta concreta),
//    «Partner—[texto]» (con otra del mismo texto), «Friends forever», «Choose a Background»
//    + un Trasfondo legendario y «Doctor's companion» + un Doctor Time Lord. La identidad
//    de color es la unión de los dos y el mazo sigue siendo de 100 cartas contando ambos.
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

const lines = (c) => (c.oracle || '').split(/\n|\s\/\/\s/).map((l) => l.replace(/\s*\(.*?\)\s*$/, '').trim());
const typeOf = (c) => c.typeLine || c.type || '';
const plainPartner = (c) => lines(c).some((l) => /^Partner$/i.test(l) || /^(.*,\s*)?partner(,.*)?$/i.test(l) && !/partner with/i.test(l));
const partnerWith = (c) => lines(c).map((l) => l.match(/^Partner with (.+)$/i)?.[1]).filter(Boolean);
const partnerGroup = (c) => lines(c).map((l) => l.match(/^Partner\s*[—–-]\s*(.+)$/i)?.[1]?.toLowerCase()).filter(Boolean);
const has = (c, re) => lines(c).some((l) => re.test(l));
const isBackground = (c) => /\bLegendary\b/.test(typeOf(c)) && /\bEnchantment\b/.test(typeOf(c)) && /\bBackground\b/.test(typeOf(c));
const isDoctor = (c) => /\bLegendary\b/.test(typeOf(c)) && /\bCreature\b/.test(typeOf(c)) && /\bTime Lord\b/.test(typeOf(c)) && /\bDoctor\b/.test(typeOf(c));
const sameName = (n, c) => n.toLowerCase() === (c.name || '').toLowerCase() || n.toLowerCase() === (c.name || '').split(' // ')[0].toLowerCase();

/** ¿Puede esta carta ir con otra como segundo comandante? (tiene alguna forma de Partner) */
export function hasPartnerAbility(c) {
  if (!c) return false;
  return plainPartner(c) || partnerWith(c).length > 0 || partnerGroup(c).length > 0
    || has(c, /^Friends forever$/i) || has(c, /^Choose a Background$/i) || has(c, /^Doctor's companion$/i)
    || isBackground(c) || isDoctor(c);
}

/** ¿Pueden a y b ser los dos comandantes del mismo mazo? (regla 702.124) */
export function canPartner(a, b) {
  if (!a || !b || a.name === b.name) return false;
  if (plainPartner(a) && plainPartner(b)) return true;
  if (partnerWith(a).some((n) => sameName(n, b)) && partnerWith(b).some((n) => sameName(n, a))) return true;
  const ga = partnerGroup(a);
  if (ga.length && partnerGroup(b).some((g) => ga.includes(g))) return true;
  if (has(a, /^Friends forever$/i) && has(b, /^Friends forever$/i)) return true;
  const bg = (x, y) => has(x, /^Choose a Background$/i) && canBeCommander(x) && isBackground(y);
  if (bg(a, b) || bg(b, a)) return true;
  const doc = (x, y) => has(x, /^Doctor's companion$/i) && canBeCommander(x) && isDoctor(y);
  return doc(a, b) || doc(b, a);
}

/**
 * cards: las cartas del mazo SIN los comandantes (una entrada por copia).
 * partner: el segundo comandante, si lo hay.
 * Devuelve una lista de problemas en español (vacía si el mazo es legal).
 */
export function commanderDeckIssues(cards, commander, partner = null) {
  const out = [];
  if (!commander) return ['Falta el comandante: elige una criatura legendaria del mazo como comandante.'];
  const okCmd = (c) => canBeCommander(c) || (partner && isBackground(c) && canPartner(commander, partner));
  for (const c of partner ? [commander, partner] : [commander]) {
    if (!okCmd(c)) out.push(`${nameOf(c)} no puede ser comandante: tiene que ser una criatura legendaria.`);
    if (c.commanderLegal === false) out.push(`${nameOf(c)} está prohibida en Commander.`);
  }
  if (partner && !canPartner(commander, partner)) out.push(`${nameOf(commander)} y ${nameOf(partner)} no pueden ir juntos: para tener dos comandantes los dos necesitan Partner (o Partner with el uno del otro, Friends forever, Choose a Background con un Trasfondo, o Doctor's companion con un Doctor).`);
  const total = cards.length + (partner ? 2 : 1);
  if (total !== 100) out.push(`El mazo tiene ${total} cartas contando ${partner ? 'los comandantes' : 'el comandante'}: en Commander son exactamente 100.`);
  const ident = new Set([...identity(commander), ...(partner ? identity(partner) : [])]);
  const count = new Map();
  const offColor = [];
  const banned = [];
  for (const c of cards) {
    if (!c) continue;
    if (!isBasic(c) && !anyNumber(c)) count.set(c.name, (count.get(c.name) || 0) + 1);
    if (c.name === commander.name || (partner && c.name === partner.name)) count.set(c.name, (count.get(c.name) || 0) + 1);
    if (identity(c).some((x) => !ident.has(x)) && !offColor.includes(nameOf(c))) offColor.push(nameOf(c));
    if (c.commanderLegal === false && !banned.includes(nameOf(c))) banned.push(nameOf(c));
  }
  const dup = [...count.entries()].filter(([, n]) => n > 1).map(([n, k]) => `${n} (×${k})`);
  if (dup.length) out.push(`Sólo se permite una copia de cada carta (salvo tierras básicas). Repetidas: ${dup.slice(0, 8).join(', ')}${dup.length > 8 ? '…' : ''}.`);
  if (offColor.length) out.push(`Fuera de la identidad de color de ${nameOf(commander)}${partner ? ' y ' + nameOf(partner) : ''} (${[...ident].join('') || 'incolora'}): ${offColor.slice(0, 8).join(', ')}${offColor.length > 8 ? '…' : ''}.`);
  if (banned.length) out.push(`Prohibidas en Commander: ${banned.slice(0, 8).join(', ')}.`);
  return out;
}
