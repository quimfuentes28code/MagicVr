// Panel de ajustes por pestañas: Partida, Sonido, Pantalla, Mesa y General.
// Se abre desde la partida (⚙) y desde el menú principal.

import { h, clear, sheet, toast } from './dom.js';
import { pref, setPref, resetPrefs } from '../settings.js';
import { soundOn, setSound, sfx } from './sfx.js';
import { musicOn, setMusic, musicVolume, setMusicVolume } from './music.js';
import { LANGS, resolveLang } from '../translate.js';
import { PLAYMATS, customPlaymat } from './playmat.js';
import { resetTips } from './guide.js';

export const TABS = {
  game: '🎲 Partida',
  sound: '🔊 Sonido',
  screen: '🖥 Pantalla',
  table: '📷 Mesa',
  general: '↺ General',
};

const pct = (v) => Math.round(v * 100) + ' %';

/**
 * opts:
 *   tab        pestaña inicial
 *   gameExtra  () => elementos extra arriba de «Partida» (acciones de la partida en curso)
 *   tableTab   () => elementos de la pestaña «Mesa» (en partida: ajustes de la mesa)
 *   onResetTable () => borrar la colocación de la mesa
 */
export function openSettings({ tab = 'sound', gameExtra = null, tableTab = null, onResetTable = null } = {}) {
  let close;
  let current = TABS[tab] ? tab : 'sound';
  const body = h('div', { class: 'settings-panel' });

  const toggle = (label, val, set) => h('label', { class: 'toggle' },
    h('input', { type: 'checkbox', checked: !!val, onChange: (e) => { set(e.target.checked); render(); } }), label);
  const seg = (opts, cur, set) => h('div', { class: 'seg' },
    Object.entries(opts).map(([k, l]) => h('button', { class: 'sigil-opt' + (String(cur) === String(k) ? ' on' : ''), onClick: () => { set(k); render(); } }, l)));
  const slider = (label, value, min, max, step, onInput, show = pct) => {
    const out = h('b', {}, show(value));
    return h('label', { class: 'slider' }, h('span', {}, label, out),
      h('input', { type: 'range', min, max, step, value, onInput: (e) => { const v = +e.target.value; out.textContent = show(v); onInput(v); } }));
  };

  const sections = {
    game: () => [
      gameExtra ? gameExtra(() => close()) : null,
      h('div', { class: 'field-label' }, 'Velocidad de los golems'),
      seg({ slow: 'Lenta', normal: 'Normal', fast: 'Rápida' }, pref('botSpeed'), (v) => setPref('botSpeed', v)),
      toggle('🎓 Modo experto (sin avisos de aprendiz ni explicaciones largas)', pref('expert'), (v) => setPref('expert', v)),
      toggle('⏩ Pasar fases solas cuando no tengas nada que hacer', pref('autoPass'), (v) => setPref('autoPass', v)),
      pref('autoPass') ? h('p', { class: 'muted set-note' }, 'Sin maná disponible y sin tierra por jugar, el turno avanza solo (también el combate si no puedes atacar). Tus cartas en la mano no las ve la app: si quieres jugar algo gratis, desactívalo.') : null,
      toggle('⚠ Avisar antes de pasar si te queda maná o criaturas sin atacar', pref('warnPass'), (v) => setPref('warnPass', v)),
      h('div', { class: 'field-label' }, 'Partidas online'),
      toggle('💬 Ocultar los mensajes rápidos del rival', pref('muteEmotes'), (v) => setPref('muteEmotes', v)),
      h('div', { class: 'field-label' }, 'Reloj de turno (online)'),
      seg({ 0: 'Sin reloj', 60: '1 min', 120: '2 min', 180: '3 min', 300: '5 min' }, pref('turnTimer'), (v) => setPref('turnTimer', +v)),
      h('p', { class: 'muted set-note' }, 'Lo decide quien abre el portal. Si a alguien se le acaba el tiempo, su turno pasa solo.'),
    ],
    sound: () => [
      toggle('🔇 Silenciar todo', pref('muted'), (v) => setPref('muted', v)),
      slider('Volumen general', pref('master'), 0, 1, 0.05, (v) => setPref('master', v)),
      h('div', { class: 'field-label' }, 'Música'),
      toggle('Música de fondo', musicOn(), (v) => setMusic(v)),
      slider('Volumen de la música', musicVolume(), 0.05, 1, 0.05, (v) => setMusicVolume(v)),
      h('div', { class: 'field-label' }, 'Efectos'),
      toggle('Efectos de sonido', soundOn(), (v) => setSound(v)),
      slider('Volumen de los efectos', pref('sfxVol'), 0, 1, 0.05, (v) => { setPref('sfxVol', v); sfx('click'); }),
    ],
    screen: () => [
      h('div', { class: 'field-label' }, 'Calidad de los efectos'),
      seg({ high: 'Alta', medium: 'Media', low: 'Baja (ahorra batería)' }, pref('effects'), (v) => setPref('effects', v)),
      h('p', { class: 'muted set-note' }, pref('effects') === 'low' ? 'Sin partículas, hechizos animados, hologramas ni temblores.' : pref('effects') === 'medium' ? 'Menos partículas y sin temblores de pantalla.' : 'Todos los efectos.'),
      slider('Tamaño del texto y los botones', pref('uiScale'), 0.9, 1.3, 0.05, (v) => setPref('uiScale', v)),
      toggle('📳 Vibración', pref('vibration'), (v) => setPref('vibration', v)),
      toggle('Reducir animaciones', pref('reduceMotion'), (v) => setPref('reduceMotion', v)),
      h('div', { class: 'field-label' }, 'Realidad aumentada'),
      h('label', { class: 'slider' }, h('span', {}, '🌿 Decoración viva en la mesa'),
        h('select', { class: 'field-input', onChange: (e) => setPref('decor', Number(e.target.value)) },
          [[0, 'Apagada'], [1, 'Discreta'], [2, 'Normal'], [3, 'Mucha']].map(([v, l]) => h('option', { value: v, selected: Number(pref('decor')) === v }, l)))),
      pref('decor') ? h('p', { class: 'muted small' }, 'Plantas, setas, bichos o una fuente que crecen en los huecos libres de tu mesa, a tamaño real. Se colocan solas en cuanto la cámara ve una carta, y cada partida cambian.') : null,
      pref('decor') ? toggle('✋ Que reaccione a tu mano (la primera vez descarga unos 20 MB)', pref('decorHands') !== false, (v) => setPref('decorHands', v)) : null,
      h('div', { class: 'field-label' }, 'Traductor de cartas'),
      toggle('🌐 Traducir en la cámara el texto de la carta que enseñas', pref('translate'), (v) => setPref('translate', v)),
      pref('translate') ? h('label', { class: 'slider' }, h('span', {}, 'Idioma'),
        h('select', { class: 'field-input', onChange: (e) => setPref('translateLang', e.target.value) },
          Object.entries(LANGS).map(([k, l]) => h('option', { value: k, selected: pref('translateLang') === k }, k === 'auto' ? `${l} (${LANGS[resolveLang('auto')]})` : l)))) : null,
      h('p', { class: 'muted set-note' }, 'Tapa el nombre, el tipo y el texto de la carta reconocida con su traducción oficial. El español y el inglés funcionan sin conexión; los demás idiomas necesitan internet la primera vez.'),
      h('div', { class: 'field-label' }, 'Jugar sin cámara'),
      h('label', { class: 'slider' }, h('span', {}, '🎴 Tapete'),
        h('select', { class: 'field-input', onChange: (e) => setPref('playmat', e.target.value) },
          PLAYMATS.filter(([id]) => id !== 'custom' || customPlaymat()).map(([id, label]) => h('option', { value: id, selected: (pref('playmat') || 'bosque') === id }, label)))),
      h('p', { class: 'muted set-note' }, 'Para poner una foto tuya: Duelo → Contra un golem → elige un mazo → «Mi foto».'),
    ],
    table: () => (tableTab ? tableTab(() => close()) : [h('p', { class: 'muted' }, 'Abre una partida para ajustar la mesa.')]),
    general: () => [
      h('p', { class: 'set-note' }, '¿Quieres volver a ver las explicaciones que salen la primera vez que usas algo?'),
      h('div', { class: 'actions' }, h('button', { class: 'act', onClick: () => { resetTips(); toast('Las explicaciones volverán a salir.', 'info'); } }, 'Volver a ver las explicaciones')),
      h('p', { class: 'set-note' }, 'Vuelve a dejarlo todo como venía de fábrica.'),
      h('div', { class: 'actions' },
        h('button', { class: 'act', onClick: () => {
          if (!confirm('¿Restablecer los ajustes de sonido, pantalla y partida?')) return;
          resetPrefs();
          setMusic(true); setMusicVolume(0.5); setSound(true);
          toast('Ajustes restablecidos.', 'info');
          render();
        } }, 'Restablecer ajustes'),
        onResetTable ? h('button', { class: 'act danger', onClick: () => {
          if (!confirm('¿Borrar la colocación de la mesa (zonas, círculo, perspectiva y pantalla partida)? Tendrás que volver a ajustarla.')) return;
          onResetTable();
          close();
        } }, 'Restablecer la mesa') : null),
    ],
  };

  function render() {
    clear(body).append(
      h('h3', {}, 'Ajustes'),
      h('div', { class: 'set-tabs' }, Object.entries(TABS).map(([k, l]) => h('button', { class: 'sigil-opt' + (k === current ? ' on' : ''), onClick: () => { current = k; render(); } }, l))),
      h('div', { class: 'set-section' }, sections[current]()),
      h('button', { class: 'act primary', style: { marginTop: '12px' }, onClick: () => close() }, 'Hecho'),
    );
  }
  render();
  close = sheet(body);
  return close;
}
