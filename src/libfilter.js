// Filtros y orden de la colección (sin DOM, para poder probarlos).
// Cada entrada: { name, printed, type (línea de tipo en inglés), cmc, colors, legendary, n }.

export const SORTS = [
  ['recent', 'Recién añadidas'],
  ['name', 'Nombre (A-Z)'],
  ['priceDesc', 'Precio: de mayor a menor'],
  ['priceAsc', 'Precio: de menor a mayor'],
  ['cmcAsc', 'Coste de maná: de menor a mayor'],
  ['cmcDesc', 'Coste de maná: de mayor a menor'],
  ['qty', 'Más copias primero'],
];

export const TYPES = [
  ['creature', 'Criaturas', /Creature/],
  ['instant', 'Instantáneos', /Instant/],
  ['sorcery', 'Conjuros', /Sorcery/],
  ['artifact', 'Artefactos', /Artifact/],
  ['enchantment', 'Encantamientos', /Enchantment/],
  ['planeswalker', 'Planeswalkers', /Planeswalker/],
  ['land', 'Tierras', /Land/],
  ['legendary', 'Legendarias', null],
  ['foil', '✨ Foil', null],
];

export const COLORS = [['W', 'Blanco'], ['U', 'Azul'], ['B', 'Negro'], ['R', 'Rojo'], ['G', 'Verde'], ['C', 'Incoloras'], ['M', 'Multicolor']];

// coste de maná: 0..6 y «7+» (las tierras tienen coste 0)
export const CMCS = ['0', '1', '2', '3', '4', '5', '6', '7+'];

export const PRICES = [
  ['p0', '< 1 €', 0, 1],
  ['p1', '1–5 €', 1, 5],
  ['p5', '5–20 €', 5, 20],
  ['p20', '> 20 €', 20, Infinity],
];

export const emptyFilter = () => ({ q: '', sort: 'recent', cmc: [], types: [], colors: [], prices: [] });
export const activeCount = (f) => f.cmc.length + f.types.length + f.colors.length + f.prices.length;

export const fold = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const name = (e) => e.printed || e.name || '';

function typeOk(e, key) {
  if (key === 'legendary') return !!e.legendary || /Legendary/.test(e.type || '');
  if (key === 'foil') return (e.foil || 0) > 0;
  const t = TYPES.find(([k]) => k === key);
  return t ? t[2].test(e.type || '') : false;
}
function colorOk(e, key) {
  const c = e.colors || [];
  if (key === 'C') return c.length === 0;
  if (key === 'M') return c.length > 1;
  return c.includes(key);
}
function cmcOk(e, key) {
  const v = Math.floor(e.cmc || 0);
  return key === '7+' ? v >= 7 : v === +key;
}

/**
 * Filtra y ordena. list: [[clave, entrada], …] en orden de inserción (lo más antiguo primero).
 * priceOf(entrada) → euros o null (sin precio todavía / sin conexión).
 * Dentro de cada grupo de filtros basta con cumplir uno (O); entre grupos, todos (Y).
 */
// Tipos en español → inglés, para buscar «nutria», «dragón», «artefacto»… en la línea de tipo
const TYPE_ES = {
  criatura: 'creature', tierra: 'land', instantaneo: 'instant', conjuro: 'sorcery', encantamiento: 'enchantment', artefacto: 'artifact', legendaria: 'legendary', legendario: 'legendary', aura: 'aura', equipo: 'equipment', vehiculo: 'vehicle', batalla: 'battle',
  nutria: 'otter', raton: 'mouse', rana: 'frog', conejo: 'rabbit', ardilla: 'squirrel', murcielago: 'bat', lagarto: 'lizard', ave: 'bird', pajaro: 'bird', zorro: 'fox', gato: 'cat', perro: 'dog', lobo: 'wolf', oso: 'bear', mapache: 'raccoon', tejon: 'badger', comadreja: 'weasel', hurón: 'ferret', huron: 'ferret', serpiente: 'snake', arana: 'spider', insecto: 'insect', pez: 'fish', tiburon: 'shark', pulpo: 'octopus', cangrejo: 'crab', tortuga: 'turtle', caballo: 'horse', elefante: 'elephant', simio: 'ape', mono: 'monkey', jabali: 'boar', cabra: 'goat', buey: 'ox', hipogrifo: 'hippogriff', grifo: 'griffin', fenix: 'phoenix', hidra: 'hydra', dinosaurio: 'dinosaur', dragon: 'dragon', angel: 'angel', demonio: 'demon', diablo: 'devil', elfo: 'elf', enano: 'dwarf', trasgo: 'goblin', duende: 'goblin', orco: 'orc', trol: 'troll', gigante: 'giant', zombi: 'zombie', vampiro: 'vampire', esqueleto: 'skeleton', espiritu: 'spirit', humano: 'human', mago: 'wizard', hechicero: 'warlock', clerigo: 'cleric', guerrero: 'warrior', soldado: 'soldier', caballero: 'knight', picaro: 'rogue', explorador: 'scout', druida: 'druid', chaman: 'shaman', monje: 'monk', asesino: 'assassin', pirata: 'pirate', merfolk: 'merfolk', tritón: 'merfolk', triton: 'merfolk', elemental: 'elemental', bestia: 'beast', horror: 'horror', golem: 'golem', construccion: 'construct', constructo: 'construct', thopter: 'thopter', faerie: 'faerie', hada: 'faerie', avatar: 'avatar', dios: 'god', ninja: 'ninja', samurai: 'samurai', fantasma: 'spirit', sapo: 'frog', abeja: 'insect', escarabajo: 'beetle', lagartija: 'lizard', salamandra: 'salamander', rata: 'rat', erizo: 'hedgehog',
};
const typeTerm = (k) => (TYPE_ES[k] || (k.length >= 4 && k.endsWith('s') ? TYPE_ES[k.slice(0, -1)] || TYPE_ES[k.slice(0, -2)] : null));

export function applyFilter(list, f, priceOf = () => null) {
  const k = fold(f.q.trim());
  const tk = k ? typeTerm(k) : null;
  let out = list.filter(([, e]) => {
    if (k && !fold(e.name + ' ' + (e.printed || '')).includes(k) && !(k.length >= 3 && fold(e.type || '').includes(tk || k))) return false;
    if (f.types.length && !f.types.some((t) => typeOk(e, t))) return false;
    if (f.colors.length && !f.colors.some((c) => colorOk(e, c))) return false;
    if (f.cmc.length && !f.cmc.some((c) => cmcOk(e, c))) return false;
    if (f.prices.length) {
      const p = priceOf(e);
      if (p == null) return false;
      if (!f.prices.some((id) => { const r = PRICES.find(([x]) => x === id); return r && p >= r[2] && p < r[3]; })) return false;
    }
    return true;
  });
  const byName = (a, b) => name(a[1]).localeCompare(name(b[1]));
  // sin precio, siempre al final
  const pr = (e, desc) => { const p = priceOf(e); return p == null ? (desc ? -1 : Infinity) : p; };
  const idx = new Map(list.map(([key], i) => [key, i]));
  const cmp = {
    recent: (a, b) => idx.get(b[0]) - idx.get(a[0]),
    name: byName,
    priceDesc: (a, b) => pr(b[1], true) - pr(a[1], true) || byName(a, b),
    priceAsc: (a, b) => pr(a[1], false) - pr(b[1], false) || byName(a, b),
    cmcAsc: (a, b) => (a[1].cmc || 0) - (b[1].cmc || 0) || byName(a, b),
    cmcDesc: (a, b) => (b[1].cmc || 0) - (a[1].cmc || 0) || byName(a, b),
    qty: (a, b) => (b[1].n || 1) - (a[1].n || 1) || byName(a, b),
  }[f.sort] || byName;
  out = out.slice().sort(cmp);
  return out;
}

/** Página `page` (desde 0) de una lista con `per` elementos por página. */
export function paginate(list, page, per) {
  const pages = Math.max(1, Math.ceil(list.length / per));
  const p = Math.max(0, Math.min(pages - 1, page | 0));
  return { items: list.slice(p * per, p * per + per), page: p, pages };
}

/** Cuántas cartas distintas hay de cada tipo, color y coste (para los contadores de los filtros). */
export function filterCounts(list) {
  const out = { types: {}, colors: {}, cmc: {} };
  for (const [, e] of list) {
    for (const [id] of TYPES) if (typeOk(e, id)) out.types[id] = (out.types[id] || 0) + 1;
    for (const [id] of COLORS) if (colorOk(e, id)) out.colors[id] = (out.colors[id] || 0) + 1;
    for (const id of CMCS) if (cmcOk(e, id)) out.cmc[id] = (out.cmc[id] || 0) + 1;
  }
  return out;
}
