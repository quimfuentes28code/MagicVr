// Iconos SVG dibujados a mano (trazo dorado) para la interfaz temática.

const P = {
  swords: '<path d="M4 4l9 9M4 4h4M4 4v4M20 4l-9 9M20 4h-4M20 4v4M8 15l-3 3 1.5 1.5 3-3M16 15l3 3-1.5 1.5-3-3"/>',
  crown: '<path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 10H5L3 8z"/><path d="M5 21h14"/>',
  book: '<path d="M4 5c3-1.5 5.5-1.5 8 0v14c-2.5-1.5-5-1.5-8 0V5zM20 5c-3-1.5-5.5-1.5-8 0v14c2.5-1.5 5-1.5 8 0V5z"/>',
  hat: '<path d="M12 2l4 10H8l4-10z"/><path d="M3 15c2-2 16-2 18 0-2 2-16 2-18 0z"/><circle cx="12" cy="8" r=".6"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  scroll: '<path d="M6 3h11a2 2 0 012 2v1h-3M6 3a2 2 0 00-2 2v13a3 3 0 003 3h10a2 2 0 002-2V6M6 3a2 2 0 012 2v14a2 2 0 01-2 2"/><path d="M11 9h5M11 13h5"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>',
  grimoire: '<rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M9 3v18M12 8h4M12 11h4"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z"/>',
  golem: '<rect x="6" y="4" width="12" height="10" rx="2"/><circle cx="9.5" cy="9" r="1"/><circle cx="14.5" cy="9" r="1"/><path d="M8 17h8l1 4H7l1-4zM12 1v3"/>',
  person: '<circle cx="12" cy="7" r="4"/><path d="M4 21c1-5 5-7 8-7s7 2 8 7"/>',
  link: '<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/>',
  portal: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  forth: '<path d="M9 5l7 7-7 7"/>',
  next: '<path d="M5 12h13M13 6l6 6-6 6"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  heart: '<path d="M12 21s-8-5.5-8-11a4.5 4.5 0 018-2.8A4.5 4.5 0 0120 10c0 5.5-8 11-8 11z"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  door: '<path d="M6 21V4a1 1 0 011-1h10a1 1 0 011 1v17M4 21h16"/><circle cx="14.5" cy="12" r=".8"/>',
  chest: '<path d="M3 10a4 4 0 014-4h10a4 4 0 014 4v9H3v-9z"/><path d="M3 12h18M10 12v3h4v-3"/><path d="M7 6V5M17 6V5"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"/><path d="M19 15l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7.7-2z"/>',
  camera: '<path d="M3 8a2 2 0 012-2h2.5l1.5-2h6l1.5 2H19a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V8z"/><circle cx="12" cy="13" r="3.5"/>',
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/>',
  refresh: '<path d="M20 11a8 8 0 00-14.5-4.5L4 8M4 4v4h4M4 13a8 8 0 0014.5 4.5L20 16M20 20v-4h-4"/>',
  filter: '<path d="M4 5h16l-6 7.5V19l-4 2v-8.5L4 5z"/>',
  sliders: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4.5" cy="6" r=".6"/><circle cx="4.5" cy="12" r=".6"/><circle cx="4.5" cy="18" r=".6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  warn: '<path d="M12 3.5L2.5 20h19L12 3.5z"/><path d="M12 10v4.5M12 17.3v.2"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M4 19h16"/>',
  chart: '<path d="M4 20h16M7 20v-6M12 20V8M17 20v-9"/>',
  trend: '<path d="M4 18l6-6 4 4 6-8M15 8h5v5"/>',
  chat: '<path d="M4 5h16v11H10l-5 4v-4H4V5z"/><path d="M8 9.5h8M8 12.5h5"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 01-8 0V4z"/><path d="M8 6H5a3 3 0 003 4M16 6h3a3 3 0 01-3 4M12 13v4M8.5 20h7M10 17h4"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="1.5"/><path d="M8 10.5V8a4 4 0 018 0v2.5M12 14.5v2.5"/>',
  unlock: '<rect x="5" y="10.5" width="14" height="10" rx="1.5"/><path d="M8 10.5V8a4 4 0 017.7-1.5M12 14.5v2.5"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5.5 5.5"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.5 3.5 5.5 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.5-3.5-8.5s1-6 3.5-8.5z"/>',
  news: '<path d="M5 5h12v14H6a2 2 0 01-2-2V5z"/><path d="M17 9h3v8a2 2 0 01-2 2M8 9h5M8 12h6M8 15h6"/>',
  bulb: '<path d="M9 17h6M10 20.5h4M12 3a6 6 0 00-3.5 10.9c.4.3.5.8.5 1.3V17h5v-1.8c0-.5.2-1 .6-1.3A6 6 0 0012 3z"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>',
  coin: '<circle cx="12" cy="12" r="8.5"/><path d="M15 8.6a4 4 0 100 6.8M7 10.8h6M7 13.2h6"/>',
  hourglass: '<path d="M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9"/>',
  gem: '<path d="M6 4h12l3 5-9 11L3 9l3-5z"/><path d="M3 9h18M9 4l3 5 3-5M12 20L9 9M12 20l3-11"/>',
  monitor: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M9 20h6M12 16v4"/>',
  save: '<path d="M5 4h11l3 3v13H5V4z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
  cart: '<path d="M3 4h2.5l2.2 11h10.6L20 7.5H6.4"/><circle cx="9" cy="19" r="1.3"/><circle cx="17" cy="19" r="1.3"/>',
  fire: '<path d="M12 21c-4 0-6.5-2.6-6.5-6 0-4 3.5-6 4-10 2.5 1.5 4 4 4 6.5 1-1 1.5-2 1.5-3.5 2 1.5 3.5 4.3 3.5 7 0 3.4-2.5 6-6.5 6z"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21"/>',
  people: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c.6-4 3.3-5.5 6-5.5s5.4 1.5 6 5.5"/><path d="M15.5 5a3 3 0 010 6M17.5 14.5c1.8.6 3 2.3 3.5 5.5"/>',
  sound: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4v-5z"/><path d="M15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11"/>',
  mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4v-5z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
  hand: '<path d="M8 13V6.5a1.5 1.5 0 013 0V11M11 11V4.5a1.5 1.5 0 013 0V11M14 11V6a1.5 1.5 0 013 0v7.5c0 4-2.5 7-6 7-2.5 0-4-1.2-5.5-3.5L3.8 13.6a1.4 1.4 0 012.3-1.6L8 14.5"/>',
  mountain: '<path d="M2.5 20l7-12 4 6.5 2.5-3.5 5.5 9H2.5z"/><path d="M7.7 11.2l1.8 1.3 1.5-1.3"/>',
  tree: '<path d="M12 3l6 8h-3l4 5H5l4-5H6l6-8zM12 16v5"/>',
  bolt: '<path d="M13 2.5L5 13.5h6l-1 8 8-11h-6l1-8z"/>',
  skull: '<path d="M12 3a7.5 7.5 0 00-5 13.1V19a1 1 0 001 1h8a1 1 0 001-1v-2.9A7.5 7.5 0 0012 3z"/><circle cx="9" cy="11.5" r="1.6"/><circle cx="15" cy="11.5" r="1.6"/><path d="M10.5 20v-2.5M13.5 20v-2.5"/>',
  shuffle: '<path d="M3 7h3.5c4 0 6 10 10 10H21M3 17h3.5c1.6 0 2.8-1.5 3.9-3.3M13.6 10.3C14.7 8.5 16 7 17.5 7H21M18 4l3 3-3 3M18 14l3 3-3 3"/>',
  forward: '<path d="M4 6l7 6-7 6V6zM12 6l7 6-7 6V6z"/>',
  vibrate: '<rect x="8" y="4" width="8" height="16" rx="1.5"/><path d="M4.5 8v8M19.5 8v8M2 10v4M22 10v4"/>',
  eyeoff: '<path d="M3 3l18 18M10.6 5.1A9.6 9.6 0 0112 5c6 0 10 7 10 7a17 17 0 01-3.2 3.9M6.4 6.5C3.6 8.3 2 12 2 12s4 7 10 7a9.5 9.5 0 004.6-1.2"/><path d="M9.9 9.9a3 3 0 004.2 4.2"/>',
  rec: '<circle cx="12" cy="12" r="5" fill="currentColor"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
  broom: '<path d="M19 4l-7.5 7.5M8.5 10.5l5 5-3 5.5c-2.5-.5-6-3-7.5-7.5l5.5-3z"/><path d="M6 17l2-2"/>',
  thumbup: '<path d="M7 11v9H4v-9h3zM7 11l4-7c1.5 0 2.5 1 2.2 2.6L12.6 10H19a2 2 0 012 2.3l-1.2 6A2 2 0 0117.8 20H7"/>',
  thumbdown: '<path d="M7 13V4H4v9h3zM7 13l4 7c1.5 0 2.5-1 2.2-2.6L12.6 14H19a2 2 0 002-2.3l-1.2-6A2 2 0 0017.8 4H7"/>',
  palette: '<path d="M12 3a9 9 0 000 18c1.2 0 1.8-.8 1.8-1.7 0-1.2-1-1.6-1-2.6 0-1 .8-1.7 1.8-1.7H17a4 4 0 004-4C21 6.6 17 3 12 3z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="14.5" cy="7" r="1"/>',
  clipboard: '<rect x="5" y="4.5" width="14" height="16.5" rx="1.5"/><path d="M9 4.5V3h6v1.5M8.5 10h7M8.5 13.5h7M8.5 17h4"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
  moon: '<path d="M19.5 14.5A8 8 0 019.5 4.5a8 8 0 1010 10z"/>',
  drop: '<path d="M12 3s6.5 7 6.5 11.5a6.5 6.5 0 01-13 0C5.5 10 12 3 12 3z"/>',
  wrench: '<path d="M14.5 4a5 5 0 00-4.7 6.6L3.5 17a2 2 0 002.9 2.9l6.4-6.3A5 5 0 0019.6 9l-3 1.4-2.4-.6-.6-2.4L15 4.4a5 5 0 00-.5-.4z"/>',
  brain: '<path d="M9 4a3 3 0 00-3 3 3 3 0 00-2 5 3 3 0 001 5 3 3 0 005 2V5a2 2 0 00-1-1zM15 4a3 3 0 013 3 3 3 0 012 5 3 3 0 01-1 5 3 3 0 01-5 2V5a2 2 0 011-1z"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="8.5" cy="8.5" r="1" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="15.5" cy="8.5" r="1" fill="currentColor"/><circle cx="8.5" cy="15.5" r="1" fill="currentColor"/>',
  wand: '<path d="M4 20L15 9M13.5 7.5l3 3"/><path d="M18 3v3M16.5 4.5h3M20 9v2M19 10h2M10 3v2M9 4h2"/>',
  dragon: '<path d="M4 18c3 0 4-3 4-6 0-4 3-7 7-7l2 2 4 1-3 3c0 6-4 9-10 9H4"/><path d="M14 7.5h.2M8 12c2 0 4 1 5 3"/>',
  party: '<path d="M4 20l4.5-12 7.5 7.5L4 20z"/><path d="M14 4v2M18 6l-1.5 1.5M20 10h-2M12 8c1-1 1.5-2.5 1-4M16 12c1-1 2.5-1.5 4-1"/>',
  star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8L12 3.5z"/>',
  cards: '<rect x="3" y="6" width="11" height="15" rx="1.5" transform="rotate(-8 8 13)"/><rect x="10" y="3" width="11" height="15" rx="1.5" transform="rotate(8 15 10)"/>',
};

export function icon(name, cls = '') {
  const span = document.createElement('span');
  span.className = 'ico ' + cls;
  span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${P[name] || ''}</svg>`;
  return span;
}

// Emoticonos que aún aparecen en textos de la interfaz → icono dibujado equivalente.
// h()/append() los sustituyen al vuelo, así la app nunca enseña emojis del sistema.
const EMOJI = {
  '✨': 'sparkle', '✦': 'sparkle', '🔥': 'fire', '👑': 'crown', '🔗': 'link', '⚙': 'gear', '🛠': 'wrench',
  '⚠': 'warn', '✔': 'check', '💡': 'bulb', '🏆': 'trophy', '🎯': 'target', '📷': 'camera', '📱': 'phone',
  '📳': 'vibrate', '🔒': 'lock', '🔓': 'unlock', '⏳': 'hourglass', '🎙': 'mic', '💎': 'gem', '🔄': 'refresh',
  '⚔': 'swords', '⚡': 'bolt', '😵': 'skull', '🪦': 'skull', '⚰': 'skull', '☠': 'skull', '💀': 'skull',
  '👥': 'people', '🧙': 'hat', '🎓': 'hat', '🃏': 'cards', '🥞': 'cards', '📚': 'book', '📖': 'book',
  '📜': 'scroll', '👁': 'eye', '🙈': 'eyeoff', '🔎': 'search', '🔍': 'search', '⚲': 'search', '🔀': 'shuffle',
  '🎲': 'dice', '🔊': 'sound', '🔇': 'mute', '🖥': 'monitor', '⏩': 'forward', '⏹': 'stop', '🔴': 'rec',
  '💬': 'chat', '✋': 'hand', '🌐': 'globe', '✕': 'close', '✖': 'close', '⛰': 'mountain', '🏔': 'mountain',
  '🌲': 'tree', '🌳': 'tree', '🌿': 'tree', '💾': 'save', '🧹': 'broom', '🐉': 'dragon', '🎉': 'party',
  '🧠': 'brain', '👍': 'thumbup', '👎': 'thumbdown', '➖': 'minus', '➕': 'plus', '★': 'star', '⭐': 'star',
  '💶': 'coin', '☾': 'moon', '☀': 'sun', '💧': 'drop', '♥': 'heart', '📰': 'news', '📊': 'chart',
  '📈': 'trend', '🛒': 'cart', '📥': 'download', '🎨': 'palette', '📋': 'clipboard', '☰': 'list', '▦': 'grid',
};
const EMOJI_SRC = `(${Object.keys(EMOJI).join('|')})\\uFE0F?( ?)`;
const EMOJI_RE = new RegExp(EMOJI_SRC, 'gu');
const EMOJI_TEST = new RegExp(EMOJI_SRC, 'u');

/** ¿El texto lleva algún emoticono conocido? */
export function hasEmoji(str) {
  return EMOJI_TEST.test(str);
}

/** Quita los emoticonos (para sitios donde no cabe un icono: <option>, títulos…). */
export function stripEmoji(str) {
  return str.replace(EMOJI_RE, '');
}

/** Parte un texto en nodos: texto normal + iconos en lugar de los emoticonos. */
export function iconize(str) {
  const out = [];
  let last = 0;
  for (const m of str.matchAll(EMOJI_RE)) {
    if (m.index > last) out.push(document.createTextNode(str.slice(last, m.index)));
    out.push(icon(EMOJI[m[1]], 'ico-e' + (m[2] ? ' ico-l' : '')));
    last = m.index + m[0].length;
  }
  if (last < str.length) out.push(document.createTextNode(str.slice(last)));
  return out;
}
