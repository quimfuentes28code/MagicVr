// Guía de las funciones de la app: qué hace cada cosa y cómo se usa.
// Se ve en el Grimorio («✨ Funciones») y, la primera vez que usas algo nuevo,
// sale una explicación corta (tipOnce).

import { h, clear } from './dom.js';

/** [icono, título, dónde está, pasos, nota] */
export const FEATURES = [
  ['🃏', 'Jugar sin cámara', 'Duelo o Commander → Contra un golem → «Tu mazo», o el botón «▶ Jugar sin cámara» dentro de un mazo.', [
    'Elige uno de tus mazos guardados. La app lo baraja y te roba 7 cartas.',
    '¿No te gusta la mano? «Hago mulligan»: se baraja y robas 7 otra vez; luego eliges qué cartas van debajo.',
    'Tu mano está abajo. Arrastra una carta hacia la mesa para jugarla, o tócala para ver sus botones: Jugar, Ver o Descartar. Las de borde verde se pueden jugar ya.',
    '«▾ Tu mano» la esconde para ver la mesa entera (en el móvil ocupa sitio). Se aparta sola mientras eliges objetivos o combates.',
    'Toca tu «Mazo» (o 📚) para robar, mirar las de arriba, buscar una carta, moler o barajar.',
    'Robar, descartar, buscar, adivinar y vigilar lo pide la propia carta: te sale una ventana para elegir.',
    'Antes de empezar puedes elegir el tapete (fondo de la mesa) o poner una foto tuya.',
  ], 'Las reglas son las mismas que con cartas de verdad. «Deshacer» devuelve la carta a tu mano.'],
  ['🔗', 'Importar un mazo desde un enlace', 'Biblioteca → Mis mazos → «📥 Importar mazo».', [
    'En la web de mazos (Moxfield, Archidekt, MTGGoldfish, TappedOut, Deckstats, MTGTop8, AetherHub o Scryfall), abre el mazo y copia la dirección de la página (Compartir → Copiar enlace).',
    'Pégala en el cuadro de arriba y pulsa «🔗 Traer mazo». También vale pegarla en el cuadro grande.',
    'Revisa la lista que aparece y el nombre, y pulsa «Importar».',
    'Se guardan las ediciones exactas del mazo (las mismas ilustraciones) cuando la web las da.',
    'Las cartas que no tienes no se añaden a tu colección: dentro del mazo, «🛒 Te faltan N» te dice cuáles son y cuánto cuestan.',
  ], 'Si un enlace no funciona: en la web del mazo usa «Exportar» → texto (formato Arena o MTGO), cópialo y pégalo en el cuadro grande. Funciona igual.'],
  ['📱', 'Escanear cartas en vertical', 'Biblioteca → «📱 Escanear un sobre», o «📱 En vertical» en Mi colección o dentro de un mazo.', [
    'Pensado para añadir cartas rápido con el móvil en una mano, por ejemplo al abrir un sobre.',
    'La cámara ocupa la parte de arriba; enseña las cartas una a una. Cada una reconocida se añade y suena.',
    'Abajo ves las últimas añadidas (con su precio), «Deshacer», «Buscar» (a mano) y «Listo».',
    'Para otra copia de la misma carta, quítala y vuelve a ponerla.',
  ], 'En iPhone gira el móvil tú: la pantalla se adapta. «🖥 Horizontal» vuelve a la vista normal.'],
  ['🌿', 'Decoración viva en la mesa', 'Ajustes → «🌿 Decoración viva en la mesa».', [
    'Durante la partida con cámara aparecen plantas, setas, mariposas, luciérnagas o una fuente encima de tu mesa de verdad.',
    'Se ajusta sola al ángulo y al tamaño de tu mesa usando tus cartas como medida: no hay que configurar nada.',
    'Puedes tocarla con el dedo de verdad (o con el dedo en la pantalla): las mariposas huyen, el agua salpica…',
    'Cambia en cada partida y se queda en los bordes para no tapar el juego.',
  ], 'Si tu móvil va justo, ponla en «Discreta» o «Apagada». Que reaccione a tu mano descarga unos 20 MB la primera vez.'],
  ['🌐', 'Traductor de cartas', 'Ajustes → «🌐 Traducir en la cámara…», o el botón «🌐 Traductor» al escanear.', [
    'Enseña una carta en otro idioma: encima aparece su texto traducido al idioma que elijas.',
    'El texto desaparece al quitar la carta o apartarla.',
  ], ''],
  ['🧙', 'Asistente de mazos', 'Biblioteca → «🧙 Creador de mazos».', [
    'Elige colores, estilo y formato: el asistente arma el mazo SOLO con cartas de tu colección.',
    'Busca sinergias (cartas que se ayudan entre sí) y combos conocidos, y te explica por qué elige cada carta.',
    'Las cartas que ya usas en otros mazos guardados no se cuentan (no puedes usar la misma carta física en dos mazos). Se puede cambiar en el propio creador.',
    'Dentro de un mazo, «🧠 Revisión IA» lo analiza y propone cambios con cartas que tienes (gratis, si está activada).',
  ], ''],
  ['📊', 'Estadísticas y álbum', 'Biblioteca → «📊 Estadísticas».', [
    'Valor de tu colección, las 10 cartas más caras, colores, tipos, curva de maná y rarezas.',
    'Álbum por colecciones: cuántas cartas tienes de cada edición y qué te falta para completarla.',
  ], ''],
  ['🎲', 'Probar mano y Te faltan', 'Dentro de cualquier mazo.', [
    '«🎲 Probar mano»: roba manos de prueba, haz mulligan y simula 1000 manos para ver cuántas tierras sueles robar.',
    '«🛒 Te faltan N»: las cartas del mazo que no tienes, con su precio y enlace para comprarlas.',
  ], ''],
];

/** La guía completa (para el Grimorio o una ventana). */
export function featureGuide({ open = null } = {}) {
  const box = h('div', { class: 'guide' });
  FEATURES.forEach(([ico, title, where, steps, note], i) => {
    const d = h('details', { class: 'guide-item', open: open === i || open === title });
    d.append(
      h('summary', {}, h('span', { class: 'guide-ico' }, ico), h('b', {}, title)),
      h('p', { class: 'guide-where' }, '📍 ', where),
      h('ol', {}, steps.map((t) => h('li', {}, t))),
      note ? h('p', { class: 'guide-note' }, '💡 ', note) : null,
    );
    box.append(d);
  });
  return box;
}

// ------------------------------------------------------------ explicaciones de una vez
const SEEN_KEY = 'mtgvr-tips-seen';
const seen = () => { try { return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || '[]')); } catch { return new Set(); } };
export function tipSeen(key) { return seen().has(key); }
export function markSeen(key) { try { const s = seen(); s.add(key); localStorage.setItem(SEEN_KEY, JSON.stringify([...s])); } catch { /* */ } }

/**
 * Explicación corta la primera vez que se usa algo. lines: frases (o nodos).
 * Devuelve true si la ha mostrado.
 */
export function tipOnce(key, title, lines, { parent = document.body, onClose = null } = {}) {
  if (tipSeen(key)) return false;
  markSeen(key);
  const box = h('div', { class: 'tip-once' });
  const close = () => { box.classList.add('closing'); setTimeout(() => box.remove(), 200); onClose && onClose(); };
  box.append(h('div', { class: 'tip-card parchment', role: 'dialog' },
    h('h3', {}, title),
    h('ul', {}, lines.map((t) => h('li', {}, t))),
    h('button', { class: 'act primary', onClick: close }, 'Entendido')));
  box.addEventListener('click', (e) => { if (e.target === box) close(); });
  parent.append(box);
  return true;
}

export function resetTips() { try { localStorage.removeItem(SEEN_KEY); } catch { /* */ } }
export { clear };
