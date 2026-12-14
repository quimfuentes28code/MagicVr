// Perfil del jugador (estilo «perfil de invocador»): fondo, foto con marco, rango,
// lema, cartas para presumir y las más usadas. El tuyo se puede personalizar; el de
// los demás se abre tocando su nombre en la clasificación.

import { h, clear, sheet, lightbox, toast } from './dom.js';
import { icon } from './icons.js';
import { currentUser, publicProfile, updateProfile, leaderboard } from '../account.js';
import { tierOf, FRAMES, frameOk, artUrl, cardUrl, imgIdOf, winrate } from '../profile.js';
import { getLibrary } from './library.js';

/** Foto de perfil (arte de una carta) con su marco. */
export function avatarEl(p, size = 'm') {
  const src = artUrl(p && p.avatar);
  return h('div', { class: `pf-ava pf-${size} pf-frame-${(p && p.frame) || 'basico'}` },
    src ? h('img', { src, alt: '', loading: 'lazy' }) : h('span', { class: 'pf-ava-empty' }, icon('person')));
}

function tierBadge(rating) {
  const t = tierOf(rating);
  return h('span', { class: 'pf-tier', style: `--tier:${t.color}` }, icon('crown'), t.name);
}

const zoom = (id, name) => lightbox(h('div', { class: 'pf-zoom' }, h('img', { src: cardUrl(id, 'large'), alt: name || '' }), name ? h('p', {}, name) : null));

/** Ficha completa de un perfil. own: es el tuyo (se puede editar). */
export function profileView(p, { own = false, onEdit = null, onOpen = null } = {}) {
  const t = tierOf(p.rating);
  const wr = winrate(p.wins, p.losses);
  const st = p.stats || {};
  const banner = artUrl(p.banner);
  const show = (p.showcase || []).filter((x) => x && x.i);
  const top = (p.top_cards || []).filter((x) => x && x.i);
  return h('div', { class: 'pf' },
    h('div', { class: 'pf-banner', style: banner ? `background-image:url("${banner}")` : '' },
      h('div', { class: 'pf-banner-fade' }),
      h('div', { class: 'pf-head' },
        avatarEl(p, 'l'),
        h('div', { class: 'pf-id' },
          h('h2', { class: 'pf-name' }, p.username),
          p.motto ? h('p', { class: 'pf-motto' }, `«${p.motto}»`) : own ? h('p', { class: 'pf-motto muted' }, 'Sin lema todavía') : null,
          h('div', { class: 'pf-badges' }, tierBadge(p.rating), p.rank ? h('span', { class: 'pf-rank' }, `#${p.rank} en la clasificación`) : null)),
        own && onEdit ? h('button', { class: 'gem small pf-edit', onClick: onEdit }, icon('palette'), 'Personalizar') : null)),
    h('div', { class: 'pf-stats' },
      h('div', { class: 'pf-stat big', style: `--tier:${t.color}` }, h('b', {}, p.rating ?? 0), h('span', {}, 'Puntuación competitiva'),
        t.next ? h('small', {}, `${t.toNext} para ${t.next.name}`) : h('small', {}, 'Rango máximo')),
      h('div', { class: 'pf-stat' }, h('b', {}, `${p.wins || 0}V · ${p.losses || 0}D`), h('span', {}, wr == null ? 'Sin rankeds' : `${wr} % de victorias`)),
      h('div', { class: 'pf-stat' }, h('b', {}, st.cards ?? '—'), h('span', {}, 'Cartas en su colección')),
      h('div', { class: 'pf-stat' }, h('b', {}, st.decks ?? '—'), h('span', {}, 'Mazos'))),
    h('section', { class: 'pf-sec' },
      h('h3', {}, icon('star'), own ? 'Tus cartas para presumir' : 'Cartas para presumir'),
      show.length
        ? h('div', { class: 'pf-show' }, show.map((x) => h('button', { class: 'pf-showcard', onClick: () => zoom(x.i, x.n) }, h('img', { src: cardUrl(x.i), alt: x.n, loading: 'lazy' }))))
        : h('p', { class: 'muted' }, own ? 'Elige hasta 3 cartas de tu colección en «Personalizar».' : 'Todavía no ha elegido ninguna.')),
    h('section', { class: 'pf-sec' },
      h('h3', {}, icon('fire'), 'Las más usadas en sus mazos'),
      top.length
        ? h('div', { class: 'pf-top' }, top.map((x) => h('button', { class: 'pf-topcard', onClick: () => zoom(x.i, x.n) },
          h('img', { src: artUrl(x.i), alt: '', loading: 'lazy' }), h('span', {}, x.n), h('small', {}, `en ${x.c} mazo${x.c > 1 ? 's' : ''}`))))
        : h('p', { class: 'muted' }, own ? 'Aparecerán cuando guardes mazos.' : 'Todavía no tiene mazos.')),
    onOpen ? leaderboardEl(p.id, onOpen) : null);
}

/** Clasificación: cada jugador se abre tocándolo. */
export function leaderboardEl(meId, onOpen) {
  const box = h('section', { class: 'pf-sec pf-board' }, h('h3', {}, icon('trophy'), 'Clasificación'), h('p', { class: 'muted' }, 'Cargando…'));
  leaderboard(30).then((rows) => {
    clear(box).append(h('h3', {}, icon('trophy'), 'Clasificación'),
      h('ol', { class: 'pf-lb' }, rows.map((r, i) => h('li', {},
        h('button', { class: 'pf-lbrow' + (r.id && r.id === meId ? ' me' : ''), onClick: () => onOpen(r) },
          h('span', { class: 'pf-pos' }, i + 1), avatarEl(r, 's'),
          h('b', {}, r.username), tierBadge(r.rating),
          h('span', { class: 'pf-lbpts' }, `${r.rating} pts · ${r.wins}V/${r.losses}D`))))));
  }).catch(() => clear(box));
  return box;
}

/** Pantalla con el perfil de otro jugador. */
export function openPlayer({ app, subScreen, onBack, row }) {
  const me = currentUser();
  const body = h('div', { class: 'panel pf-panel' }, h('p', { class: 'muted' }, 'Cargando perfil…'));
  clear(app).append(subScreen(row.username, onBack, body));
  publicProfile(row.id ? { id: row.id } : { username: row.username })
    .then((p) => clear(body).append(profileView(p, { own: !!me && me.id === p.id })))
    .catch((e) => clear(body).append(h('p', { class: 'warn' }, e.message)));
}

// ------------------------------------------------------------ editor

/** Cartas que tienes (colección y sobres), una por ilustración. */
function ownedCards() {
  const lib = getLibrary();
  const seen = new Map();
  for (const e of [...Object.values(lib.collection || {}), ...Object.values(lib.virtual || {})]) {
    const i = imgIdOf(e && e.image);
    if (!i || seen.has(i)) continue;
    seen.set(i, { i, n: e.printed || e.name, name: e.name, type: e.type || '' });
  }
  return [...seen.values()].sort((a, b) => a.n.localeCompare(b.n));
}

/** Elegir una carta de tu colección. */
function chooseCard(title, onPick, { art = false } = {}) {
  const all = ownedCards();
  const grid = h('div', { class: 'pf-pick' });
  const input = h('input', { class: 'field-input', type: 'search', placeholder: 'Busca en tu colección…', autocomplete: 'off' });
  let close;
  const paint = () => {
    const q = input.value.trim().toLowerCase();
    const list = all.filter((c) => !q || c.n.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)).slice(0, 60);
    clear(grid).append(list.length ? list.map((c) => h('button', { class: 'pf-pickcard' + (art ? ' art' : ''), title: c.n, onClick: () => { close(); onPick(c); } },
      h('img', { src: art ? artUrl(c.i) : cardUrl(c.i, 'small'), alt: c.n, loading: 'lazy' }), art ? h('span', {}, c.n) : null))
      : h('p', { class: 'muted' }, all.length ? 'Ninguna carta tuya con ese nombre.' : 'Tu colección está vacía: escanea o añade cartas primero.'));
  };
  input.addEventListener('input', paint);
  close = sheet(h('div', { class: 'pf-picker' }, h('h3', {}, title), input, grid), { className: 'pf-sheet' });
  paint();
  setTimeout(() => input.focus(), 60);
}

/** Editor del perfil: foto, fondo, marco, lema y cartas para presumir. */
export function editProfile(onDone) {
  const u = currentUser();
  const draft = { avatar: u.avatar || null, banner: u.banner || null, frame: u.frame || 'basico', motto: u.motto || '', showcase: [...(u.showcase || [])] };
  const box = h('div', { class: 'pf-editor' });
  let close;
  const paint = () => {
    const motto = h('input', { class: 'field-input', maxLength: 60, placeholder: 'Tu lema (hasta 60 letras)', value: draft.motto });
    motto.addEventListener('input', () => { draft.motto = motto.value; });
    clear(box).append(
      h('h3', {}, 'Personaliza tu perfil'),
      h('div', { class: 'pf-preview' }, profileMini({ ...u, ...draft })),
      h('div', { class: 'field-label' }, 'Foto de perfil'),
      h('div', { class: 'row-btns' },
        h('button', { class: 'act small primary', onClick: () => chooseCard('Elige tu foto de perfil', (c) => { draft.avatar = c.i; paint(); }, { art: true }) }, 'Elegir carta'),
        draft.avatar ? h('button', { class: 'act small', onClick: () => { draft.avatar = null; paint(); } }, 'Quitar') : null),
      h('div', { class: 'field-label' }, 'Fondo del perfil'),
      h('div', { class: 'row-btns' },
        h('button', { class: 'act small primary', onClick: () => chooseCard('Elige el fondo de tu perfil', (c) => { draft.banner = c.i; paint(); }, { art: true }) }, 'Elegir carta'),
        draft.banner ? h('button', { class: 'act small', onClick: () => { draft.banner = null; paint(); } }, 'Quitar') : null),
      h('div', { class: 'field-label' }, 'Marco'),
      h('div', { class: 'pf-frames' }, FRAMES.map((f) => {
        const ok = frameOk(f.id, u.rating);
        return h('button', { class: 'pf-frameopt' + (draft.frame === f.id ? ' on' : '') + (ok ? '' : ' locked'), disabled: !ok,
          title: ok ? f.name : `Se gana con ${f.min} puntos de clasificatoria`, onClick: () => { draft.frame = f.id; paint(); } },
          avatarEl({ avatar: draft.avatar, frame: f.id }, 's'), h('span', {}, f.name), ok ? null : h('small', {}, icon('lock'), `${f.min} pts`));
      })),
      h('div', { class: 'field-label' }, 'Lema'), motto,
      h('div', { class: 'field-label' }, 'Cartas para presumir (hasta 3)'),
      h('div', { class: 'pf-slots' }, [0, 1, 2].map((k) => {
        const x = draft.showcase[k];
        return x
          ? h('div', { class: 'pf-slot' }, h('img', { src: cardUrl(x.i, 'small'), alt: x.n }), h('button', { class: 'act small', onClick: () => { draft.showcase.splice(k, 1); paint(); } }, 'Quitar'))
          : h('button', { class: 'pf-slot empty', onClick: () => chooseCard('Elige una carta para presumir', (c) => { draft.showcase = [...draft.showcase.filter((s) => s.i !== c.i), { i: c.i, n: c.n }].slice(0, 3); paint(); }) }, icon('plus'), 'Añadir');
      })),
      h('div', { class: 'row-btns pf-save' },
        h('button', { class: 'act', onClick: () => close() }, 'Cancelar'),
        h('button', { class: 'gem', onClick: async (ev) => {
          ev.target.disabled = true;
          try { await updateProfile(draft); toast('Perfil guardado.', 'info'); close(); onDone && onDone(); } catch (e) { toast(e.message, 'warn'); ev.target.disabled = false; }
        } }, 'Guardar')));
  };
  close = sheet(box, { className: 'pf-sheet' });
  paint();
}

/** Vista previa pequeña (en el editor). */
function profileMini(p) {
  const banner = artUrl(p.banner);
  return h('div', { class: 'pf-mini', style: banner ? `background-image:url("${banner}")` : '' },
    h('div', { class: 'pf-banner-fade' }),
    h('div', { class: 'pf-head' }, avatarEl(p, 'm'), h('div', { class: 'pf-id' }, h('b', { class: 'pf-name' }, p.username), p.motto ? h('p', { class: 'pf-motto' }, `«${p.motto}»`) : null, tierBadge(p.rating))));
}
