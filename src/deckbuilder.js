// Creador de mazos: construye mazos con las cartas de TU colección.
//
// «Mejor carta» no significa la más cara ni la de más maná, sino la que mejor
// encaja en el mazo: el papel que cumple (eliminar, robar, acelerar…), lo
// eficiente que es por su coste, cómo encaja en la curva de maná, las sinergias
// con el resto de cartas (tribus, fichas, contadores…) y el estilo del mazo.
// Lógica pura (sin pantalla): la usan src/ui/deckcreator.js y los tests.

import { synergyTracker, AXES } from './synergy.js';

// Combos conocidos (los carga src/combos.js desde public/combos.json): [{ cards: [oracle ids], result, cmd }]
let KNOWN_COMBOS = [];
export function setCombos(list) { KNOWN_COMBOS = Array.isArray(list) ? list : []; }
/** Combos conocidos con todas sus piezas en ese conjunto de cartas (ids de oráculo). */
export function combosAmong(ids, format = '1v1') {
  const has = ids instanceof Set ? ids : new Set(ids);
  return KNOWN_COMBOS.filter((c) => (format !== 'commander' || c.cmd !== false) && c.cards.length >= 2 && c.cards.every((id) => has.has(id)));
}

export const COLORS = ['W', 'U', 'B', 'R', 'G'];
export const BASICS = { W: 'Plains', U: 'Island', B: 'Swamp', R: 'Mountain', G: 'Forest' };
const BASIC_NAMES = new Set(Object.values(BASICS).concat(['Wastes']));

export const STYLES = { auto: 'Automático', aggro: 'Agresivo', midrange: 'Equilibrado', control: 'Control' };

export const ROLE_ES = {
  removal: 'elimina amenazas',
  sweeper: 'limpia la mesa',
  counter: 'contrarresta hechizos',
  draw: 'roba cartas',
  ramp: 'acelera el maná',
  tutor: 'busca cartas en tu mazo',
  tokens: 'crea fichas',
  anthem: 'potencia a tus criaturas',
  protection: 'protege a tus cartas',
  evasion: 'difícil de bloquear',
  lifegain: 'gana vidas',
};
/** Tipos de criatura habituales, en español (plural). */
export const TRIBE_ES = {
  Human: 'Humanos', Elf: 'Elfos', Goblin: 'Trasgos', Zombie: 'Zombis', Vampire: 'Vampiros', Merfolk: 'Tritones', Dragon: 'Dragones',
  Angel: 'Ángeles', Wizard: 'Hechiceros', Warrior: 'Guerreros', Soldier: 'Soldados', Knight: 'Caballeros', Beast: 'Bestias', Spirit: 'Espíritus',
  Cleric: 'Clérigos', Rogue: 'Pícaros', Shaman: 'Chamanes', Faerie: 'Hadas', Dinosaur: 'Dinosaurios', Cat: 'Felinos', Sliver: 'Fragmentados',
  Elemental: 'Elementales', Wolf: 'Lobos', Bird: 'Aves', Insect: 'Insectos', Giant: 'Gigantes', Dwarf: 'Enanos', Pirate: 'Piratas',
  Demon: 'Demonios', Horror: 'Horrores', Skeleton: 'Esqueletos', Druid: 'Druidas', Ninja: 'Ninjas', Samurai: 'Samuráis', Squirrel: 'Ardillas',
  Rat: 'Ratas', Snake: 'Serpientes', Spider: 'Arañas', Treefolk: 'Arbóreos', Construct: 'Constructos', Golem: 'Gólems', Thopter: 'Tópteros',
  Eldrazi: 'Eldrazi', Hydra: 'Hidras', Kithkin: 'Kithkin', Giantess: 'Gigantas', Ally: 'Aliados', Artificer: 'Artífices', Assassin: 'Asesinos',
};
export const tribeEs = (t) => TRIBE_ES[t] || t;
export const THEME_ES = {
  tokens: 'fichas', counters: 'contadores +1/+1', graveyard: 'cementerio', artifacts: 'artefactos',
  enchantments: 'encantamientos', spells: 'instantáneos y conjuros', lifegain: 'ganar vidas',
  sacrifice: 'sacrificar', equipment: 'equipos', flyers: 'criaturas voladoras',
};

const has = (re, t) => re.test(t);

/** Qué papeles cumple una carta y con qué temas conecta (leyendo su texto). */
export function classify(card) {
  const t = (card.oracle || '').replace(/\([^)]*\)/g, ' ');
  const kw = new Set((card.keywords || []).map((k) => k.toLowerCase()));
  const roles = new Set();
  const tags = new Set();
  if (!card.isLand) {
    if (has(/(destroy|exile) (target|up to one target|another target) (creature|nonland permanent|permanent|artifact or creature|creature or planeswalker|creature or enchantment|planeswalker)/i, t)
      || has(/deals? (\d+|X|damage equal to [^.]*) (damage )?to (target creature|any target|target creature or planeswalker|target attacking|target blocking)/i, t)
      || has(/target creature (an opponent controls )?gets -\d+\/-\d+/i, t)
      || has(/\bfights? (target|another target|up to one target)/i, t)
      || has(/return target (creature|nonland permanent)[^.]* to its owner'?s hand/i, t)) roles.add('removal');
    if (has(/(destroy|exile) all (creatures|nonland permanents)|deals? \d+ damage to each creature|all creatures get -\d+\/-\d+/i, t)) roles.add('sweeper');
    if (has(/counter target (spell|creature spell|noncreature spell|instant|activated)/i, t)) roles.add('counter');
    if (has(/\bdraws? (a|an additional|two|three|four|x|\d+) cards?|\binvestigate\b|draw cards equal/i, t) && !has(/each player draws/i, t)) roles.add('draw');
    if (has(/add (\{[WUBRGC]\}|one mana|two mana|three mana|mana of any)|search your library for (a|up to (one|two)) (basic )?(land|forest|plains|island|swamp|mountain)/i, t)) roles.add('ramp');
    if (has(/search your library for (a|an) (card|creature|instant|sorcery|artifact|enchantment)/i, t)) roles.add('tutor');
    if (has(/\bcreate\b[^.]*\btokens?\b/i, t)) { roles.add('tokens'); tags.add('tokens'); }
    if (has(/creatures you control get \+\d+\/\+\d+|other [a-z]+ (creatures )?you control get \+/i, t)) roles.add('anthem');
    if (has(/(gains?|have|has) (hexproof|indestructible|protection from)/i, t) && !card.isCreature) roles.add('protection');
  }
  if (card.isCreature && (kw.has('flying') || kw.has('menace') || kw.has('shadow') || has(/can't be blocked/i, t))) roles.add('evasion');
  if (kw.has('lifelink') || has(/\byou gain \d+ life|gain life|whenever you gain life/i, t)) { roles.add('lifegain'); tags.add('lifegain'); }
  if (has(/\+1\/\+1 counters?/i, t) || kw.has('proliferate')) tags.add('counters');
  if (has(/from your graveyard|cards? in your graveyard|\bmill\b|surveil|flashback|escape/i, t)) tags.add('graveyard');
  if (/\bArtifact\b/.test(card.typeLine || '') || has(/artifacts? you control|artifact spell/i, t)) tags.add('artifacts');
  if (/\bEnchantment\b/.test(card.typeLine || '') && has(/enchantment/i, t) || has(/enchantments? you control|constellation/i, t)) tags.add('enchantments');
  if (has(/instant (or|and) sorcery|noncreature spell|magecraft|prowess/i, t) || kw.has('prowess')) tags.add('spells');
  if (has(/\bsacrifice (a|another|an)\b/i, t)) tags.add('sacrifice');
  if (card.isEquipment || has(/equipped creature|\bequip\b/i, t)) tags.add('equipment');
  if (kw.has('flying') && card.isCreature) tags.add('flyers');
  // tribus (tipos de criatura) y referencias a una tribu en el texto
  const tribes = [];
  const m = /—\s*(.+)$/.exec(card.typeLine || '');
  if (card.isCreature && m) for (const w of m[1].split(/\s+/)) if (/^[A-Z][a-z]+$/.test(w)) tribes.push(w);
  // tribus a las que la carta da algo («los Elfos que controlas…»): una vez por carta
  const NOT_TRIBE = new Set(['If', 'When', 'Whenever', 'Then', 'As', 'Saga', 'Creature', 'Creatures', 'Spells', 'Artifacts', 'Artifact', 'Lands', 'Land',
    'Permanents', 'Enchantments', 'Enchantment', 'Each', 'Other', 'Target', 'Tokens', 'Token', 'Nontoken', 'Legendary', 'Attacking', 'Blocking',
    'Untapped', 'Tapped', 'Commander', 'Planeswalker', 'Planeswalkers', 'Instant', 'Sorcery', 'Equipment', 'Auras', 'Aura', 'You', 'All', 'It', 'This', 'They']);
  const refs = new Set();
  for (const r of (t.match(/\b(?:other |another |each |non-)?([A-Z][a-z]+?)s? (?:creatures |spells |cards )?you control\b/g) || [])) {
    const w = /([A-Z][a-z]+?)s? (?:creatures |spells |cards )?you control/.exec(r);
    if (!w || NOT_TRIBE.has(w[1]) || NOT_TRIBE.has(w[1] + 's') || /non-/.test(r)) continue;
    refs.add(w[1]);
  }
  return { roles, tags, tribes, refs: [...refs] };
}

/** Valor «por sí misma» de una carta (eficiencia y papel), sin mirar el resto del mazo. */
export function baseScore(card, style = 'midrange', format = '1v1') {
  if (card.isLand) return 0;
  const { roles } = card._cls || (card._cls = classify(card));
  const cmc = card.cmc || 0;
  const kw = new Set((card.keywords || []).map((k) => k.toLowerCase()));
  let s = 0;
  if (card.isCreature) {
    const p = card.power || 0;
    const tg = card.toughness || 0;
    s += ((p + tg * 0.8) / Math.max(1, cmc)) * 1.6;
    const K = { flying: 1.2, deathtouch: 1, lifelink: 0.6, 'first strike': 0.6, 'double strike': 1.5, trample: 0.6, vigilance: 0.4, haste: 0.6, hexproof: 0.7, indestructible: 1, menace: 0.6, reach: 0.3, flash: 0.5, ward: 0.5 };
    for (const k of kw) s += K[k] || 0;
    if (/when [^.]*enters/i.test(card.oracle || '')) s += 0.6; // efecto al entrar
  } else if (card.isPlaneswalker) {
    s += 6 - cmc * 0.3;
  } else {
    s += 1.5; // efecto que no sabemos valorar: algo vale
  }
  const R = { removal: 5.5, sweeper: 4, counter: 3.5, draw: 3, ramp: format === 'commander' ? 4.5 : 2.5, tutor: 2.5, tokens: 2.5, anthem: 3, protection: 1.5, lifegain: 0.5 };
  for (const r of roles) s += R[r] || 0;
  if (roles.has('removal') || roles.has('counter')) s -= Math.max(0, cmc - 2) * 0.7; // la interacción barata vale más
  // el coste importa: lo muy caro tiene que compensar
  if (cmc >= 6) s -= (cmc - 5) * 0.8;
  if (style === 'aggro') {
    if (card.isCreature && cmc <= 3) s += 1.2;
    if (kw.has('haste')) s += 0.8;
    if (cmc >= 5) s -= 2;
    if (roles.has('counter') || roles.has('sweeper')) s -= 2.5;
  } else if (style === 'control') {
    if (roles.has('removal') || roles.has('draw') || roles.has('counter') || roles.has('sweeper')) s += 1.2;
    if (card.isCreature && cmc <= 2 && !roles.size) s -= 0.8;
  } else if (roles.has('sweeper')) s -= 1.5; // en mazos con criaturas, barrer también te afecta
  return s;
}

/**
 * Estructuras de mazo usadas por la comunidad (no inventadas). Se organizan por
 * FUNCIÓN (tierras, aceleración, robo, eliminación…), que es como se construyen
 * los mazos; el reparto por tipo de carta depende de cada mazo.
 */
export const TEMPLATES = {
  commander: [
    {
      id: 'tcz', name: 'Plantilla 10/10/10',
      origin: 'La referencia más usada para Commander, popularizada por el pódcast The Command Zone: unas 37 tierras y unas 10 cartas de cada función básica; el resto, para tu plan.',
      sources: 'The Command Zone · EDHREC · Archidekt',
      lands: 37, quota: { ramp: 10, draw: 10, removal: 10, sweeper: 3 },
      rows: [
        { key: 'lands', label: 'Tierras', n: 37, range: '36–38' },
        { key: 'ramp', label: 'Aceleración de maná', n: 10, range: '10–12' },
        { key: 'draw', label: 'Robo y ventaja de cartas', n: 10, range: '10–12' },
        { key: 'removal', label: 'Eliminación de amenazas', n: 10, range: '8–12' },
        { key: 'sweeper', label: 'Barridas de mesa', n: 3, range: '2–4' },
        { key: 'plan', label: 'Tu plan: sinergias y amenazas', n: 29, range: 'el resto' },
      ],
    },
    {
      id: '8x8', name: 'Método 8×8',
      origin: 'Método popular de la comunidad de Commander: comandante + 35 tierras + 8 grupos de 8 cartas, un grupo por cada efecto que quieras en el mazo (aceleración, robo, eliminación y 5 de tu plan).',
      sources: 'Nerd Leagues · Scrollvault',
      lands: 35, quota: { ramp: 8, draw: 8, removal: 8 },
      rows: [
        { key: 'lands', label: 'Tierras', n: 35, range: '35' },
        { key: 'ramp', label: 'Grupo 1 · Aceleración de maná', n: 8, range: '8' },
        { key: 'draw', label: 'Grupo 2 · Robo', n: 8, range: '8' },
        { key: 'removal', label: 'Grupo 3 · Eliminación', n: 8, range: '8' },
        { key: 'plan', label: 'Grupos 4–8 · 5 efectos de tu plan (8 de cada)', n: 40, range: '5 × 8' },
      ],
    },
  ],
  '1v1': [
    {
      id: 'aggro', name: 'Agresivo', style: 'aggro',
      origin: 'Curva baja: muchas criaturas y hechizos de 1 a 3 de maná para atacar desde los primeros turnos. Pocas tierras.',
      sources: 'Draftsim · Wargamer', lands: 22,
      rows: [{ key: 'lands', label: 'Tierras', n: 22, range: '20–23' }, { key: 'spells', label: 'Criaturas y hechizos (sobre todo de 1–3 de maná)', n: 38, range: 'el resto' }],
    },
    {
      id: 'midrange', name: 'Equilibrado', style: 'midrange',
      origin: 'Criaturas sólidas, eliminación y algo de robo. Es la estructura base: un 40 % de tierras (24 de 60).',
      sources: 'Draftsim · Wargamer', lands: 24,
      rows: [{ key: 'lands', label: 'Tierras', n: 24, range: '24–25' }, { key: 'spells', label: 'Criaturas, eliminación y robo', n: 36, range: 'el resto' }],
    },
    {
      id: 'control', name: 'Control', style: 'control',
      origin: 'Eliminación, robo y contrahechizos para aguantar; ganas al final con pocas amenazas. Más tierras porque usa cartas caras.',
      sources: 'Draftsim · Wargamer', lands: 26,
      rows: [{ key: 'lands', label: 'Tierras', n: 26, range: '26–27' }, { key: 'spells', label: 'Eliminación, robo, contrahechizos y pocas amenazas', n: 34, range: 'el resto' }],
    },
  ],
};
export const templateById = (format, id) => (TEMPLATES[format === 'commander' ? 'commander' : '1v1'] || []).find((t) => t.id === id) || null;

// Curva y cuotas según formato, estilo y estructura
function plan(format, style, template = null) {
  if (format === 'commander') {
    const t = templateById('commander', template) || TEMPLATES.commander[0];
    return { size: 100, lands: t.lands, maxCopies: 1, curve: { 1: 8, 2: 14, 3: 14, 4: 12, 5: 8, 6: 6 }, quota: { ...t.quota } };
  }
  if (style === 'aggro') return { size: 60, lands: 22, maxCopies: 4, curve: { 1: 8, 2: 12, 3: 10, 4: 6, 5: 2, 6: 0 }, quota: { removal: 5, draw: 1 } };
  if (style === 'control') return { size: 60, lands: 26, maxCopies: 4, curve: { 1: 3, 2: 8, 3: 8, 4: 6, 5: 5, 6: 4 }, quota: { removal: 8, draw: 4, counter: 3, sweeper: 2 } };
  return { size: 60, lands: 24, maxCopies: 4, curve: { 1: 4, 2: 9, 3: 9, 4: 7, 5: 4, 6: 3 }, quota: { removal: 6, draw: 2, ramp: 1 } };
}

const isBasic = (c) => BASIC_NAMES.has(c.name);
// Colecciones de broma y de pruebas (no son para jugar en serio)
const JOKE_SETS = new Set(['ugl', 'unh', 'ust', 'und', 'unf', 'sunf', 'una', 'cmb1', 'cmb2', 'htr', 'htr16', 'htr17', 'htr18', 'htr19', 'htr20', 'ptg', 'pcel', 'h17']);
/** ¿Se puede usar en este formato? (sin cartas de broma; en Commander, sólo legales) */
export const playable = (c, format = '1v1') => !JOKE_SETS.has(c.set) && (format !== 'commander' || c.commanderLegal !== false);
/** Fuente de maná que sólo da colores que el mazo no usa (inútil en él). */
const offColorMana = (c, ident) => {
  if (c.isLand) return false;
  const prod = (c.produces || []).filter((x) => x !== 'C');
  return prod.length > 0 && prod.length < 5 && !prod.some((x) => ident.includes(x));
};
const fitsIdentity = (c, ident, format) => {
  const cols = format === 'commander' ? (c.colorIdentity || c.colors || []) : (c.colors || []);
  return cols.every((x) => ident.includes(x));
};
const bucket = (c) => Math.min(6, Math.max(1, Math.round(c.cmc || 0)));

/** Generador pseudoaleatorio con semilla (para «otra versión»). */
function rng(seed) {
  let x = (seed * 2654435761) >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}

/** Temas del mazo: los que aparecen bastante entre las cartas candidatas. */
function themesOf(cards, minShare = 0.18) {
  const tagN = {};
  const tribeN = {};
  const refN = {};
  let n = 0;
  for (const { card, owned } of cards) {
    const cls = card._cls || (card._cls = classify(card));
    const w = Math.min(owned, 2);
    n += w;
    for (const t of cls.tags) tagN[t] = (tagN[t] || 0) + w;
    for (const t of cls.tribes) tribeN[t] = (tribeN[t] || 0) + w;
    for (const t of cls.refs) { tribeN[t] = (tribeN[t] || 0) + w * 1.5; refN[t] = (refN[t] || 0) + w; }
  }
  const themes = {};
  for (const [t, v] of Object.entries(tagN)) if (n && v / n >= minShare && v >= 4) themes[t] = Math.min(1, v / n / 0.4);
  // tribu: sólo si hay cartas que la potencian (o muchísimas criaturas de ese tipo)
  const tribe = Object.entries(tribeN).filter(([t, v]) => ((refN[t] || 0) >= 2 && v >= 6) || v >= 24).sort((a, b) => b[1] - a[1])[0];
  // peso de la tribu: crece con las cartas que la potencian (4 o más: peso completo)
  const tribeWeight = tribe ? Math.min(1, (refN[tribe[0]] || 0) / 4 + (tribe[1] >= 24 ? 0.5 : 0)) : 0;
  return { themes, tribe: tribe ? tribe[0] : null, tribeWeight };
}

/** Estilo automático según lo que hay en la colección. */
function guessStyle(cards) {
  let crea = 0; let cheap = 0; let inter = 0; let n = 0;
  for (const { card, owned } of cards) {
    if (card.isLand) continue;
    const w = Math.min(owned, 4);
    const r = (card._cls || (card._cls = classify(card))).roles;
    n += w;
    if (card.isCreature) crea += w;
    if (card.isCreature && card.cmc <= 2) cheap += w;
    if (r.has('removal') || r.has('counter') || r.has('draw') || r.has('sweeper')) inter += w;
  }
  if (!n) return 'midrange';
  if (cheap / n > 0.3 && crea / n > 0.55) return 'aggro';
  if (inter / n > 0.4 && crea / n < 0.4) return 'control';
  return 'midrange';
}

/** Puntuación de una carta en el contexto del mazo que se está montando. */
function contextScore(card, st, P, themes, tribe, style, format, copyIdx, noise, tribeW = 1, pref = null, syn = null, combo = null) {
  const cls = card._cls || (card._cls = classify(card));
  let s = baseScore(card, style, format) + noise;
  const why = [];
  // sinergias carta a carta (motores ↔ beneficiarias); sólo cuenta la primera copia entera
  if (syn) { const r = syn.score(card); s += copyIdx ? r.s * 0.4 : r.s; why.push(...r.why); }
  // combos conocidos: sus piezas suben, y mucho si ya está la otra mitad
  if (combo && !copyIdx) { const r = combo(card); s += r.s; why.push(...r.why); }
  // preferencias pedidas (asistente): temas, papeles, potencia
  if (pref) {
    const cmc = card.cmc || 0;
    for (const t of cls.tags) if (pref.tags && pref.tags.includes(t)) s += 1.4;
    for (const r of cls.roles) if (pref.more && pref.more.includes(r)) { s += 1.5; why.push('more:' + r); }
    if (pref.more && pref.more.includes('creatures') && card.isCreature) s += 1.5;
    if (pref.power) {
      // modo «lo más fuerte posible»: eficiencia pura e interacción barata
      if ((cls.roles.has('removal') || cls.roles.has('counter') || cls.roles.has('draw')) && cmc <= 2) s += 1.6;
      if (cls.roles.has('tutor')) s += 1.5;
      if (cls.roles.has('ramp') && cmc <= 2) s += format === 'commander' ? 1.5 : 0.5;
      if (cmc >= 5) s -= (cmc - 4) * 0.9;
      if (card.isCreature && !cls.roles.size && cmc >= 3 && (card.power || 0) + (card.toughness || 0) < cmc * 2) s -= 1.2;
    }
  }
  // sinergias
  for (const t of cls.tags) if (themes[t]) { s += 1.8 * themes[t]; why.push('syn:' + t); }
  if (tribe && (cls.tribes.includes(tribe) || cls.refs.includes(tribe))) { s += (cls.refs.includes(tribe) ? 2.5 : 2) * tribeW; if (tribeW >= 0.5) why.push('tribe'); }
  // papeles que aún faltan
  for (const r of cls.roles) {
    const q = P.quota[r];
    if (q && (st.roles[r] || 0) < q) { s += 3 * (1 - (st.roles[r] || 0) / q); why.push('role:' + r); }
    else if (q && r === 'sweeper') s -= 2; // basta con un par de barridas
  }
  // curva de maná
  const b = bucket(card);
  const want = P.curve[b] || 0;
  const have = st.curve[b] || 0;
  if (have < want) { s += 1.5 * (1 - have / Math.max(1, want)); why.push('curve'); } else s -= 1.2 * (1 + (have - want) / Math.max(1, want));
  // copias: la segunda copia aporta consistencia, pero algo menos que una carta nueva
  s *= [1, 0.93, 0.86, 0.8][copyIdx] ?? 0.75;
  return { s, why };
}

function emptyState() { return { roles: {}, curve: {}, tags: {}, count: 0, creatures: 0 }; }
function addToState(st, card, n = 1) {
  if (card.isLand) return;
  const cls = card._cls || (card._cls = classify(card));
  for (const r of cls.roles) st.roles[r] = (st.roles[r] || 0) + n;
  const b = bucket(card);
  st.curve[b] = (st.curve[b] || 0) + n;
  st.count += n;
  if (card.isCreature) st.creatures += n;
}

/** Explicación corta de por qué entra una carta. */
export function reasonOf(card, why = []) {
  const cls = card._cls || (card._cls = classify(card));
  const out = [];
  // lo más interesante primero: combos y parejas que funcionan juntas
  const combo = why.find((w) => w.startsWith('combo:'));
  if (combo) out.push('combo con ' + combo.slice(6));
  const pair = why.find((w) => w.startsWith('pair:'));
  if (pair) {
    const rest = pair.slice(5);
    const a = rest.split(':')[0];
    out.push(`combina con ${rest.slice(a.length + 1)} (${AXES[a] ? AXES[a].es : a})`);
  }
  for (const r of ['removal', 'sweeper', 'counter', 'draw', 'ramp', 'tutor', 'tokens', 'anthem', 'protection']) if (cls.roles.has(r)) out.push(ROLE_ES[r]);
  if (why.includes('tribe')) out.push('sinergia de tribu');
  for (const w of why) if (w.startsWith('syn:')) out.push('sinergia: ' + THEME_ES[w.slice(4)]);
  if (card.isCreature && !out.length) out.push(cls.roles.has('evasion') ? 'criatura eficiente y difícil de bloquear' : 'criatura eficiente para su coste');
  if (why.includes('curve')) out.push(`buena curva (${card.cmc || 0} de maná)`);
  if (!out.length) out.push('encaja en el mazo');
  const t = [...new Set(out)].slice(0, 3).join(', ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Junta las copias de una misma carta (aunque sean de ediciones distintas). */
export function poolFrom(entries, resolve) {
  const by = new Map();
  for (const e of entries) {
    const card = resolve(e);
    if (!card) continue;
    const cur = by.get(card.id);
    if (cur) cur.owned += e.n || 1;
    else by.set(card.id, { card, owned: e.n || 1, entry: e });
  }
  return [...by.values()];
}

/** Mejor combinación de colores (o la identidad de un comandante) para tu colección. */
function chooseIdentity(pool, format, style, P, wanted) {
  if (wanted && wanted.length) return wanted;
  const nonland = pool.filter((x) => !x.card.isLand && !isBasic(x.card) && playable(x.card, format));
  const options = [...COLORS.map((c) => [c]), ...COLORS.flatMap((a, i) => COLORS.slice(i + 1).map((b) => [a, b]))];
  const need = P.size - P.lands - (format === 'commander' ? 1 : 0);
  let best = null;
  for (const ident of options) {
    const cands = nonland.filter((x) => fitsIdentity(x.card, ident, format) && (x.card.colors || []).length);
    const vals = [];
    for (const x of nonland.filter((y) => fitsIdentity(y.card, ident, format))) {
      const b = baseScore(x.card, style, format);
      for (let i = 0; i < Math.min(x.owned, P.maxCopies); i++) vals.push(b * ([1, 0.93, 0.86, 0.8][i]));
    }
    vals.sort((a, b) => b - a);
    const top = vals.slice(0, need);
    let v = top.reduce((a, b) => a + b, 0) - Math.max(0, need - top.length) * 3;
    if (ident.length === 2) v -= 3; // dos colores: algo menos de consistencia de maná
    if (!cands.length) v -= 1000;
    if (!best || v > best.v) best = { ident, v };
  }
  return best ? best.ident : ['G'];
}

/** Comandante: entre tus criaturas legendarias, la que mejor mazo permite con tu colección. */
export function chooseCommander(pool, style = 'midrange', colors = null) {
  let legends = pool.filter((x) => playable(x.card, 'commander') && x.card.isLegendary && (x.card.isCreature || /can be your commander/i.test(x.card.oracle || '')) && x.card.commanderLegal !== false);
  if (colors && colors.length) {
    // colores pedidos: primero comandantes con esa identidad exacta; si no hay, que quepan en ella
    const idOf = (c) => (c.colorIdentity && c.colorIdentity.length ? c.colorIdentity : (c.colors || []));
    const exact = legends.filter((x) => { const i = idOf(x.card); return i.length === colors.length && i.every((c) => colors.includes(c)); });
    legends = exact.length ? exact : legends.filter((x) => { const i = idOf(x.card); return i.length && i.every((c) => colors.includes(c)); });
  }
  const ranked = scoreCommanders(pool, legends, style);
  return ranked.length ? ranked[0].L : null;
}

/** Puntúa cada comandante posible: cómo de bueno sería el mazo con tus cartas, y por qué. */
function scoreCommanders(pool, legends, style = 'midrange') {
  const P = plan('commander', style);
  const out = [];
  for (const L of legends) {
    const ident = L.card.colorIdentity && L.card.colorIdentity.length ? L.card.colorIdentity : (L.card.colors || []);
    const cands = pool.filter((x) => x !== L && !x.card.isLand && playable(x.card, 'commander') && fitsIdentity(x.card, ident, 'commander') && !offColorMana(x.card, ident));
    const { themes, tribe } = themesOf(cands);
    const cls = L.card._cls || (L.card._cls = classify(L.card));
    let syn = 0;
    const scored = cands.map((x) => {
      const c = x.card._cls || (x.card._cls = classify(x.card));
      let v = baseScore(x.card, style, 'commander');
      let hit = false;
      for (const t of c.tags) if (cls.tags.has(t)) { v += 1.5; hit = true; }
      if (tribe && (c.tribes.includes(tribe))) { v += cls.refs.includes(tribe) ? 2 : 0.5; if (cls.refs.includes(tribe)) hit = true; }
      if (hit) syn++;
      return { x, v };
    }).sort((a, b) => b.v - a.v);
    const need = P.size - P.lands - 1;
    const vals = scored.slice(0, need).map((e) => e.v);
    const v = vals.reduce((a, b) => a + b, 0) - Math.max(0, need - vals.length) * 3 + baseScore(L.card, style, 'commander') * 2 + Object.keys(themes).length;
    // combos conocidos (Commander Spellbook) con tus cartas: los que usan al comandante y el total en sus colores
    const ids = new Set(cands.map((x) => x.card.id).concat(L.card.id));
    const combos = combosAmong(ids, 'commander');
    const withCmd = combos.filter((c) => c.cards.includes(L.card.id));
    const nameById = new Map(cands.map((x) => [x.card.id, x.card.name]).concat([[L.card.id, L.card.name]]));
    const comboNames = (c) => c.cards.map((id) => nameById.get(id) || '?').join(' + ') + (c.result && c.result.length ? ` → ${c.result[0]}` : '');
    out.push({ L, v: v + withCmd.length * 4 + Math.min(combos.length, 10), combos: combos.length, cmdCombos: withCmd.slice(0, 3).map(comboNames), otherCombos: combos.filter((c) => !withCmd.includes(c)).slice(0, 3).map(comboNames), ident, fit: cands.length, need, syn, themes: Object.keys(themes).filter((t) => cls.tags.has(t)), tribe: tribe && cls.refs.includes(tribe) ? tribe : null, best: scored.slice(0, 3).map((e) => e.x.card) });
  }
  return out.sort((a, b) => b.v - a.v);
}

/** Tus comandantes posibles, de mejor a peor mazo (con los motivos). */
export function rankCommanders(pool, style = 'midrange') {
  const legends = pool.filter((x) => playable(x.card, 'commander') && x.card.isLegendary && (x.card.isCreature || /can be your commander/i.test(x.card.oracle || '')) && x.card.commanderLegal !== false);
  return scoreCommanders(pool, legends, style);
}

/** Tierras: las no básicas de tu colección que dan tus colores, y básicas según los símbolos de maná. */
function buildLands(pool, ident, P, chosen, { basics = true, landCount }) {
  const out = [];
  let left = landCount;
  const nonbasic = pool.filter((x) => x.card.isLand && !isBasic(x.card) && playable(x.card, P.size === 100 ? 'commander' : '1v1')).map((x) => {
    const prod = (x.card.produces || []).filter((c) => c !== 'C');
    const useful = prod.filter((c) => ident.includes(c)).length;
    const off = prod.filter((c) => !ident.includes(c)).length;
    const any = /mana of any color/i.test(x.card.oracle || '');
    let s = useful * 2 + (any ? 3 : 0) - off * 1.5 + (prod.length === 0 ? 0.5 : 0);
    if (/enters (the battlefield )?tapped/i.test(x.card.oracle || '') && !/unless/i.test(x.card.oracle || '')) s -= 0.8;
    return { x, s, useful, any };
  }).filter((l) => (l.useful > 0 || l.any) && l.s > 0 && (ident.length > 1 || l.any || l.useful > 0))
    .sort((a, b) => b.s - a.s);
  // como mucho un tercio de las tierras no básicas (en un solo color, menos)
  const maxNb = Math.round(landCount * (ident.length > 1 ? 0.45 : 0.2));
  for (const l of nonbasic) {
    if (left <= 0 || out.reduce((a, o) => a + o.n, 0) >= maxNb) break;
    const n = Math.min(l.x.owned, P.maxCopies, left, maxNb - out.reduce((a, o) => a + o.n, 0));
    if (n > 0) { out.push({ card: l.x.card, n, reason: l.useful > 1 || l.any ? 'Tierra que da varios de tus colores' : 'Tierra de tus colores' }); left -= n; }
  }
  // básicas, en proporción a los símbolos de maná de las cartas elegidas
  const pips = Object.fromEntries(ident.map((c) => [c, 0]));
  for (const { card, n } of chosen) for (const c of ident) pips[c] += ((card.manaCost || '').match(new RegExp(`\\{${c}(/[^}]*)?\\}`, 'g')) || []).length * n;
  const total = Object.values(pips).reduce((a, b) => a + b, 0) || 1;
  const basicOwned = Object.fromEntries(ident.map((c) => [c, pool.filter((x) => x.card.name === BASICS[c]).reduce((a, x) => a + x.owned, 0)]));
  const basicCard = Object.fromEntries(ident.map((c) => [c, (pool.find((x) => x.card.name === BASICS[c]) || {}).card || null]));
  let alloc = ident.map((c) => ({ c, n: Math.floor((left * pips[c]) / total), frac: (left * pips[c]) / total % 1 }));
  let rest = left - alloc.reduce((a, b) => a + b.n, 0);
  alloc.sort((a, b) => b.frac - a.frac).forEach((a) => { if (rest > 0) { a.n++; rest--; } });
  if (ident.length && alloc.every((a) => a.n === 0) && left > 0) alloc[0].n = left;
  const basicsOut = [];
  for (const a of alloc) {
    let n = a.n;
    if (!basics) n = Math.min(n, basicOwned[a.c] || 0);
    if (n > 0) basicsOut.push({ name: BASICS[a.c], color: a.c, n, card: basicCard[a.c], owned: basicOwned[a.c] || 0 });
  }
  return { nonbasic: out, basics: basicsOut };
}

/**
 * Construye un mazo con tus cartas.
 * pool: [{ card, owned }] (cartas completas y cuántas tienes)
 * opts: { format: '1v1'|'commander', colors: [] (vacío = automático), style: 'auto'|…,
 *         commander: id de carta (o null = automático), basics: true (básicas de tu caja),
 *         seed: número (otra versión), base: [{card, n}] (cartas que ya están en el mazo) }
 */
export function buildDeck(pool, opts = {}) {
  const format = opts.format === 'commander' ? 'commander' : '1v1';
  const tpl = templateById(format, opts.template);
  const style = tpl && tpl.style ? tpl.style : opts.style && opts.style !== 'auto' ? opts.style : guessStyle(pool);
  const P = plan(format, style, opts.template);
  // reparto a medida: { size, lands, creatures, spells } (el que falte se deduce)
  let { size, lands: wantLands, creatures: wantCrea, spells: wantSpells } = opts;
  if (format === 'commander') size = 100;
  const known = [wantLands, wantCrea, wantSpells].filter((v) => v != null).length;
  if (!size && known === 3) size = wantLands + wantCrea + wantSpells;
  if (size && format !== 'commander') {
    size = Math.max(20, Math.min(250, size));
    if (wantLands == null) wantLands = wantCrea != null && wantSpells != null ? Math.max(0, size - wantCrea - wantSpells) : Math.round(P.lands * size / P.size);
    P.size = size;
  }
  if (wantLands != null) P.lands = Math.max(0, Math.min(P.size - 1, wantLands));
  const nonland0 = P.size - P.lands - (format === 'commander' ? 1 : 0);
  if (wantCrea != null && wantSpells == null) wantSpells = Math.max(0, nonland0 - wantCrea);
  if (wantSpells != null && wantCrea == null) wantCrea = Math.max(0, nonland0 - wantSpells);
  // la curva y las cuotas se escalan al número de cartas que no son tierra
  const curveSum = Object.values(P.curve).reduce((a, b) => a + b, 0);
  if (curveSum && Math.abs(curveSum - nonland0) > 2) {
    const k = nonland0 / curveSum;
    for (const b of Object.keys(P.curve)) P.curve[b] = Math.round(P.curve[b] * k);
    for (const r of Object.keys(P.quota)) P.quota[r] = Math.max(1, Math.round(P.quota[r] * k));
  }
  const fixedLands = wantLands != null || opts.lockLands != null;
  if (opts.lockLands != null) P.lands = opts.lockLands;
  const exclude = new Set(opts.exclude || []);
  // preferencias del asistente: { prefer: [temas], tribe, avoid: [papeles], more: [papeles], power }
  const pref = { tags: opts.prefer || [], more: opts.more || [], avoid: opts.avoid || [], power: !!opts.power };
  for (const r of pref.more) if (r !== 'creatures') P.quota[r] = (P.quota[r] || 0) + (format === 'commander' ? 5 : 3);
  for (const r of pref.avoid) delete P.quota[r];
  const rand = opts.seed ? rng(opts.seed) : null;
  const noise = (id) => (rand ? (rand() - 0.5) * (pref.power ? 2 : 2.4) : 0);
  let commander = null;
  let ident;
  if (format === 'commander') {
    commander = opts.commander ? pool.find((x) => x.card.id === opts.commander) : null;
    if (!commander) commander = chooseCommander(pool, style, opts.colors);
    ident = commander ? (commander.card.colorIdentity && commander.card.colorIdentity.length ? commander.card.colorIdentity : (commander.card.colors || [])) : chooseIdentity(pool, format, style, P, opts.colors);
  } else ident = chooseIdentity(pool, format, style, P, opts.colors);
  ident = COLORS.filter((c) => ident.includes(c));

  const avoidOk = (c) => { const r = (c._cls || (c._cls = classify(c))).roles; return !pref.avoid.some((a) => (a === 'creatures' ? c.isCreature : r.has(a))); };
  const cands = pool.filter((x) => !x.card.isLand && !isBasic(x.card) && x !== commander && playable(x.card, format) && fitsIdentity(x.card, ident, format) && !offColorMana(x.card, ident) && avoidOk(x.card) && !exclude.has(x.card.id));
  const auto = themesOf(commander ? [...cands, commander, commander] : cands);
  const themes = auto.themes;
  let tribe = auto.tribe;
  let tribeWeight = auto.tribeWeight;
  if (commander) { const cc = commander.card._cls || (commander.card._cls = classify(commander.card)); for (const t of cc.tags) themes[t] = Math.max(themes[t] || 0, 0.8); }
  for (const t of pref.tags) themes[t] = 1;
  if (opts.tribe) { tribe = opts.tribe; tribeWeight = 1; }
  const tribeFinal = tribe || (commander && commander.card._cls.refs[0]) || null;

  // tierras: el número depende del estilo y de lo cara que salga la curva
  const st = emptyState();
  const chosen = new Map(); // id -> { card, n, why }
  // sinergias carta a carta: motores ↔ beneficiarias (ver src/synergy.js)
  const syn = synergyTracker(cands.map((x) => x.card));
  if (commander) syn.add(commander.card, 1);
  for (const b of opts.base || []) {
    if (b.card.isLand) continue;
    chosen.set(b.card.id, { card: b.card, n: b.n, why: [], fixed: true });
    addToState(st, b.card, b.n);
    syn.add(b.card, b.n);
  }
  // combos conocidos (Commander Spellbook) cuyas piezas están TODAS en tu colección
  const nameOf = new Map(pool.map((x) => [x.card.id, x.card.printedName || x.card.name]));
  const usable = new Set([...cands.map((x) => x.card.id), ...(commander ? [commander.card.id] : []), ...[...chosen.keys()]]);
  const combos = (opts.combos || KNOWN_COMBOS.filter((c) => format !== 'commander' || c.cmd !== false)).filter((c) => c.cards.length >= 2 && c.cards.every((id) => usable.has(id)));
  const inDeck = (id) => chosen.has(id) || (commander && commander.card.id === id);
  const comboFn = combos.length ? (card) => {
    let best = 0;
    let why = null;
    for (const c of combos) {
      if (!c.cards.includes(card.id)) continue;
      const have = c.cards.filter((id) => id !== card.id && inDeck(id)).length;
      // ya hay otras piezas: completar el combo vale mucho; si no, un empujón
      const v = (have ? 3 + 2.5 * have / (c.cards.length - 1) : 1) * (pref.power ? 1.6 : 1);
      if (v > best) { best = v; why = 'combo:' + c.cards.filter((id) => id !== card.id).map((id) => nameOf.get(id)).join(' + '); }
    }
    return { s: best, why: why ? [why] : [] };
  } : null;
  const noiseOf = new Map(cands.map((x) => [x.card.id, noise(x.card.id)]));
  const nonlandTarget = P.size - P.lands - (commander ? 1 : 0);
  const order = []; // orden en que se añadieron (para poder quitar la última)
  const pickOne = () => {
    let best = null;
    for (const x of cands) {
      const cur = chosen.get(x.card.id);
      const n = cur ? cur.n : 0;
      const legendCap = format === 'commander' ? 1 : x.card.isLegendary ? 2 : P.maxCopies;
      if (n >= Math.min(x.owned, legendCap)) continue;
      if (wantCrea != null && (x.card.isCreature ? st.creatures >= wantCrea : st.count - st.creatures >= wantSpells)) continue;
      const { s, why } = contextScore(x.card, st, P, themes, tribeFinal, style, format, n, noiseOf.get(x.card.id), tribe ? tribeWeight : 0.8, pref, syn, comboFn);
      if (!best || s > best.s) best = { x, s, why };
    }
    if (!best) return false;
    const cur = chosen.get(best.x.card.id);
    if (cur) cur.n++;
    else chosen.set(best.x.card.id, { card: best.x.card, n: 1, why: best.why });
    addToState(st, best.x.card, 1);
    syn.add(best.x.card, 1);
    order.push(best.x.card.id);
    return true;
  };
  while (st.count < nonlandTarget && pickOne());
  // curva más cara → una tierra más; muy barata → una menos (en Duelo), y se compensa con una carta
  const avgOf = () => [...chosen.values()].reduce((a, p) => a + (p.card.cmc || 0) * p.n, 0) / Math.max(1, st.count);
  let landCount = P.lands;
  if (format === '1v1' && st.count === nonlandTarget && !fixedLands && wantCrea == null) {
    const avg = avgOf();
    if (avg < 2.2 && pickOne()) landCount--;
    else if (avg > 3.4 && order.length) {
      const id = order.pop();
      const p = chosen.get(id);
      p.n--;
      addToState(st, p.card, -1);
      syn.add(p.card, -1);
      if (!p.n) chosen.delete(id);
      landCount++;
    }
  }
  const picks = [...chosen.values()];
  const missing = Math.max(0, P.size - landCount - (commander ? 1 : 0) - st.count);
  const lands = buildLands(exclude.size ? pool.filter((x) => !exclude.has(x.card.id)) : pool, ident, P, picks, { basics: opts.basics !== false, landCount });
  const landN = lands.nonbasic.reduce((a, l) => a + l.n, 0) + lands.basics.reduce((a, b) => a + b.n, 0);

  const warnings = [];
  if (missing) warnings.push(`Con tus cartas de ${ident.map((c) => ({ W: 'blanco', U: 'azul', B: 'negro', R: 'rojo', G: 'verde' })[c]).join(' y ') || 'estos colores'} faltan ${missing} cartas (sin contar tierras) para llegar a ${P.size}. Registra más cartas en tu colección o prueba otros colores.`);
  if (wantCrea != null && st.creatures < wantCrea) warnings.push(`Pediste ${wantCrea} criaturas, pero con tus cartas de estos colores sólo encajan ${st.creatures}.`);
  if (wantSpells != null && st.count - st.creatures < wantSpells) warnings.push(`Pediste ${wantSpells} hechizos (no criaturas), pero sólo encajan ${st.count - st.creatures}.`);
  for (const [r, q] of Object.entries(P.quota)) {
    const have = st.roles[r] || 0;
    if (have < q * 0.6 && r !== 'sweeper' && r !== 'counter' && ['removal', 'draw', 'ramp'].includes(r)) warnings.push(`Poca ${r === 'removal' ? 'eliminación' : r === 'draw' ? 'capacidad de robar cartas' : 'aceleración de maná'}: ${have} de ~${q} recomendadas.`);
  }
  if (landN < landCount) warnings.push(`Solo hay ${landN} tierras de ${landCount} recomendadas: añade tierras básicas de tus colores.`);
  if (format === 'commander' && !commander) warnings.push('No hay ninguna criatura legendaria en tu colección que pueda ser comandante.');

  return {
    format, style, colors: ident, template: (tpl || (format === 'commander' ? TEMPLATES.commander[0] : TEMPLATES['1v1'].find((t) => t.style === style))).id,
    commander: commander ? { card: commander.card, reason: opts.commander ? 'El comandante que elegiste' : 'Comandante elegido por lo bien que encaja con tu colección' } : null,
    power: pref.power, prefer: pref.tags, more: pref.more, avoid: pref.avoid,
    split: wantCrea != null ? { creatures: wantCrea, spells: wantSpells } : null,
    spells: picks.sort((a, b) => (a.card.cmc || 0) - (b.card.cmc || 0) || a.card.name.localeCompare(b.card.name)).map((p) => ({ card: p.card, n: p.n, reason: p.fixed ? 'Ya estaba en el mazo' : reasonOf(p.card, p.why) })),
    lands: lands.nonbasic,
    basics: lands.basics,
    themes: Object.keys(themes).sort((a, b) => themes[b] - themes[a]),
    // planes del mazo: qué cartas los ponen en marcha y cuáles se benefician
    synergy: syn.summary().map((x) => ({ axis: x.axis, label: x.label, enablers: x.enablers.map((e) => e.name), payoffs: x.payoffs.map((e) => e.name) })),
    // combos completos dentro del mazo
    combos: combos.filter((c) => c.cards.every(inDeck)).map((c) => ({ cards: c.cards.map((id) => nameOf.get(id)), result: c.result || [], steps: c.steps || '' })),
    tribe: tribeFinal && (tribe ? tribeWeight >= 0.5 : true) ? tribeFinal : null,
    stats: deckStats([...picks.map((p) => ({ card: p.card, n: p.n }))]),
    total: (commander ? 1 : 0) + st.count + landN,
    target: P.size,
    landTarget: landCount,
    warnings,
  };
}

/** Estadísticas de un mazo: curva, papeles, colores, criaturas… */
export function deckStats(list) {
  const out = { curve: { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 }, roles: {}, creatures: 0, spells: 0, lands: 0, pips: { W: 0, U: 0, B: 0, R: 0, G: 0 }, count: 0, avgCmc: 0 };
  let cmcSum = 0;
  for (const { card, n } of list) {
    out.count += n;
    if (card.isLand) { out.lands += n; continue; }
    const cls = card._cls || (card._cls = classify(card));
    out.curve[Math.min(6, Math.round(card.cmc || 0))] += n;
    cmcSum += (card.cmc || 0) * n;
    if (card.isCreature) out.creatures += n; else out.spells += n;
    for (const r of cls.roles) out.roles[r] = (out.roles[r] || 0) + n;
    for (const c of COLORS) out.pips[c] += ((card.manaCost || '').match(new RegExp(`\\{${c}(/[^}]*)?\\}`, 'g')) || []).length * n;
  }
  const nonland = out.count - out.lands;
  out.avgCmc = nonland ? Math.round((cmcSum / nonland) * 100) / 100 : 0;
  return out;
}

/**
 * Sugerencias para un mazo a medio hacer: las cartas de tu colección que mejor
 * encajan con lo que ya tiene (sin pasar de las copias que tienes).
 */
export function suggestCards(pool, current, opts = {}, k = 8) {
  const format = opts.format === 'commander' ? 'commander' : '1v1';
  const inDeck = new Map(current.map((c) => [c.card.id, c.n]));
  const sample = current.filter((c) => !c.card.isLand).map((c) => ({ card: c.card, owned: c.n }));
  const tpl = templateById(format, opts.template);
  const style = tpl && tpl.style ? tpl.style : opts.style && opts.style !== 'auto' ? opts.style : guessStyle(sample.length >= 8 ? sample : pool);
  const P = plan(format, style, opts.template);
  let ident = opts.colors && opts.colors.length ? opts.colors : COLORS.filter((c) => current.some((x) => (format === 'commander' ? x.card.colorIdentity || x.card.colors : x.card.colors || []).includes(c)));
  if (opts.commanderCard) ident = opts.commanderCard.colorIdentity || opts.commanderCard.colors || ident;
  const st = emptyState();
  for (const c of current) addToState(st, c.card, c.n);
  const { themes, tribe, tribeWeight } = themesOf(sample.length >= 6 ? sample : pool);
  const out = [];
  for (const x of pool) {
    if (x.card.isLand || isBasic(x.card) || !playable(x.card, format)) continue;
    if (ident.length && (!fitsIdentity(x.card, ident, format) || offColorMana(x.card, ident))) continue;
    const n = inDeck.get(x.card.id) || 0;
    const cap = format === 'commander' ? 1 : x.card.isLegendary ? 2 : P.maxCopies;
    if (n >= Math.min(x.owned, cap)) continue;
    const { s, why } = contextScore(x.card, st, P, themes, tribe, style, format, n, 0, tribeWeight);
    out.push({ card: x.card, score: s, reason: reasonOf(x.card, why) });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, k);
}

/** Avisos sobre un mazo hecho a mano (tierras, curva, eliminación…). */
export function deckAdvice(list, format = '1v1') {
  const s = deckStats(list);
  const size = format === 'commander' ? 100 : 60;
  const tips = [];
  if (s.count < size) tips.push(`Faltan ${size - s.count} cartas para llegar a ${size}.`);
  if (s.count > size && format === 'commander') tips.push(`Sobran ${s.count - size} cartas: en Commander son exactamente 100.`);
  const landPct = s.count ? s.lands / s.count : 0;
  if (s.count >= size * 0.6) {
    if (landPct < (format === 'commander' ? 0.33 : 0.36)) tips.push(`Pocas tierras (${s.lands}): lo normal son ~${format === 'commander' ? 36 : 24}.`);
    if (landPct > 0.46) tips.push(`Muchas tierras (${s.lands}): podrías quitar alguna.`);
    if ((s.roles.removal || 0) < (format === 'commander' ? 6 : 4)) tips.push('Poca eliminación: te costará frenar las amenazas del rival.');
    if (format === 'commander' && (s.roles.ramp || 0) < 7) tips.push('Poca aceleración de maná para Commander (~10 recomendadas).');
    if (s.avgCmc > (format === 'commander' ? 3.6 : 3.3)) tips.push(`Curva cara (media ${s.avgCmc}): añade cartas de 1-3 de maná.`);
  }
  return { stats: s, tips };
}

// ------------------------------------------------------------ informe de tu colección
export const TYPE_ES = [
  ['land', 'Tierras', (c) => c.isLand],
  ['creature', 'Criaturas', (c) => c.isCreature],
  ['artifact', 'Artefactos', (c) => /\bArtifact\b/.test(c.typeLine || '')],
  ['enchantment', 'Encantamientos', (c) => /\bEnchantment\b/.test(c.typeLine || '')],
  ['instant', 'Instantáneos', (c) => c.isInstant],
  ['sorcery', 'Conjuros', (c) => c.isSorcery],
  ['planeswalker', 'Planeswalkers', (c) => c.isPlaneswalker],
];
export const FUNC_ES = [
  ['ramp', 'Aceleración de maná'], ['draw', 'Robo'], ['removal', 'Eliminación'], ['sweeper', 'Barridas'],
  ['counter', 'Contrahechizos'], ['tokens', 'Crean fichas'], ['anthem', 'Potenciadores'], ['protection', 'Protección'], ['tutor', 'Tutores'],
];

/** ¿Puede ser comandante? (criatura legendaria o «puede ser tu comandante») */
export const canBeCommander = (c) => playable(c, 'commander') && c.isLegendary && (c.isCreature || /can be your commander/i.test(c.oracle || ''));

/**
 * Qué tienes en tu colección para un modo de juego: posibles comandantes (con
 * cuántas de tus cartas encajan en sus colores), cartas por tipo, por función y por color.
 */
export function collectionReport(pool, format = '1v1') {
  const fmt = format === 'commander' ? 'commander' : '1v1';
  const usable = pool.filter((x) => playable(x.card, fmt));
  const cap = (x) => Math.min(x.owned, fmt === 'commander' ? 1 : 4);
  const byType = Object.fromEntries(TYPE_ES.map(([k]) => [k, []]));
  const byFunc = Object.fromEntries(FUNC_ES.map(([k]) => [k, []]));
  const byColor = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
  for (const x of usable) {
    for (const [k, , f] of TYPE_ES) if (f(x.card)) byType[k].push(x);
    const cls = x.card._cls || (x.card._cls = classify(x.card));
    for (const [k] of FUNC_ES) if (cls.roles.has(k)) byFunc[k].push(x);
    if (!x.card.isLand) {
      const cols = x.card.colors || [];
      if (!cols.length) byColor.C += cap(x);
      for (const c of cols) byColor[c] += cap(x);
    }
  }
  const commanders = fmt === 'commander' ? usable.filter((x) => canBeCommander(x.card)).map((x) => {
    const ident = x.card.colorIdentity && x.card.colorIdentity.length ? x.card.colorIdentity : (x.card.colors || []);
    const fit = usable.filter((y) => y !== x && !y.card.isLand && fitsIdentity(y.card, ident, 'commander')).length;
    return { ...x, ident, fit };
  }).sort((a, b) => b.fit - a.fit) : [];
  const total = usable.reduce((a, x) => a + cap(x), 0);
  return { format: fmt, commanders, byType, byFunc, byColor, total, distinct: usable.length };
}

/**
 * Cuánto cubre una lista de cartas (tu colección o tu mazo) cada fila de una estructura.
 * list: [{ card, n }]. Devuelve las filas con have (lo que hay) y n (lo recomendado).
 */
export function templateCoverage(template, list) {
  const stats = deckStats(list);
  const special = { lands: stats.lands };
  const used = (template.rows || []).filter((r) => !['lands', 'plan', 'spells'].includes(r.key)).reduce((a, r) => a + Math.min(stats.roles[r.key] || 0, r.n), 0);
  special.plan = Math.max(0, stats.count - stats.lands - used);
  special.spells = stats.count - stats.lands;
  return template.rows.map((r) => ({ ...r, have: r.key in special ? special[r.key] : stats.roles[r.key] || 0 }));
}
