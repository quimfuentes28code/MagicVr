// Preguntas generales para el asistente (sin conexión salvo los precios):
// tu colección (valor, precios, cartas concretas, mazos), qué hace una carta y
// reglas del juego. Si no es una de estas preguntas devuelve null y el chat
// sigue con lo de montar mazos.

import { normalize, parseColors, numbersToDigits, COLOR_ES } from './deckchat.js';
import { typeEs } from './translate.js';

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const nameOf = (c) => c.printedName || c.name;
const eur = (v) => v.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const colorsText = (cs) => cs.map((c) => COLOR_ES[c]).join(cs.length > 2 ? ', ' : ' y ');

// ------------------------------------------------------------------ reglas
// [palabras clave (normalizadas), respuesta]. Respuestas cortas y fieles a las reglas.
export const RULES = [
  [['vuela', 'volar', 'voladora', 'voladores', 'flying'], 'Vuela: la criatura sólo puede ser bloqueada por criaturas que vuelan o tienen alcance. Ella sí puede bloquear a criaturas sin vuela.'],
  [['alcance', 'reach'], 'Alcance: la criatura puede bloquear a criaturas que vuelan (pero no vuela ella).'],
  [['prisa', 'haste'], 'Prisa: la criatura puede atacar y usar habilidades con el símbolo de girar ({T}) el mismo turno en que entra al campo de batalla (no sufre el «mareo de invocación»).'],
  [['vigilancia', 'vigilance'], 'Vigilancia: atacar no hace que la criatura se gire, así que puede atacar y después bloquear en el turno del rival.'],
  [['arrollar', 'arrolla', 'trample'], 'Arrollar: si la bloquean, la criatura asigna a los bloqueadores el daño letal justo y el daño que sobra pasa al jugador (o planeswalker) atacado.'],
  [['toque mortal', 'deathtouch'], 'Toque mortal: cualquier cantidad de daño que haga esta criatura a otra criatura basta para destruirla.'],
  [['vinculo vital', 'lifelink'], 'Vínculo vital: el daño que hace esta fuente también te hace ganar esa misma cantidad de vidas.'],
  [['dana primero', 'danar primero', 'first strike'], 'Daña primero: en combate hace su daño antes que las criaturas sin esta habilidad, en un paso de daño aparte. Si mata a su rival, no recibe daño de vuelta.'],
  [['doble dano', 'double strike'], 'Doble daño: la criatura hace daño de combate dos veces, en el paso de «daña primero» y en el normal.'],
  [['amenaza', 'menace'], 'Amenaza: la criatura no puede ser bloqueada salvo por dos o más criaturas.'],
  [['defensor', 'defender'], 'Defensor: la criatura no puede atacar (sí bloquear).'],
  [['destello', 'flash'], 'Destello: puedes lanzar la carta en cualquier momento en que podrías lanzar un instantáneo (también en el turno del rival).'],
  [['antimaleficio', 'hexproof'], 'Antimaleficio: el permanente no puede ser objetivo de hechizos ni habilidades que controlen tus rivales (tú sí puedes elegirlo).'],
  [['velo', 'shroud'], 'Velo: el permanente no puede ser objetivo de ningún hechizo ni habilidad, tampoco de los tuyos.'],
  [['indestructible'], 'Indestructible: no lo destruyen el daño letal ni los efectos que dicen «destruye». Sí puede morir por tener resistencia 0, ser exiliado o sacrificado.'],
  [['proteccion', 'protection'], 'Protección contra X: no se le puede hacer daño, encantar/equipar, bloquear ni hacer objetivo por nada que sea X (DEBE: Daño, Encantar/Equipar, Bloquear, Objetivo).'],
  [['resguardo', 'ward'], 'Resguardo N: cuando el permanente es objetivo de un hechizo o habilidad de un rival, se contrarresta salvo que ese rival pague N.'],
  [['infectar', 'infect'], 'Infectar: hace daño a las criaturas en forma de contadores −1/−1 y a los jugadores en forma de contadores de veneno (con 10 de veneno se pierde).'],
  [['toxico', 'toxic'], 'Tóxico N: además de su daño normal, cuando hace daño de combate a un jugador, ese jugador recibe N contadores de veneno.'],
  [['veneno', 'contadores de veneno', 'poison'], 'Veneno: un jugador con 10 o más contadores de veneno pierde la partida.'],
  [['persistir', 'persist'], 'Persistir: cuando muere, si no tenía contadores −1/−1, vuelve al campo de batalla con un contador −1/−1.'],
  [['sin remordimientos', 'undying', 'inmortal'], 'Inmortal (undying): cuando muere, si no tenía contadores +1/+1, vuelve al campo con un contador +1/+1.'],
  [['retrospectiva', 'flashback'], 'Retrospectiva: puedes lanzar la carta desde tu cementerio pagando su coste de retrospectiva; después se exilia.'],
  [['ciclo', 'ciclar', 'cycling'], 'Ciclo: pagas el coste de ciclo y descartas la carta para robar otra.'],
  [['estimulo', 'kicker'], 'Estímulo (kicker): un coste adicional opcional al lanzar el hechizo; si lo pagas, el hechizo hace algo más.'],
  [['convocar', 'convoke'], 'Convocar: puedes girar tus criaturas al lanzar el hechizo; cada una paga {1} o un maná de su color.'],
  [['equipar', 'equipo', 'equipment'], 'Equipar: pagas el coste para unir el equipo a una criatura tuya (sólo como un conjuro). Si la criatura deja el campo, el equipo se queda sin unir.'],
  [['aura', 'auras', 'encantar'], 'Aura: encantamiento que se lanza sobre un objetivo (normalmente una criatura) y se queda unido a él. Si el objetivo desaparece, el aura va al cementerio.'],
  [['ficha', 'fichas', 'token', 'tokens'], 'Fichas: permanentes creados por efectos (no son cartas). Si salen del campo de batalla dejan de existir.'],
  [['sacrificar', 'sacrifica', 'sacrificio'], 'Sacrificar: mover un permanente tuyo del campo de batalla a tu cementerio. No es destruir: lo indestructible también se puede sacrificar.'],
  [['exiliar', 'exilio', 'exiliada'], 'Exilio: zona fuera del juego. Las cartas exiliadas normalmente no vuelven.'],
  [['cementerio'], 'Cementerio: la pila de descartes de cada jugador. Ahí van los hechizos resueltos y los permanentes destruidos o sacrificados.'],
  [['biblioteca'], 'Biblioteca: tu mazo durante la partida. Si tienes que robar de una biblioteca vacía, pierdes la partida.'],
  [['pila', 'stack'], 'La pila: los hechizos y habilidades esperan ahí a resolverse. Se resuelve de arriba abajo: lo último que se lanzó, primero.'],
  [['prioridad'], 'Prioridad: el derecho a lanzar hechizos o activar habilidades. Cuando los dos jugadores pasan seguidos con la pila vacía, se pasa al siguiente paso.'],
  [['contrarrestar', 'contrahechizo', 'contrahechizos', 'counter'], 'Contrarrestar: cancelar un hechizo que está en la pila; se va al cementerio sin hacer efecto.'],
  [['instantaneo', 'instantaneos', 'instant'], 'Instantáneo: hechizo que se puede lanzar en cualquier momento en que tengas prioridad, también en el turno del rival.'],
  [['conjuro', 'conjuros', 'sorcery'], 'Conjuro: hechizo que sólo se lanza en tu fase principal y con la pila vacía.'],
  [['planeswalker', 'planeswalkers', 'lealtad'], 'Planeswalker: entra con contadores de lealtad; una vez por turno, como un conjuro, puedes activar una habilidad de lealtad. Se le puede atacar y muere si se queda sin lealtad.'],
  [['leyenda', 'legendaria', 'legendario', 'regla de leyendas'], 'Regla de leyendas: si controlas dos permanentes legendarios con el mismo nombre, eliges uno y el otro va al cementerio.'],
  [['mareo de invocacion', 'mareo'], 'Mareo de invocación: una criatura no puede atacar ni usar habilidades de {T} hasta que la controles desde el principio de tu turno (salvo que tenga prisa).'],
  [['girar', 'enderezar', 'girada', 'tap'], 'Girar: poner la carta de lado para usarla (atacar, sacar maná…). Al principio de tu turno, en el paso de enderezar, se enderezan todas tus cartas.'],
  [['fases', 'fases del turno', 'turno'], 'Fases del turno: 1) Inicial (enderezar, mantenimiento, robar). 2) Principal 1. 3) Combate (inicio, atacantes, bloqueadores, daño, final). 4) Principal 2. 5) Final (paso final y limpieza).'],
  [['combate', 'atacar', 'ataque', 'bloquear', 'bloqueo', 'bloqueadores'], 'Combate: eliges qué criaturas atacan (se giran), el rival decide qué criaturas bloquean y luego cada una hace daño igual a su fuerza. Las no bloqueadas dañan al jugador.'],
  [['mulligan'], 'Mulligan (regla de Londres): si no te gusta tu mano inicial, barajas y robas 7 de nuevo; luego pones tantas cartas al fondo como mulligans hayas hecho. En Commander el primero es gratis.'],
  [['mano maxima', 'tamano maximo de mano', 'cartas en la mano'], 'Mano máxima: al final de tu turno, si tienes más de 7 cartas en la mano, descartas hasta quedarte con 7.'],
  [['tierra por turno', 'tierras por turno', 'jugar tierras'], 'Tierras: puedes jugar una sola tierra por turno, en tu fase principal y con la pila vacía. Jugarla no usa la pila.'],
  [['mana', 'colores de mana'], 'Maná: la energía para lanzar hechizos. Hay cinco colores: blanco {W}, azul {U}, negro {B}, rojo {R} y verde {G}, además del incoloro {C}. Normalmente sale de girar tierras.'],
  [['valor de mana', 'coste de mana convertido', 'cmc', 'coste total'], 'Valor de maná: la suma de todo el coste de maná de la carta (los símbolos de color cuentan 1 cada uno; X vale 0 fuera de la pila).'],
  [['vidas', 'vida inicial', 'puntos de vida'], 'Vidas: en duelo se empieza con 20 y en Commander con 40. Llegar a 0 o menos hace perder la partida.'],
  [['dano de comandante', 'dano del comandante'], 'Daño de comandante: si un mismo comandante te hace 21 o más daño de combate en total durante la partida, pierdes.'],
  [['commander', 'comandante', 'edh'], 'Commander: mazo de 100 cartas exactas (incluido el comandante), sin repetir ninguna salvo tierras básicas. Todas las cartas deben estar dentro de la identidad de color del comandante. Se empieza con 40 vidas y el comandante espera en la zona de mando (cuesta {2} más cada vez que vuelve allí).'],
  [['identidad de color'], 'Identidad de color: los colores de los símbolos de maná que aparecen en el coste y en el texto de reglas de la carta. En Commander, cada carta del mazo debe encajar en la del comandante.'],
  [['zona de mando'], 'Zona de mando: donde empieza tu comandante. Puedes lanzarlo desde ahí; cada vez que lo lanzas desde ahí cuesta {2} más que la anterior.'],
  [['duelo', '1v1', 'construido', 'cuantas copias', 'copias maximas', '4 copias'], 'Duelo (construido): mazo de al menos 60 cartas y como mucho 4 copias de cada carta (salvo tierras básicas). Se empieza con 20 vidas y 7 cartas.'],
  [['quien empieza', 'quien juega primero'], 'Quién empieza: se sortea; el primer jugador no roba carta en su primer turno.'],
  [['robar', 'roba'], 'Robar: coger la carta de arriba de tu biblioteca. Robas una al principio de cada turno tuyo (salvo el primer jugador en su primer turno).'],
  [['descartar', 'descarta'], 'Descartar: poner una carta de tu mano en tu cementerio.'],
  [['contador', 'contadores', '+1/+1'], 'Contadores +1/+1 y −1/−1: modifican fuerza y resistencia. Si una criatura tiene de los dos, se anulan por parejas.'],
  [['fuerza', 'resistencia'], 'Fuerza/resistencia: los números de abajo a la derecha. La fuerza es el daño que hace en combate; si recibe daño igual o mayor que su resistencia en un turno, muere.'],
  [['manifestar', 'boca abajo', 'metamorfosis', 'morph'], 'Boca abajo (metamorfosis, manifestar, disfrazar…): la carta es una criatura 2/2 sin nombre ni habilidades hasta que se pone boca arriba.'],
];

/** Respuesta de reglas para un texto (normalizado) o null. */
export function rulesAnswer(s) {
  let best = null;
  for (const [keys, ans] of RULES) {
    for (const k of keys) {
      const re = new RegExp(`(^|\\s)${k.replace(/[+/]/g, (m) => '\\' + m)}(\\s|$)`);
      if (re.test(s) && (!best || k.length > best.k.length)) best = { k, ans };
    }
  }
  return best ? best.ans : null;
}

// ---------------------------------------------------------------- precios
/** Rango de precio en el texto: { min, max } en euros o null. */
export function parsePriceRange(s) {
  const n = '(\\d+(?:p\\d+)?)'; // los decimales llegan como «1p5» (la normalización quita comas y puntos)
  const u = '\\s*(?:€|e|eur|euros?|pavos)?';
  const num = (x) => parseFloat(x.replace('p', '.'));
  let m;
  if ((m = new RegExp(`entre ${n}${u} y ${n}`).exec(s))) return { min: num(m[1]), max: num(m[2]) };
  if ((m = new RegExp(`de ${n}${u} a ${n}`).exec(s))) return { min: num(m[1]), max: num(m[2]) };
  if ((m = new RegExp(`(?:mas de|mayor(?:es)? (?:de|que)|por encima de|superior(?:es)? a|a partir de|minimo|desde) ${n}`).exec(s))) return { min: num(m[1]), max: Infinity };
  if ((m = new RegExp(`(?:menos de|menor(?:es)? (?:de|que)|por debajo de|inferior(?:es)? a|hasta|maximo) ${n}`).exec(s))) return { min: 0, max: num(m[1]) };
  return null;
}

const TYPE_F = [
  [/\bcriaturas?\b/, 'criaturas', (c) => c.isCreature], [/\btierras?\b/, 'tierras', (c) => c.isLand],
  [/\bartefactos?\b/, 'artefactos', (c) => /\bArtifact\b/.test(c.typeLine || '')], [/\bencantamientos?\b/, 'encantamientos', (c) => /\bEnchantment\b/.test(c.typeLine || '')],
  [/\binstantaneos?\b/, 'instantáneos', (c) => /\bInstant\b/.test(c.typeLine || '')], [/\bconjuros?\b/, 'conjuros', (c) => /\bSorcery\b/.test(c.typeLine || '')],
  [/\bplaneswalkers?\b/, 'planeswalkers', (c) => c.isPlaneswalker], [/\blegendari[ao]s?\b/, 'cartas legendarias', (c) => c.isLegendary],
];

/** Carta de tu colección nombrada en el texto (el nombre más largo que aparezca). */
export function findOwned(s, entries) {
  let best = null;
  const seen = new Set();
  for (const x of entries) {
    if (seen.has(x.card.id)) continue;
    seen.add(x.card.id);
    for (const nm of [x.card.name, x.card.printedName]) {
      const k = normalize(nm || '').trim();
      if (k.length < 4) continue;
      if ((` ${s} `).includes(` ${k} `) && (!best || k.length > best.k.length)) best = { k, card: x.card };
    }
  }
  return best && best.card;
}

/**
 * Responde (o null si no es una pregunta general).
 * ctx: { entries: [{ entry, card }], decks: [{ name, cards }], prices(entries) → Promise<number|null[]>,
 *        findCard(nombre) → carta de toda la base o null, online: bool }
 * Devuelve { lines, cards? } (puede ser una promesa si hacen falta precios).
 */
export function answerGeneral(text, ctx) {
  const s = ` ${numbersToDigits(normalize(String(text).replace(/(\d)[.,](\d)/g, '$1p$2'))).replace(/€/g, ' € ').replace(/\s+/g, ' ').trim()} `;
  const isQ = /\?/.test(text) || /^ (que|cual\w*|cuant\w*|como|tengo|dime|explica\w*|hay|puedo|quien|por que|cuando|donde|se puede|es|son|en que|lista\w*|muestra\w*|ensena\w*)\b/.test(s);
  const build = /\b(hazme|haz|crea\w*|monta\w*|construye\w*|arma\w*|quiero un mazo|quiero uno)\b/.test(s);
  const entries = ctx.entries || [];

  // ----- precios y valor
  const priceQ = !/\bmana\b/.test(s) && (/\b(vale|valen|cuesta|cuestan|precio\w*|suman?|valor|euros?|eur|pavos|caras?|baratas?|dinero|cardmarket)\b/.test(s) || / € /.test(s));
  if (priceQ && !build) return priceAnswer(s, ctx);

  // ----- mazos guardados
  if (/\bmazos\b/.test(s) && /\b(cuant\w*|que|cuales|tengo|lista\w*|dime)\b/.test(s) && !build) {
    const ds = ctx.decks || [];
    if (!ds.length) return { lines: ['No tienes mazos guardados todavía. Pídeme uno («Hazme un mazo rojo agresivo») y dime «guárdalo».'] };
    return { lines: [`Tienes ${ds.length} ${ds.length === 1 ? 'mazo' : 'mazos'}:`, ...ds.map((d) => `• ${d.name} — ${Object.values(d.cards || {}).reduce((a, e) => a + e.n, 0)} cartas${d.format === 'commander' ? ' (Commander)' : ''}`)] };
  }

  // ----- qué hace una carta
  const what = /\b(que hace|que dice|como funciona|como se juega|texto de|explicame|explica|para que sirve|que es)\b (?:la carta |el |la |los |las )?(.+?)\s*$/.exec(s);
  if (what) {
    const name = what[2].replace(/\?/g, '').trim();
    // «¿qué es la prisa?» es una regla; «¿qué hace Relámpago?», una carta
    const rule = /\b(que es|que son|que significa|como funciona)\b/.test(s) ? rulesAnswer(` ${name} `) : null;
    if (rule && !findOwned(` ${name} `, entries)) return { lines: [rule] };
    const card = findOwned(` ${name} `, entries) || (ctx.findCard && name.length >= 3 ? ctx.findCard(name) : null);
    if (card) {
      const owned = entries.filter((x) => x.card.id === card.id).reduce((a, x) => a + (x.entry.n || 1), 0);
      const pt = card.isCreature && card.power != null ? ` · ${card.power}/${card.toughness}` : '';
      return {
        lines: [`${nameOf(card)}${card.printedName && card.printedName !== card.name ? ` (${card.name})` : ''} — ${card.manaCost || 'sin coste'}${pt}`,
          card.printedType || typeEs(card.typeLine) || '',
          ...(card.printedText || card.oracle || '(sin texto de reglas)').split('\n'),
          owned ? `Tienes ${owned} ${owned === 1 ? 'copia' : 'copias'} en tu colección.` : 'No la tienes en tu colección.'].filter(Boolean),
        cards: [{ card, n: owned || 0, note: owned ? 'En tu colección' : 'No la tienes' }],
      };
    }
  }

  // ----- reglas del juego
  if ((isQ || /\b(regla|reglas|significa|significado)\b/.test(s)) && !build) {
    const r = rulesAnswer(s);
    if (r && !/\b(tengo|mis|mi coleccion)\b/.test(s) && /\b(que es|que son|que significa|significa|como funciona\w*|como se|regla|reglas|explica\w*|para que|cuant\w*|puedo|se puede|quien|cuando|cuales son)\b/.test(s)) return { lines: [r] };
  }

  // ----- ¿tengo X? / ¿cuántas copias de X?
  const own = findOwned(s, entries);
  if (own && (isQ || /\btengo\b/.test(s)) && !build) {
    const mine = entries.filter((x) => x.card.id === own.id);
    const n = mine.reduce((a, x) => a + (x.entry.n || 1), 0);
    const inDecks = (ctx.decks || []).filter((d) => Object.values(d.cards || {}).some((e) => e.id === own.id)).map((d) => d.name);
    return { lines: [`Sí: tienes ${n} ${n === 1 ? 'copia' : 'copias'} de ${nameOf(own)}${mine.length > 1 ? ` (${mine.length} ediciones)` : ''}.` + (inDecks.length ? ` Está en: ${inDecks.join(', ')}.` : '')], cards: [{ card: own, n, note: own.typeLine }] };
  }
  if (/\btengo\b/.test(s) && isQ && ctx.findCard) {
    const m = /\btengo (?:la |el |algun\w* |alguna )?(?:carta )?(.+?)\s*$/.exec(s);
    const c = m && m[1].length >= 3 ? ctx.findCard(m[1]) : null;
    if (c) return { lines: [`No, no tienes ${nameOf(c)} en tu colección.`] };
  }

  // ----- estadísticas
  if (/\b(coste medio|media de mana|curva)\b/.test(s)) {
    const nl = entries.filter((x) => !x.card.isLand);
    const tot = nl.reduce((a, x) => a + (x.entry.n || 1), 0);
    const avg = tot ? nl.reduce((a, x) => a + (x.card.cmc || 0) * (x.entry.n || 1), 0) / tot : 0;
    const curve = [0, 1, 2, 3, 4, 5, 6].map((v) => nl.filter((x) => (v === 6 ? x.card.cmc >= 6 : Math.floor(x.card.cmc || 0) === v)).reduce((a, x) => a + (x.entry.n || 1), 0));
    return { lines: [`El coste medio de maná de tus cartas (sin tierras) es ${avg.toFixed(2).replace('.', ',')}.`, `Curva: ${curve.map((c, i) => `${i === 6 ? '6+' : i}: ${c}`).join(' · ')}.`] };
  }
  if (/\bcolor\b.*\b(mas|predomina\w*|comun|frecuente)\b|\b(mas|predomina\w*) \w* ?color\b/.test(s)) {
    const cnt = { W: 0, U: 0, B: 0, R: 0, G: 0 };
    for (const x of entries) for (const c of x.card.colors || []) cnt[c] += x.entry.n || 1;
    const order = Object.entries(cnt).sort((a, b) => b[1] - a[1]);
    return { lines: [`Tu color más numeroso es el ${COLOR_ES[order[0][0]]} (${order[0][1]} cartas).`, `Por colores: ${order.map(([c, v]) => `${COLOR_ES[c]} ${v}`).join(' · ')}.`] };
  }
  return null;
}

async function priceAnswer(s, ctx) {
  const entries = ctx.entries || [];
  if (!entries.length) return { lines: ['Tu colección está vacía: registra tus cartas y te digo cuánto valen.'] };
  if (ctx.online === false) return { lines: ['Para los precios necesito conexión a internet (los saco de Cardmarket a través de Scryfall). Ahora mismo no hay conexión.'] };
  // ¿una carta concreta?
  const one = findOwned(s, entries);
  let list = one ? entries.filter((x) => x.card.id === one.id) : entries.slice();
  const col = parseColors(s);
  if (!one && col.colors.length) list = list.filter((x) => (x.card.colors || []).some((c) => col.colors.includes(c)));
  const tf = !one && TYPE_F.find(([re]) => re.test(s));
  if (tf) list = list.filter((x) => tf[2](x.card));
  const prices = await ctx.prices(list.map((x) => x.entry));
  const rows = list.map((x, i) => ({ ...x, p: prices[i], n: x.entry.n || 1 }));
  const known = rows.filter((r) => r.p != null);
  const what = [tf ? tf[1] : 'cartas', !one && col.colors.length ? `de color ${colorsText(col.colors)}` : ''].filter(Boolean).join(' ');
  if (one) {
    const r = known[0];
    if (!r) return { lines: [`No encuentro el precio de ${nameOf(one)} en Cardmarket.`], cards: [{ card: one, n: rows[0].n, note: 'sin precio' }] };
    const total = known.reduce((a, x) => a + x.p * x.n, 0);
    return { lines: [`${nameOf(one)}: ${known.map((x) => eur(x.p)).join(' / ')} cada una (precio de tendencia de Cardmarket).`, rows.reduce((a, x) => a + x.n, 0) > 1 ? `Tus ${rows.reduce((a, x) => a + x.n, 0)} copias valen ${eur(total)}.` : ''].filter(Boolean), cards: [{ card: one, n: rows[0].n, note: eur(r.p) }] };
  }
  const range = parsePriceRange(s);
  let sel = known;
  if (range) sel = known.filter((r) => r.p >= range.min && r.p <= range.max);
  const cheap = /\bbaratas?\b/.test(s);
  sel.sort((a, b) => (cheap ? a.p - b.p : b.p - a.p));
  const sum = sel.reduce((a, r) => a + r.p * r.n, 0);
  const count = sel.reduce((a, r) => a + r.n, 0);
  const rangeTxt = range ? (range.max === Infinity ? ` de más de ${eur(range.min)}` : range.min === 0 ? ` de menos de ${eur(range.max)}` : ` de entre ${eur(range.min)} y ${eur(range.max)}`) : '';
  const missing = rows.length - known.length;
  const lines = [];
  if (/\b(mas cara|mas caras|mas valiosa\w*|mejor\w* precio|top)\b/.test(s) || cheap) {
    if (!sel.length) return { lines: [`No encuentro precios para tus ${what}${rangeTxt}.`] };
    const top = sel.slice(0, /\b(la mas|cual es)\b/.test(s) ? 1 : 10);
    lines.push(cheap ? `Tus ${what} más baratas${rangeTxt}:` : top.length === 1 ? `Tu carta más cara es ${nameOf(top[0].card)}: ${eur(top[0].p)}.` : `Tus ${what} más caras${rangeTxt}:`);
    if (top.length > 1) lines.push(...top.map((r) => `• ${nameOf(r.card)} — ${eur(r.p)}${r.n > 1 ? ` (×${r.n})` : ''}`));
    return { lines, cards: top.map((r) => ({ card: r.card, n: r.n, note: eur(r.p) })) };
  }
  if (!sel.length) return { lines: [`No tienes ${what}${rangeTxt} con precio conocido.`] };
  lines.push(`Tus ${what}${rangeTxt}: ${count} ${count === 1 ? 'carta' : 'cartas'} (${sel.length} distintas) que suman ${eur(sum)}.`);
  if (sel.length > 1) lines.push(`Las que más valen: ${sel.slice(0, 5).map((r) => `${nameOf(r.card)} (${eur(r.p)})`).join(', ')}.`);
  if (missing) lines.push(`(${missing} sin precio en Cardmarket no cuentan.)`);
  lines.push('Precio de tendencia de Cardmarket (vía Scryfall), se actualiza una vez al día.');
  return { lines, cards: sel.slice(0, 8).map((r) => ({ card: r.card, n: r.n, note: eur(r.p) })) };
}

export const capitalize = cap;
