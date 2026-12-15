// Nueva interfaz: barra de navegación arriba, pantalla de inicio con noticias, redes y
// el Camino del Aprendiz (5 batallas que desbloquean el resto), y la pantalla «Jugar».

import { h, clear, sheet, toast } from './dom.js';
import { icon } from './icons.js';
import { CAMPAIGN, CAMPAIGN_LEN, unlocked, nextStage } from '../progress.js';
import { currentUser, onAccountChange } from '../account.js';
import { artUrl } from '../profile.js';
import { loadNews, cachedNews, artOf, SOCIAL, unseenCount, markSeen } from '../news.js';

const BG = { home: './bg/home.webp', path: './bg/path.webp', library: './bg/library.webp' };
export const bgUrl = (k) => BG[k] || BG.home;

const NAV = [
  ['home', 'Inicio', 'door'],
  ['play', 'Jugar', 'swords'],
  ['path', 'Camino', 'flag'],
  ['library', 'Biblioteca', 'book'],
  ['decks', 'Mazos', 'cards'],
  ['shop', 'Tienda', 'chest'],
  ['grimoire', 'Grimorio', 'grimoire'],
];
// lo que se abre sin haber terminado el camino
const FREE = new Set(['home', 'profile', 'decks', 'path', 'library', 'grimoire']);

export const LOCK_MSG = (p) => `Se desbloquea al completar el Camino del Aprendiz (${p.campaign}/${CAMPAIGN_LEN}).`;

/** Logotipo pequeño de la barra. */
function brand() {
  return h('div', { class: 'hub-brand' }, h('span', { class: 'hub-logo' }, 'Invoka'), h('span', { class: 'hub-ar' }, 'AR'));
}

/** Moneda de oro (SVG). */
const COIN = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#f2c14e" stroke="#8a5a12" stroke-width="1.5"/><circle cx="12" cy="12" r="6.5" fill="none" stroke="#b07a1c" stroke-width="1.2"/><path d="M9 12l3-4 3 4-3 4z" fill="#fff2b8"/></svg>';
export const coin = () => h('i', { class: 'coin', html: COIN });

/**
 * Barra de navegación. nav: { progress, active, go(id), settings() }.
 */
export function navBar({ progress, active, go, settings, newsBadge = 0 }) {
  const open = unlocked(progress);
  return h('header', { class: 'hub-nav' },
    brand(),
    h('nav', { class: 'hub-tabs' }, NAV.map(([id, label, ic]) => {
      const locked = !open && !FREE.has(id);
      return h('button', {
        class: 'hub-tab' + (active === id ? ' on' : '') + (locked ? ' locked' : ''),
        title: locked ? LOCK_MSG(progress) : label,
        onClick: () => (locked ? toast(LOCK_MSG(progress), 'info') : go(id)),
      }, h('span', { class: 'hub-ic' }, icon(ic), locked ? h('b', { class: 'hub-lock' }, '🔒') : null, id === 'home' && newsBadge ? h('b', { class: 'hub-dot' }, newsBadge) : null), h('span', { class: 'hub-lb' }, label));
    })),
    h('div', { class: 'hub-right' },
      h('div', { class: 'hub-gold', title: 'Oro: lo ganas en cada victoria. Pronto podrás gastarlo en la tienda.' }, coin(), h('b', {}, progress.gold.toLocaleString('es-ES'))),
      h('button', { class: 'hub-gear hub-prof' + (active === 'profile' ? ' on' : ''), title: 'Perfil', 'aria-label': 'Perfil', onClick: () => go('profile') }, profilePic()),
      h('button', { class: 'hub-gear', title: 'Ajustes', 'aria-label': 'Ajustes', onClick: settings }, icon('gear'))));
}

/** Tu foto de perfil en la barra; la silueta sólo si no tienes foto puesta. */
function picOf() {
  const src = artUrl(currentUser()?.avatar);
  if (!src) return icon('person');
  return h('img', { class: 'hub-prof-img', src, alt: '', onError: (ev) => ev.target.replaceWith(icon('person')) });
}
function profilePic() {
  const box = h('span', { class: 'hub-prof-pic' }, picOf());
  let shown = currentUser()?.avatar || null;
  // la sesión carga después y la foto se puede cambiar: se actualiza sola
  const off = onAccountChange(() => {
    if (!box.isConnected) { off(); return; }
    const now = currentUser()?.avatar || null;
    if (now !== shown) { shown = now; box.replaceChildren(picOf()); }
  });
  return box;
}

/** Pantalla con fondo pintado y la barra. */
export function hubScreen({ bg = 'home', cls = '', nav, body }) {
  return h('div', { class: 'screen hub ' + cls },
    h('div', { class: 'hub-bgimg', style: { backgroundImage: `url("${bgUrl(bg)}")` } }), h('div', { class: 'hub-shade' }),
    navBar(nav), h('main', { class: 'hub-main' }, body));
}

// ------------------------------------------------------------ noticias
function newsSlide(n) {
  return h('article', { class: 'hub-slide' },
    h('div', { class: 'hub-slide-art', style: n.art ? { backgroundImage: `url("${artOf(n.art)}")` } : {} }),
    h('div', { class: 'hub-slide-text' },
      h('span', { class: 'hub-tag' }, n.tag || 'Noticias'),
      h('h3', {}, n.title),
      h('p', {}, n.text),
      n.url ? h('a', { class: 'hub-more', href: n.url, target: '_blank', rel: 'noopener noreferrer' }, '¡Más información!') : null));
}

function carousel(items) {
  let i = 0;
  const track = h('div', { class: 'hub-track' });
  const dots = h('div', { class: 'hub-dots' });
  let timer = null;
  const paint = () => {
    clear(track).append(newsSlide(items[i]));
    clear(dots).append(...items.map((_, k) => h('button', { class: 'hub-dotb' + (k === i ? ' on' : ''), 'aria-label': `Noticia ${k + 1}`, onClick: () => { i = k; restart(); } })));
  };
  const go = (d) => { i = (i + d + items.length) % items.length; restart(); };
  const restart = () => { paint(); clearInterval(timer); timer = setInterval(() => { if (!track.isConnected) { clearInterval(timer); return; } i = (i + 1) % items.length; paint(); }, 7000); };
  let tx = null;
  const box = h('section', { class: 'hub-hero' },
    h('div', { class: 'hub-hero-head' }, h('span', {}, '✦ Noticias de Invoka')),
    track,
    items.length > 1 ? h('button', { class: 'hub-arrow l', 'aria-label': 'Anterior', onClick: () => go(-1) }, '‹') : null,
    items.length > 1 ? h('button', { class: 'hub-arrow r', 'aria-label': 'Siguiente', onClick: () => go(1) }, '›') : null,
    dots);
  box.addEventListener('touchstart', (e) => { tx = e.touches[0].clientX; }, { passive: true });
  box.addEventListener('touchend', (e) => { if (tx == null) return; const dx = e.changedTouches[0].clientX - tx; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); tx = null; });
  restart();
  return box;
}

export function newsSheet(items) {
  markSeen(items);
  sheet(h('div', { class: 'hub-news' },
    h('h3', {}, '📰 Canal de noticias'),
    h('p', { class: 'muted' }, 'Actualizaciones y novedades de Invoka AR.'),
    items.map((n) => h('div', { class: 'hub-news-item' },
      n.art ? h('div', { class: 'hub-news-art', style: { backgroundImage: `url("${artOf(n.art)}")` } }) : null,
      h('div', {},
        h('small', { class: 'muted' }, [n.tag, n.date && new Date(n.date).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })].filter(Boolean).join(' · ')),
        h('h4', {}, n.title),
        h('p', {}, n.text),
        n.url ? h('a', { href: n.url, target: '_blank', rel: 'noopener noreferrer' }, 'Más información ↗') : null))),
    h('p', { class: 'muted', style: { fontSize: '12px', marginTop: '12px' } }, 'Fondos: Albert Bierstadt, Thomas Cole y John Martin (pinturas de dominio público). Ilustraciones de cartas: Wizards of the Coast, vía Scryfall.')));
}

const SOCIAL_LABEL = { discord: ['Discord', '#5865f2'], instagram: ['Instagram', '#d6249f'], tiktok: ['TikTok', '#111'], youtube: ['YouTube', '#e62117'], x: ['X', '#111'] };

function socialSheet() {
  const links = Object.entries(SOCIAL).filter(([, u]) => u);
  sheet(h('div', {},
    h('h3', {}, '🌐 Redes sociales'),
    links.length
      ? h('div', { class: 'actions' }, links.map(([k, u]) => h('a', { class: 'act', href: u, target: '_blank', rel: 'noopener noreferrer', style: { '--soc': SOCIAL_LABEL[k][1] } }, SOCIAL_LABEL[k][0] + ' ↗')))
      : h('p', { class: 'muted' }, 'Muy pronto: aquí estarán el Discord y las redes de Invoka AR.')));
}

function sideCard({ cls, title, sub, art, onClick, badge = 0 }) {
  return h('button', { class: 'hub-card ' + cls, onClick },
    h('div', { class: 'hub-card-art', style: art ? { backgroundImage: `url("${artOf(art)}")` } : {} }),
    h('div', { class: 'hub-card-text' }, h('b', {}, title), h('span', {}, sub)),
    badge ? h('i', { class: 'hub-badge' }, badge) : null,
    h('span', { class: 'hub-chev' }, '›'));
}

// ------------------------------------------------------------ camino
/** Fila con las 5 batallas del camino. */
export function pathTrack(progress, onNode) {
  return h('div', { class: 'hub-path' }, CAMPAIGN.map((st, i) => {
    const done = progress.campaign > i;
    const cur = progress.campaign === i;
    const state = done ? 'done' : cur ? 'next' : 'locked';
    return h('button', {
      class: `hub-node ${state}` + (st.boss ? ' boss' : ''),
      title: `${i + 1}. ${st.name}`,
      onClick: () => onNode(i, state),
    },
      h('span', { class: 'hub-node-top' }, done ? '✔' : `${i + 1}/${CAMPAIGN_LEN}`),
      h('span', { class: 'hub-node-medal', 'data-c': st.color }, rivalFace(st)),
      h('span', { class: 'hub-node-reward' }, coin(), st.reward),
      h('span', { class: 'hub-node-name' }, st.name));
  }));
}

/**
 * Pantalla de inicio.
 * a: { progress, go(id), settings(), play(), stage(i), tutorial() }
 */
export function homeScreen(app, a) {
  const p = a.progress;
  const items = cachedNews();
  const heroBox = h('div', { class: 'hub-hero-wrap' }, carousel(items));
  const news = sideCard({ cls: 'news', title: 'Canal de noticias', sub: 'Actualizaciones del juego', art: 'Ancestral Recall', onClick: () => { newsSheet(items); }, badge: unseenCount(items) });
  const side = h('aside', { class: 'hub-side' },
    sideCard({ cls: 'discord', title: 'Comunidad en Discord', sub: SOCIAL.discord ? 'Únete y juega con otros' : 'Muy pronto', art: 'Council of the Absolute', onClick: () => (SOCIAL.discord ? window.open(SOCIAL.discord, '_blank', 'noopener') : toast('El Discord de Invoka abrirá muy pronto.', 'info')) }),
    sideCard({ cls: 'social', title: 'Redes sociales', sub: 'Síguenos', art: 'Messenger Falcons', onClick: socialSheet }),
    news);
  const st = nextStage(p);
  const open = unlocked(p);
  const playLabel = open ? 'Jugar' : st.boss ? '¡Al jefe!' : 'Jugar';
  const playSub = open ? null : `Camino del Aprendiz · ${p.campaign + 1}/${CAMPAIGN_LEN}: ${st.name}`;
  const foot = h('footer', { class: 'hub-foot' },
    h('div', { class: 'hub-foot-path' },
      h('div', { class: 'hub-foot-title' }, open && !p.legacy ? '✔ Camino del Aprendiz completado' : open ? 'Camino del Aprendiz' : `Camino del Aprendiz · completa las 5 batallas para desbloquearlo todo`),
      pathTrack(p, (i, state) => (state === 'locked' ? toast('Primero supera las batallas anteriores.', 'info') : a.stage(i)))),
    h('button', { class: 'hub-play', onClick: a.play }, h('span', {}, playLabel), playSub ? h('small', {}, playSub) : null));
  clear(app).append(hubScreen({
    bg: 'home', cls: 'hub-home',
    nav: { progress: p, active: 'home', go: a.go, settings: a.settings, newsBadge: unseenCount(items) },
    body: h('div', { class: 'hub-home-grid' }, heroBox, side, foot),
  }));
  // noticias frescas (si han cambiado, se repinta el carrusel)
  loadNews().then((fresh) => {
    if (!heroBox.isConnected || JSON.stringify(fresh) === JSON.stringify(items)) return;
    homeScreen(app, a);
  });
}

/** Cara del rival en el círculo: su retrato (personaje de Magic) o, si no carga, el icono. */
function rivalFace(st) {
  const fallback = st.boss ? icon('crown') : icon('golem');
  if (!st.portrait) return fallback;
  return h('img', { class: 'hub-face', src: st.portrait, alt: st.name, loading: 'lazy', decoding: 'async',
    onError: (ev) => ev.target.replaceWith(fallback) });
}

/** Pantalla «Camino del Aprendiz»: las 5 batallas con su explicación. */
export function pathScreen(app, a) {
  const p = a.progress;
  const list = h('div', { class: 'hub-stages' }, CAMPAIGN.map((st, i) => {
    const done = p.campaign > i;
    const cur = p.campaign === i;
    return h('div', { class: 'hub-stage parchment' + (done ? ' done' : cur ? ' next' : ' locked') + (st.boss ? ' boss' : '') },
      h('div', { class: 'hub-stage-medal', 'data-c': st.color }, rivalFace(st)),
      h('div', { class: 'hub-stage-body' },
        h('small', {}, `Batalla ${i + 1} · ${st.title}`),
        h('h3', {}, st.name),
        h('p', {}, st.blurb),
        h('p', { class: 'muted' }, st.boss ? 'Hay que ganarle para completar el camino.' : 'Basta con terminar la partida (ganes o pierdas).')),
      h('div', { class: 'hub-stage-act' },
        h('span', { class: 'hub-node-reward' }, coin(), st.reward),
        done ? h('button', { class: 'act small', onClick: () => a.stage(i) }, 'Repetir')
          : cur ? h('button', { class: 'act primary', onClick: () => a.stage(i) }, st.boss ? '¡Desafiar!' : '¡Jugar!')
            : h('span', { class: 'muted' }, '🔒')));
  }));
  clear(app).append(hubScreen({
    bg: 'path', cls: 'hub-pathscreen',
    nav: { progress: p, active: 'path', go: a.go, settings: a.settings },
    body: h('div', { class: 'hub-page' },
      h('div', { class: 'hub-page-head' },
        h('h2', {}, 'Camino del Aprendiz'),
        h('p', {}, unlocked(p) ? 'Ya tienes todo desbloqueado. Puedes repetir cualquier batalla cuando quieras (ganarla da oro).' : 'Cinco batallas contra rivales cada vez más listos. Al superarlas se desbloquean los duelos libres, Commander, el juego online y la tienda.'),
        h('button', { class: 'act small', onClick: a.tutorial }, '🎓 Tutorial guiado (opcional)')),
      list),
  }));
}

/** Pantalla «Jugar»: los modos (con el camino completado). */
export function playScreen(app, a) {
  const p = a.progress;
  const mode = (cls, title, sub, art, onClick, tag = null) => h('button', { class: 'hub-mode ' + cls, onClick },
    h('div', { class: 'hub-mode-art', style: { backgroundImage: `url("${artOf(art)}")` } }),
    h('div', { class: 'hub-mode-text' }, tag ? h('span', { class: 'hub-tag' }, tag) : null, h('h3', {}, title), h('p', {}, sub)));
  clear(app).append(hubScreen({
    bg: 'path', cls: 'hub-playscreen',
    nav: { progress: p, active: 'play', go: a.go, settings: a.settings },
    body: h('div', { class: 'hub-page' },
      h('div', { class: 'hub-page-head' }, h('h2', {}, 'Jugar')),
      h('div', { class: 'hub-modes' },
        mode('duel', 'Duelo', '1 contra 1 · 20 vidas. Contra un golem, con amigos o clasificatoria.', 'Lightning Bolt', a.duel),
        mode('cmd', 'Commander', 'Hasta 4 jugadores · 40 vidas.', 'Atraxa, Praetors\' Voice', a.commander),
        mode('path', 'Camino del Aprendiz', `${Math.min(p.campaign, CAMPAIGN_LEN)}/${CAMPAIGN_LEN} batallas · repite las que quieras`, 'Serra Angel', () => a.go('path')),
        mode('table', 'Ajustar mesa', 'Coloca las zonas de tu mesa con la cámara.', 'Sol Ring', a.calibrate))),
  }));
}
