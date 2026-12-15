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
 * Informe estructurado: [{ kind, text, cards: [nombres en inglés] , n? }] para poder
 * arreglar cada problema desde la interfaz. kind: 'nocmd' | 'cmd' | 'pair' | 'size' | 'dup' | 'color' | 'banned'.
 * cards: las cartas del mazo SIN los comandantes (una entrada por copia). partner: el segundo, si lo hay.
 */
export function commanderDeckReport(cards, commander, partner = null) {
  const out = [];
  if (!commander) return [{ kind: 'nocmd', text: 'Falta el comandante: elige una criatura legendaria del mazo como comandante.', cards: [] }];
  const okCmd = (c) => canBeCommander(c) || (partner && isBackground(c) && canPartner(commander, partner));
  for (const c of partner ? [commander, partner] : [commander]) {
    if (!okCmd(c)) out.push({ kind: 'cmd', text: `${nameOf(c)} no puede ser comandante: tiene que ser una criatura legendaria.`, cards: [c.name] });
    if (c.commanderLegal === false) out.push({ kind: 'cmd', text: `${nameOf(c)} está prohibida en Commander.`, cards: [c.name] });
  }
  if (partner && !canPartner(commander, partner)) out.push({ kind: 'pair', text: `${nameOf(commander)} y ${nameOf(partner)} no pueden ir juntos: para tener dos comandantes los dos necesitan Partner (o Partner with el uno del otro, Friends forever, Choose a Background con un Trasfondo, o Doctor's companion con un Doctor).`, cards: [partner.name] });
  const total = cards.length + (partner ? 2 : 1);
  const ident = new Set([...identity(commander), ...(partner ? identity(partner) : [])]);
  const count = new Map();
  const shown = new Map();
  const offColor = [];
  const banned = [];
  for (const c of cards) {
    if (!c) continue;
    shown.set(c.name, nameOf(c));
    if (!isBasic(c) && !anyNumber(c)) count.set(c.name, (count.get(c.name) || 0) + 1);
    if (c.name === commander.name || (partner && c.name === partner.name)) count.set(c.name, (count.get(c.name) || 0) + 1);
    if (identity(c).some((x) => !ident.has(x)) && !offColor.includes(c.name)) offColor.push(c.name);
    if (c.commanderLegal === false && !banned.includes(c.name)) banned.push(c.name);
  }
  const list = (names) => names.slice(0, 8).map((n) => shown.get(n) || n).join(', ') + (names.length > 8 ? '…' : '');
  const dups = [...count.entries()].filter(([, n]) => n > 1);
  if (dups.length) out.push({ kind: 'dup', text: `Sólo se permite una copia de cada carta (salvo tierras básicas). Repetidas: ${dups.slice(0, 8).map(([n, k]) => `${shown.get(n) || n} (×${k})`).join(', ')}${dups.length > 8 ? '…' : ''}.`, cards: dups.map(([n]) => n) });
  if (offColor.length) out.push({ kind: 'color', text: `Fuera de la identidad de color de ${nameOf(commander)}${partner ? ' y ' + nameOf(partner) : ''} (${[...ident].join('') || 'incolora'}): ${list(offColor)}.`, cards: offColor });
  if (banned.length) out.push({ kind: 'banned', text: `Prohibidas en Commander: ${list(banned)}.`, cards: banned });
  const d = Math.abs(total - 100);
  if (total !== 100) out.push({ kind: 'size', n: total - 100, text: `El mazo tiene ${total} cartas contando ${partner ? 'los comandantes' : 'el comandante'}: en Commander son exactamente 100 (${total > 100 ? (d === 1 ? 'sobra 1' : `sobran ${d}`) : (d === 1 ? 'falta 1' : `faltan ${d}`)}).`, cards: [] });
  return out;
}

/** Lo mismo, como lista de frases en español (vacía si el mazo es legal). */
export function commanderDeckIssues(cards, commander, partner = null) {
  return commanderDeckReport(cards, commander, partner).map((x) => x.text);
}
