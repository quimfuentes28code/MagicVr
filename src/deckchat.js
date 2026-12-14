// Asistente de mazos sin conexión: entiende peticiones en español («hazme un
// mazo azul y blanco, lo más guarro posible», «¿qué comandantes tengo?»,
// «más eliminación y sin contrahechizos»…) y las convierte en opciones del
// creador de mazos (deckbuilder.js). No es un modelo de lenguaje: son reglas,
// así que funciona al instante, sin internet y en cualquier móvil.

import { buildDeck, collectionReport, rankCommanders, canBeCommander, baseScore, classify, playable, TRIBE_ES, THEME_ES, COLORS } from './deckbuilder.js';

export const COLOR_ES = { W: 'blanco', U: 'azul', B: 'negro', R: 'rojo', G: 'verde' };
const STYLE_ES = { aggro: 'agresivo', midrange: 'equilibrado', control: 'de control' };

/** minúsculas, sin acentos ni signos */
export function normalize(t) {
  return ` ${String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[¿?¡!.,;:()"'«»]/g, ' ').replace(/\s+/g, ' ').trim()} `;
}

// combinaciones con nombre (gremios, fragmentos y cuñas)
const NAMED = {
  azorius: 'WU', dimir: 'UB', rakdos: 'BR', gruul: 'RG', selesnya: 'GW', orzhov: 'WB', izzet: 'UR', golgari: 'BG', boros: 'RW', simic: 'GU',
  esper: 'WUB', grixis: 'UBR', jund: 'BRG', naya: 'RGW', bant: 'GWU', mardu: 'RWB', temur: 'GUR', abzan: 'WBG', jeskai: 'URW', sultai: 'BGU',
};
const COLOR_WORDS = [
  [/\b(blanc[oa]s?|white)\b/g, 'W'], [/\b(azul(es)?|blue)\b/g, 'U'], [/\b(negr[oa]s?|black)\b/g, 'B'],
  [/\b(roj[oa]s?|red)\b/g, 'R'], [/\b(verdes?|green)\b/g, 'G'],
];
const NEG = /\b(sin|nada de|ni|no|menos|quita|quitale|quitar|evita|evitar|fuera|no (tenga|lleve|use|quiero|pongas|metas))\s+((el|la|los|las|de|un|una|mas)\s+)?$/;
const negated = (s, idx) => NEG.test(s.slice(Math.max(0, idx - 24), idx));

/** Colores que se piden (y los que se excluyen con «sin rojo»). */
export function parseColors(s) {
  const want = new Set();
  const not = new Set();
  for (const [name, cols] of Object.entries(NAMED)) {
    const m = new RegExp(`\\b${name}\\b`).exec(s);
    if (m) for (const c of cols) (negated(s, m.index) ? not : want).add(c);
  }
  for (const [re, c] of COLOR_WORDS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(s))) {
      // «tierra verde» es un color; «cartas verdes» también
      (negated(s, m.index) ? not : want).add(c);
    }
  }
  const mono = /\bmono ?(blanco|azul|negro|rojo|verde)\b/.exec(s);
  if (mono) { want.clear(); want.add({ blanco: 'W', azul: 'U', negro: 'B', rojo: 'R', verde: 'G' }[mono[1]]); }
  for (const c of not) want.delete(c);
  return { colors: COLORS.filter((c) => want.has(c)), not: COLORS.filter((c) => not.has(c)) };
}

const THEME_WORDS = [
  ['tokens', /\b(fichas?|tokens?)\b/], ['counters', /\b(contadores|\+1\/\+1|counters)\b/], ['graveyard', /\b(cementerio|reanimar|reanimacion|reanimator|mill|molino|autodestierro)\b/],
  ['artifacts', /\b(artefactos?)\b/], ['enchantments', /\b(encantamientos?)\b/], ['spells', /\b(hechizos|instantaneos|conjuros|spellslinger)\b/],
  ['lifegain', /\b(ganar vidas?|vidas|lifegain|ganancia de vida)\b/], ['sacrifice', /\b(sacrifici\w*|aristocratas)\b/],
  ['equipment', /\b(equipos?|equipamientos?)\b/], ['flyers', /\b(voladores|volador|que vuelen|vuelan|vuelo)\b/],
];
const ROLE_WORDS = [
  ['removal', /\b(eliminacion|removal|quitar criaturas|matar criaturas|destruir criaturas|elimina\w*)\b/], ['draw', /\b(robo|robar( cartas)?|card draw)\b/],
  ['ramp', /\b(rampa|ramp|acelera\w*|mana extra)\b/], ['counter', /\b(contrahechizos?|contrarrestar|counterspells?|counters? de hechizos)\b/],
  ['sweeper', /\b(barridas?|barridos?|wraths?|limpiar la mesa|board ?wipes?)\b/], ['tutor', /\b(tutor(es)?|buscar cartas)\b/],
  ['protection', /\b(proteccion)\b/], ['creatures', /\b(criaturas|bichos)\b/],
];
const ROLE_NAME = { removal: 'eliminación', draw: 'robo de cartas', ramp: 'aceleración de maná', counter: 'contrahechizos', sweeper: 'barridas', tutor: 'tutores', protection: 'protección', creatures: 'criaturas' };

function scanList(s, list) {
  const yes = [];
  const no = [];
  for (const [k, re] of list) {
    const m = re.exec(s);
    if (m) (negated(s, m.index) ? no : yes).push(k);
  }
  return { yes, no };
}

// tribus en español (plural y singular) e inglés
const TRIBE_KEYS = (() => {
  const out = [];
  for (const [en, es] of Object.entries(TRIBE_ES)) {
    const p = normalize(es).trim();
    const forms = new Set([p, p.replace(/es$/, ''), p.replace(/s$/, ''), en.toLowerCase(), en.toLowerCase() + 's']);
    if (en === 'Elf') forms.add('elves');
    if (en === 'Dwarf') forms.add('dwarves');
    for (const f of forms) if (f.length >= 3) out.push([f, en]);
  }
  return out.sort((a, b) => b[0].length - a[0].length);
})();
function parseTribe(s) {
  for (const [f, en] of TRIBE_KEYS) {
    const m = new RegExp(`\\b${f}\\b`).exec(s);
    if (m && !negated(s, m.index)) return en;
  }
  return null;
}

const CMD_STOP = new Set(['lord', 'lady', 'sir', 'king', 'queen', 'captain', 'capitan', 'capitana', 'general', 'teniente', 'gran', 'grand', 'rey', 'reina', 'senor', 'senora', 'dama', 'the', 'el', 'la', 'los', 'las', 'doctor', 'master', 'maestro', 'maestra', 'mazo', 'commander', 'comandante']);
/** Busca por su nombre un comandante de tu colección. */
function parseCommander(s, pool) {
  let best = null;
  for (const x of pool) {
    if (!canBeCommander(x.card)) continue;
    for (const nm of [x.card.name, x.card.printedName].filter(Boolean)) {
      const full = normalize(nm).trim();
      const first = normalize(nm.split(',')[0]).trim();
      const word = first.split(' ')[0];
      const keys = [full, first];
      if (!CMD_STOP.has(word)) keys.push(word);
      for (const k of keys) {
        if (k.length < 4) continue;
        if (new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(s) && (!best || k.length > best.k.length)) best = { x, k };
      }
    }
  }
  return best ? best.x : null;
}

// números escritos con letras («veinticuatro tierras») → cifras
const UNITS = ['cero', 'un', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciseis', 'diecisiete', 'dieciocho', 'diecinueve',
  'veinte', 'veintiun', 'veintidos', 'veintitres', 'veinticuatro', 'veinticinco', 'veintiseis', 'veintisiete', 'veintiocho', 'veintinueve'];
const TENS = { treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90 };
export function numbersToDigits(s) {
  const unit = (w) => { const i = UNITS.indexOf(w.replace(/(uno|una)$/, 'un')); return i; };
  s = s.replace(/\b(treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa) y (uno|una|un|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)\b/g, (m, t, u) => String(TENS[t] + unit(u)));
  s = s.replace(/\b(treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien|ciento)\b/g, (m) => String(TENS[m] || 100));
  return s.replace(/\b(\w+)\b(?= (cartas|tierras|criaturas|hechizos|no criaturas|bichos|conjuros|instantaneos)\b)/g, (m) => { const i = unit(m); return i > 0 ? String(i) : m; });
}

/** Cantidades pedidas: «de 40 cartas», «24 tierras», «20 criaturas y 16 hechizos». */
function parseCounts(s, o) {
  const num = (re) => { const m = re.exec(s); return m ? +m[1] : null; };
  const size = num(/\b(\d{2,3}) cartas\b/) ?? num(/\bmazo de (\d{2,3})\b/);
  const lands = num(/\b(\d{1,2}) tierras\b/);
  const crea = num(/\b(\d{1,2}) (criaturas|bichos)\b/);
  const spells = num(/\b(\d{1,2}) (hechizos|no criaturas|cartas que no sean criaturas)\b/);
  if (size != null) o.size = size;
  if (lands != null) o.lands = lands;
  if (crea != null) o.creatures = crea;
  if (spells != null) o.spells = spells;
  // quitamos las cantidades para que «20 hechizos» no cuente como tema «hechizos»
  return s.replace(/\b\d{1,3} (cartas que no sean criaturas|no criaturas|cartas|tierras|criaturas|bichos|hechizos)\b/g, ' ');
}

/** Interpreta un mensaje. Devuelve la intención y las opciones encontradas. */
export function parseRequest(text, pool = []) {
  const full = numbersToDigits(normalize(text));
  const r = { text: full, intent: null, opts: {}, found: [] };
  const o = r.opts;
  const s = parseCounts(full, o);
  if (o.size === 100) o.format = 'commander';
  else if (o.size) o.format = '1v1';
  // formato
  if (/\b(commander|edh|cedh|multijugador)\b/.test(s) || /\bcomandante\b/.test(s) && !/\bcomandantes\b/.test(s)) o.format = 'commander';
  else if (/\b(duelo|1v1|1 ?(contra|vs) ?1|uno contra uno|estandar|standard|modern|pioneer|limitado|sellado|draft)\b/.test(s)) o.format = '1v1';
  // estilo
  if (/\b(agresiv\w*|aggro|rapido|presion|beatdown|burn)\b/.test(s)) o.style = 'aggro';
  else if (/\b(control|controlar|defensiv\w*|lento)\b/.test(s)) o.style = 'control';
  else if (/\b(equilibrad\w*|midrange|medio|mixto)\b/.test(s)) o.style = 'midrange';
  // estructura
  if (/\b10 ?\/ ?10 ?\/ ?10\b|\b10 10 10\b|diez diez diez/.test(s)) { o.template = 'tcz'; o.format = 'commander'; }
  else if (/\b8 ?(x|por) ?8\b|ocho por ocho/.test(s)) { o.template = '8x8'; o.format = 'commander'; }
  // potencia
  if (/\b(guarr\w*|rot[oa]s?|rotisim\w*|competitiv\w*|fuerte|potente|tryhard|cedh|sucio|lo mejor posible|el mejor posible|lo mas fuerte|bestia|tier ?1|optimizad\w*|chetad\w*|op)\b/.test(s)) o.power = true;
  else if (/\b(casual|tranqui\w*|para divertirse|divertido|sin presion|amistos\w*)\b/.test(s)) o.power = false;
  // colores
  const col = parseColors(s);
  if (col.colors.length) o.colors = col.colors;
  if (col.not.length) o.notColors = col.not;
  // temas y papeles
  const th = scanList(s, THEME_WORDS);
  if (th.yes.length) o.prefer = th.yes;
  if (th.no.length) o.unprefer = th.no;
  const ro = scanList(s, ROLE_WORDS);
  // «un mazo de criaturas» → más criaturas; «qué criaturas tengo» lo trata la pregunta
  if (ro.yes.length) o.more = ro.yes;
  if (ro.no.length) o.avoid = ro.no;
  const tribe = parseTribe(s);
  if (tribe) o.tribe = tribe;
  if (/\bsin (tierras )?basicas\b/.test(s)) o.basics = false;
  const cmd = parseCommander(s, pool);
  if (cmd) { o.commander = cmd.card.id; o.format = 'commander'; o.colors = undefined; }

  // intención
  r.steps = /\b(una (a|por) una|carta (a|por) carta|de una en una|paso a paso|montarlo|montemoslo|vamos a montar\w*|ensenamel[oa]s?|muestramel[oa]s?|ir anadiendo|en persona|en fisico)\b/.test(s);
  const isQ = /\?/.test(text) || /^ (que|cual\w*|cuant\w*|tengo|dime|ensena\w*|lista\w*|muestra\w*|hay|puedo|quien) /.test(s);
  if (/^ (hola|buenas|hey|ey|saludos|buenos dias|buenas tardes)\b/.test(s) && s.trim().split(' ').length <= 4) r.intent = 'hello';
  else if (/\b(ayuda|que puedes hacer|que sabes hacer|como funcionas|como funciona|instrucciones)\b/.test(s)) r.intent = 'help';
  else if (/\b(guarda\w*|guardar|salva\w*|apunta\w*)\b/.test(s) && !/\bmazo (de|azul|rojo|negro|verde|blanco)/.test(s)) r.intent = 'save';
  else if (r.steps && !Object.keys(o).length && !/\bmazo de\b/.test(s)) r.intent = 'steps';
  else if (/\b(otra version|otra opcion|otro distinto|otra distinta|dame otro|dame otra|hazme otro|hazme otra|otra vez|otro mas|otra mas|cambialo un poco|variante|alternativa)\b/.test(s)) r.intent = 'again';
  else if (/\b(nuevo|empieza de cero|desde cero|olvida\w*|reset\w*)\b/.test(s) && !Object.keys(o).length) r.intent = 'reset';
  else if (isQ && !/\b(hazme|haz|crea\w*|monta\w*|construye\w*|arma\w*|quiero un mazo|quiero uno)\b/.test(s)) r.intent = 'question';
  else if (/\b(mazo|deck|hazme|haz|crea\w*|monta\w*|construye\w*|arma\w*|quiero)\b/.test(s)) r.intent = 'build';
  else if (Object.keys(o).length) r.intent = 'modify';
  else r.intent = 'unknown';
  return r;
}

const colorsText = (cols) => (cols.length ? cols.map((c) => COLOR_ES[c]).join(cols.length > 2 ? ', ' : ' y ').replace(/, ([^,]*)$/, ' y $1') : 'incoloro');
const nameOf = (c) => c.printedName || c.name;
const guildOf = (cols) => { const k = [...cols].sort().join(''); return Object.entries(NAMED).find(([, v]) => [...v].sort().join('') === k)?.[0] || null; };
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

/** Nombre para el mazo («Azorius competitivo», «Commander de Ezuri»). */
export function chatDeckName(d) {
  if (d.aiName) return d.aiName.slice(0, 40);
  if (d.commander) return `Commander de ${nameOf(d.commander.card).split(',')[0]}`;
  const g = guildOf(d.colors);
  const base = d.colors.length === 1 ? `Mono ${COLOR_ES[d.colors[0]]}` : g ? cap(g) : cap(colorsText(d.colors));
  return `${base} ${d.power ? 'competitivo' : STYLE_ES[d.style] || ''}`.trim().slice(0, 40);
}

/** Une las opciones nuevas con las de la conversación (para «más eliminación», «cámbialo a rojo»…). */
export function mergeOpts(prev = {}, o = {}, s = '') {
  const n = { ...prev };
  for (const k of ['format', 'style', 'template', 'power', 'basics', 'tribe', 'size', 'lands', 'creatures', 'spells']) if (o[k] !== undefined) n[k] = o[k];
  // cantidades: la que no se repite se vuelve a calcular
  if (o.creatures != null && o.spells == null) delete n.spells;
  if (o.spells != null && o.creatures == null) delete n.creatures;
  if (o.size != null && o.lands == null && (o.creatures == null || o.spells == null)) delete n.lands;
  if (o.lands != null && o.creatures == null && o.spells == null && n.creatures != null && n.spells != null) delete n.spells;
  if (o.format === 'commander') { delete n.size; }
  if (o.format && o.format !== prev.format) { delete n.template; if (o.format === '1v1') delete n.commander; }
  if (o.commander) { n.commander = o.commander; delete n.colors; }
  if (o.colors) {
    const add = /\b(anade|anadele|agrega|agregale|suma|sumale|mete|metele|ponle|tambien|ademas)\b/.test(s);
    n.colors = add && prev.colors ? COLORS.filter((c) => prev.colors.includes(c) || o.colors.includes(c)) : o.colors;
    if (!o.commander) delete n.commander;
  }
  if (o.notColors && n.colors) n.colors = n.colors.filter((c) => !o.notColors.includes(c));
  const uni = (a = [], b = []) => [...new Set([...a, ...b])];
  n.prefer = uni(prev.prefer, o.prefer).filter((t) => !(o.unprefer || []).includes(t));
  n.more = uni(prev.more, o.more).filter((t) => !(o.avoid || []).includes(t));
  n.avoid = uni(prev.avoid, o.avoid).filter((t) => !(o.more || []).includes(t));
  if (o.tribe === null) delete n.tribe;
  return n;
}

function keyCards(d, k = 6) {
  return [...d.spells].sort((a, b) => baseScore(b.card, d.style, d.format) - baseScore(a.card, d.style, d.format)).slice(0, k);
}

function deckReply(d, o) {
  const lines = [];
  const fmt = d.format === 'commander' ? 'Commander (100 cartas)' : `Duelo (${d.target} cartas)`;
  lines.push(`🃏 ${chatDeckName(d)} — ${colorsText(d.colors)} · ${fmt} · estilo ${STYLE_ES[d.style] || d.style}${d.power ? ' · 🔥 modo competitivo' : ''}`);
  if (d.commander) lines.push(`👑 Comandante: ${nameOf(d.commander.card)}.`);
  const landN = d.lands.reduce((a, l) => a + l.n, 0) + d.basics.reduce((a, b) => a + b.n, 0);
  const nonl = d.total - landN - (d.commander ? 1 : 0);
  lines.push(`${d.total}/${d.target} cartas: ${landN} tierras, ${d.stats.creatures} criaturas y ${nonl - d.stats.creatures} hechizos. Coste medio ${d.stats.avgCmc}.`);
  const how = [];
  if (d.power) how.push('he priorizado la eficiencia pura: interacción barata, robo, tutores y amenazas que valen lo que cuestan, quitando lo caro y flojo');
  if (d.more && d.more.length) how.push('más ' + d.more.map((r) => ROLE_NAME[r]).join(', '));
  if (d.avoid && d.avoid.length) how.push('sin ' + d.avoid.map((r) => ROLE_NAME[r]).join(', '));
  if (d.prefer && d.prefer.length) how.push('tema: ' + d.prefer.map((t) => THEME_ES[t]).join(', '));
  if (d.tribe) how.push(`sinergia de ${TRIBE_ES[d.tribe] || d.tribe}`);
  if (how.length) lines.push('Cómo lo he hecho: ' + how.join('; ') + '.');
  if (o.colors && o.colors.length && d.format === 'commander' && d.commander && o.colors.join('') !== d.colors.join('')) lines.push(`No tienes un comandante exactamente ${colorsText(o.colors)}, así que he usado el que mejor encaja.`);
  for (const c of (d.combos || []).slice(0, 2)) lines.push(`🔗 Combo: ${c.cards.join(' + ')}${c.result.length ? ' → ' + c.result.join(', ') : ''}.`);
  for (const x of (d.synergy || []).slice(0, 2)) lines.push(`⚙ Plan de ${x.label}: ${[...new Set(x.enablers)].slice(0, 3).join(', ')} lo ponen en marcha y ${[...new Set(x.payoffs)].slice(0, 3).join(', ')} sacan provecho.`);
  lines.push('Cartas clave:');
  for (const s of keyCards(d)) lines.push(`• ${s.n > 1 ? s.n + '× ' : ''}${nameOf(s.card)} — ${s.reason}`);
  for (const w of d.warnings) lines.push('⚠ ' + w);
  return lines;
}

const HELP = [
  'Puedo montarte mazos con las cartas de tu colección, sin internet. Prueba a pedirme cosas como:',
  '• «Hazme un mazo azul y blanco, lo más guarro posible»',
  '• «Un Commander con fichas» o «Commander con Ezuri de comandante»',
  '• «Un mazo blanco y negro de 40 cartas con 17 tierras, 15 criaturas y 8 hechizos» y luego «carta a carta» para montarlo en persona',
  '• «Agresivo rojo y verde» · «Control Dimir» · «Mono negro de zombis»',
  '• Después: «más eliminación», «sin contrahechizos», «cámbialo a rojo», «otra versión», «guárdalo»',
  '• Preguntas: «¿Qué comandantes tengo?», «¿Cuántas cartas rojas tengo?», «¿Qué cartas de robo tengo?», «¿Qué colores me recomiendas?»',
  '• Tu colección: «¿Cuánto suman mis cartas de entre 1 y 5 €?», «¿Cuál es mi carta más cara?», «¿Cuánto vale Sol Ring?», «¿Tengo Contrahechizo?», «¿Cuál es mi coste medio de maná?», «¿Qué mazos tengo?»',
  '• Cartas y reglas: «¿Qué hace Relámpago?», «¿Qué es arrollar?», «¿Cómo funciona el daño de comandante?», «¿Qué es el mulligan?», «Fases del turno»',
  'Entiendo colores (también Azorius, Izzet, Golgari, Esper, Jund…), Duelo o Commander, estilo, tribus, temas (fichas, cementerio, voladores, artefactos…) y la estructura 10/10/10 u 8×8.',
];

const TYPE_Q = [
  ['criaturas', (c) => c.isCreature], ['tierras', (c) => c.isLand], ['artefactos', (c) => /\bArtifact\b/.test(c.typeLine || '')],
  ['encantamientos', (c) => /\bEnchantment\b/.test(c.typeLine || '')], ['instantaneos', (c) => /\bInstant\b/.test(c.typeLine || '')],
  ['conjuros', (c) => /\bSorcery\b/.test(c.typeLine || '')], ['planeswalkers', (c) => c.isPlaneswalker], ['legendarias', (c) => c.isLegendary],
];
const TYPE_LABEL = { criaturas: 'criaturas', tierras: 'tierras', artefactos: 'artefactos', encantamientos: 'encantamientos', instantaneos: 'instantáneos', conjuros: 'conjuros', planeswalkers: 'planeswalkers', legendarias: 'cartas legendarias' };

function answerQuestion(r, pool, mem) {
  const s = r.text;
  const o = r.opts;
  const fmt = o.format || mem.opts.format || mem.mode || '1v1';
  const owned = (list) => list.reduce((a, x) => a + x.owned, 0);
  const byColor = (x) => !o.colors || !o.colors.length || (x.card.colors || []).some((c) => o.colors.includes(c));
  const typeK = TYPE_Q.find(([k]) => new RegExp(`\\b${k.replace(/s$/, '')}s?\\b`).test(s));
  // ¿qué comandante me recomiendas (y por qué)?
  const cmdWord = /\b(comandantes?|commanders?|generales?|edh)\b/.test(s);
  if (cmdWord && /\b(recomiend\w*|aconsej\w*|mejor\w*|deberia|debo|elijo|elegir|escoj\w*|usar|uso|porque|por que|cual\w*)\b/.test(s)) {
    const all = rankCommanders(pool, 'midrange').filter((x) => !o.colors || x.ident.every((c) => o.colors.includes(c)));
    if (!all.length) return { lines: ['No tienes ninguna criatura legendaria registrada que pueda ser comandante' + (o.colors ? ` en ${colorsText(o.colors)}` : '') + '. Escanéalas en «Mi colección».'] };
    const top = all.slice(0, 3);
    const why = (x) => {
      const r = [];
      r.push(`${x.fit} cartas tuyas caben en sus colores (${colorsText(x.ident)})${x.fit < x.need ? `, aunque faltarían ${x.need - x.fit} para llenar el mazo` : ''}`);
      if (x.tribe) r.push(`potencia a tus ${TRIBE_ES[x.tribe] || x.tribe}`);
      if (x.themes.length) r.push(`tu colección tiene muchas cartas de ${x.themes.slice(0, 2).map((t) => THEME_ES[t] || t).join(' y ')}, justo lo que él aprovecha`);
      if (x.syn >= 3) r.push(`${x.syn} cartas tuyas combinan directamente con su habilidad`);
      if (x.cmdCombos.length) r.push(`tienes combo con él: ${x.cmdCombos[0]}`);
      else if (x.combos) r.push(`${x.combos} combo${x.combos > 1 ? 's' : ''} conocido${x.combos > 1 ? 's' : ''} con tus cartas en sus colores`);
      if (x.best.length) r.push(`las mejores piezas que tendría: ${x.best.map(nameOf).join(', ')}`);
      return r.join('; ') + '.';
    };
    // datos para la IA (que además consulta internet antes de recomendar)
    const candidates = all.slice(0, 12).map((x) => `${x.L.card.name}${x.L.card.printedName && x.L.card.printedName !== x.L.card.name ? ` («${x.L.card.printedName}»)` : ''} — colores ${x.ident.join('') || 'incoloro'}; ${x.fit} cartas suyas caben; ${x.syn} combinan con su habilidad${x.themes.length ? '; temas: ' + x.themes.join(', ') : ''}${x.best.length ? '; mejores piezas: ' + x.best.map((c) => c.name).join(', ') : ''}; combos conocidos con sus cartas en estos colores: ${x.combos}${x.cmdCombos.length ? ' (con el propio comandante: ' + x.cmdCombos.join(' | ') + ')' : ''}${x.otherCombos.length ? ' (otros: ' + x.otherCombos.join(' | ') + ')' : ''}`);
    const candidateNames = all.slice(0, 12).map((x) => x.L.card.name);
    return {
      askAi: true, keepLocal: true, candidates, candidateNames,
      lines: [`De tus ${all.length} posibles comandantes, te recomiendo ${nameOf(top[0].L.card)}. He comparado el mazo que saldría con cada uno usando tus cartas:`,
        ...top.map((x, i) => `${i + 1}. ${nameOf(x.L.card)}: ${why(x)}`),
        'Dime «Commander con … de comandante» y te lo monto.'],
      cards: top.map((x) => ({ card: x.L.card, n: 1, note: `${x.fit} cartas tuyas encajan` })),
      chips: top.map((x) => `Commander con ${nameOf(x.L.card).split(',')[0]} de comandante`),
    };
  }
  // comandantes
  if (cmdWord && /\b(que|cual\w*|quien|tengo|puedo|posibles|lista|dime|cuant\w*)\b/.test(s)) {
    const rep = collectionReport(pool, 'commander');
    const list = rep.commanders.filter((x) => !o.colors || x.ident.every((c) => o.colors.includes(c)));
    if (!list.length) return { lines: ['No tienes ninguna criatura legendaria registrada que pueda ser comandante' + (o.colors ? ` en ${colorsText(o.colors)}` : '') + '. Escanéalas en «Mi colección».'] };
    return {
      lines: [`Tienes ${list.length} posibles comandantes${o.colors ? ` en ${colorsText(o.colors)}` : ''}. Los que mejor mazo permiten con tu colección:`,
        ...list.slice(0, 8).map((x) => `• ${nameOf(x.card)} (${colorsText(x.ident)}) — ${x.fit} cartas tuyas encajan`),
        'Dime «Commander con … de comandante» y te lo monto.'],
      cards: list.slice(0, 8).map((x) => ({ card: x.card, n: 1, note: `${x.fit} cartas tuyas encajan` })),
      chips: list.slice(0, 3).map((x) => `Commander con ${nameOf(x.card).split(',')[0]} de comandante`),
    };
  }
  // colores recomendados
  if (/\bcolor(es)?\b/.test(s) && /\b(recomiend\w*|mejor\w*|cual\w*|que)\b/.test(s) && !o.colors) {
    const d = buildDeck(pool, { format: fmt === 'commander' ? '1v1' : fmt, power: true });
    const rep = collectionReport(pool, fmt);
    return {
      lines: [`Con tu colección, la combinación más fuerte que veo es ${colorsText(d.colors)}${guildOf(d.colors) ? ` (${cap(guildOf(d.colors))})` : ''}.`,
        `Cartas por color: ${COLORS.map((c) => `${COLOR_ES[c]} ${rep.byColor[c]}`).join(' · ')} · incoloras ${rep.byColor.C}.`],
      chips: [`Hazme un mazo ${colorsText(d.colors)} lo más guarro posible`],
    };
  }
  // ¿cuántas…?
  if (/\bcuant\w*\b/.test(s)) {
    let list = pool.filter(byColor);
    let what = 'cartas';
    if (typeK) { list = list.filter((x) => typeK[1](x.card)); what = TYPE_LABEL[typeK[0]]; }
    const role = (o.more || [])[0];
    if (role && role !== 'creatures') { list = list.filter((x) => (x.card._cls || (x.card._cls = classify(x.card))).roles.has(role)); what = `cartas de ${ROLE_NAME[role]}`; }
    return { lines: [`Tienes ${owned(list)} ${what}${o.colors ? ` de color ${colorsText(o.colors)}` : ''} (${list.length} distintas) en tu colección.`] };
  }
  // ¿qué cartas de … tengo?
  const role = (o.more || []).find((x) => x !== 'creatures');
  const theme = (o.prefer || [])[0];
  if (role || theme || typeK || o.tribe || o.colors) {
    let list = pool.filter((x) => playable(x.card, fmt) && byColor(x));
    let what = 'cartas';
    if (role) { list = list.filter((x) => (x.card._cls || (x.card._cls = classify(x.card))).roles.has(role)); what = `cartas de ${ROLE_NAME[role]}`; }
    if (theme) { list = list.filter((x) => (x.card._cls || (x.card._cls = classify(x.card))).tags.has(theme)); what = `cartas de ${THEME_ES[theme]}`; }
    if (typeK) { list = list.filter((x) => typeK[1](x.card)); if (!role && !theme) what = TYPE_LABEL[typeK[0]]; }
    if (o.tribe) { list = list.filter((x) => { const c = x.card._cls || (x.card._cls = classify(x.card)); return c.tribes.includes(o.tribe) || c.refs.includes(o.tribe); }); what = TRIBE_ES[o.tribe] || o.tribe; }
    list.sort((a, b) => baseScore(b.card, 'midrange', fmt) - baseScore(a.card, 'midrange', fmt));
    if (!list.length) return { lines: [`No tengo registradas ${what}${o.colors ? ` de color ${colorsText(o.colors)}` : ''} en tu colección.`] };
    return {
      lines: [`Tienes ${owned(list)} ${what}${o.colors ? ` de color ${colorsText(o.colors)}` : ''} (${list.length} distintas). Las mejores:`,
        ...list.slice(0, 10).map((x) => `• ${x.owned > 1 ? x.owned + '× ' : ''}${nameOf(x.card)}`)],
      cards: list.slice(0, 10).map((x) => ({ card: x.card, n: x.owned, note: x.card.typeLine })),
    };
  }
  const rep = collectionReport(pool, fmt);
  return { askAi: true, lines: [`Tienes ${rep.total} cartas utilizables (${rep.distinct} distintas). No he entendido bien la pregunta. Puedo responder sobre tu colección («¿Cuál es mi carta más cara?», «¿Cuántas cartas rojas tengo?»), sobre cartas («¿Qué hace Relámpago?») y reglas («¿Qué es arrollar?»). Escribe «ayuda» para ver más ejemplos.`] };
}

/** Un nuevo estado de conversación. */
export function newChat(mode = null) { return { opts: {}, deck: null, seed: 0, mode }; }

/**
 * Responde a un mensaje. mem es el estado de la conversación (se modifica).
 * Devuelve { lines: [texto], deck?, cards?: [{card,n,note}], chips?: [sugerencias], save?: true }
 */
export function chatTurn(text, mem, pool) {
  const r = parseRequest(text, pool);
  if (!pool.length && r.intent !== 'help' && r.intent !== 'hello') return { lines: ['Tu colección está vacía. Registra tus cartas en «Mi colección» (escaneándolas o buscándolas) y vuelve: monto los mazos solo con cartas que tengas.'] };
  switch (r.intent) {
    case 'hello': return { lines: ['¡Hola! Soy tu asistente de mazos. ' + HELP[0], ...HELP.slice(1, 4)], chips: SUGGESTIONS.slice(0, 3) };
    case 'help': return { lines: HELP, chips: SUGGESTIONS };
    case 'reset': Object.assign(mem, newChat(mem.mode)); return { lines: ['Hecho, empezamos de cero. ¿Qué mazo quieres?'], chips: SUGGESTIONS.slice(0, 3) };
    case 'steps':
      if (!mem.deck) return { lines: ['Primero pídeme un mazo, por ejemplo: «Un mazo rojo y verde de 60 cartas con 24 tierras, 22 criaturas y 14 hechizos». Luego te lo enseño carta a carta.'] };
      return { lines: ['Vamos allá: te enseño las cartas una a una. Búscala en tu colección, ponla en el mazo y pulsa «✔ La he puesto».'], steps: true, deck: mem.deck };
    case 'save':
      if (!mem.deck) return { lines: ['Aún no hemos hecho ningún mazo. Pídeme uno, por ejemplo: «Hazme un mazo rojo agresivo».'] };
      return { lines: [`Guardando «${chatDeckName(mem.deck)}» en tu biblioteca…`], save: true, deck: mem.deck };
    case 'question': return answerQuestion(r, pool, mem);
    case 'unknown':
      return { askAi: true, lines: ['No te he entendido del todo. ' + HELP[0], HELP[1], HELP[4]], chips: SUGGESTIONS.slice(0, 3) };
    default: break;
  }
  if (r.intent === 'again') {
    if (!mem.deck) return { lines: ['Primero pídeme un mazo y luego te hago otras versiones.'], chips: SUGGESTIONS.slice(0, 2) };
    mem.seed++;
  } else if (mem.deck && ((r.intent === 'build' && !hasModsOnly(r)) || (r.opts.format && r.opts.format !== mem.opts.format))) {
    // petición nueva: empieza de cero salvo el modo de juego elegido
    mem.opts = mergeOpts({ format: mem.mode || undefined }, r.opts, r.text);
    mem.seed = 0;
  } else {
    mem.opts = mergeOpts(mem.deck ? mem.opts : { format: mem.mode || undefined }, r.opts, r.text);
  }
  const o = { ...mem.opts };
  if (!o.format) o.format = mem.mode || (o.commander ? 'commander' : '1v1');
  const t0 = Date.now();
  const d = buildDeck(pool, { format: o.format, colors: o.colors || [], style: o.style || 'auto', commander: o.commander || null, template: o.template, basics: o.basics !== false, seed: mem.seed, prefer: o.prefer, more: o.more, avoid: o.avoid, tribe: o.tribe, power: !!o.power, size: o.size, lands: o.lands, creatures: o.creatures, spells: o.spells });
  d._ms = Date.now() - t0;
  mem.deck = d;
  mem.opts.format = d.format;
  const lines = deckReply(d, o);
  if (r.intent === 'again') lines.unshift(`Otra versión (nº ${mem.seed + 1}) con las mismas peticiones:`);
  if (r.steps) lines.push('Te lo enseño ahora carta a carta para que lo montes en persona.');
  return { lines, deck: d, steps: r.steps || undefined, chips: ['Carta a carta', 'Otra versión', 'Guárdalo', d.power ? 'Más eliminación' : 'Lo más guarro posible', d.format === 'commander' ? 'Más robo' : 'Más agresivo'] };
}

// «hazme uno con más robo» tras un mazo: se considera ajuste, no mazo nuevo
function hasModsOnly(r) {
  const k = Object.keys(r.opts);
  return !/\bmazo\b/.test(r.text) && k.length > 0 && k.every((x) => ['more', 'avoid', 'prefer', 'unprefer', 'power', 'basics', 'style', 'lands', 'creatures', 'spells', 'size', 'format'].includes(x));
}

export const SUGGESTIONS = [
  'Hazme un mazo azul y blanco, lo más guarro posible',
  '¿Qué comandantes tengo?',
  'Un Commander con fichas',
  'Más eliminación y sin contrahechizos',
  'Un mazo rojo y verde de 60 cartas con 24 tierras, 22 criaturas y 14 hechizos, carta a carta',
  '¿Qué colores me recomiendas?',
  '¿Cuántas cartas rojas tengo?',
  '¿Cuál es mi carta más cara?',
  '¿Qué es arrollar?',
];
