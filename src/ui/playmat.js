// Tapetes para jugar sin cámara: fondos dibujados (sin imágenes que descargar)
// o una foto tuya.

import { pref } from '../settings.js';

export const PLAYMATS = [
  ['arcano', 'Arcano', 'Runas y niebla violeta'],
  ['bosque', 'Bosque', 'Fieltro verde de musgo'],
  ['oceano', 'Océano', 'Azul profundo con reflejos'],
  ['volcan', 'Volcán', 'Roca oscura con brasas'],
  ['pergamino', 'Pergamino', 'Mesa de biblioteca antigua'],
  ['marmol', 'Mármol', 'Piedra blanca y gris'],
  ['noche', 'Noche estrellada', 'Cielo con estrellas'],
  ['custom', 'Mi foto', 'Una imagen tuya'],
];
const IMG_KEY = 'mtgvr-playmat-img';

export function customPlaymat() { try { return localStorage.getItem(IMG_KEY) || ''; } catch { return ''; } }

/** Guarda una foto como tapete (reducida a JPEG para que quepa en el dispositivo). */
export function setCustomPlaymat(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      const data = c.toDataURL('image/jpeg', 0.82);
      try { localStorage.setItem(IMG_KEY, data); resolve(data); } catch (e) { reject(new Error('La imagen es demasiado grande para guardarla.')); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No se ha podido abrir la imagen.')); };
    img.src = url;
  });
}

/** Pone el tapete elegido de fondo (sólo se ve cuando no se usa la cámara). */
export function applyPlaymat(el) {
  const id = pref('playmat') || 'bosque';
  el.dataset.mat = id;
  const img = id === 'custom' ? customPlaymat() : '';
  if (img) el.style.setProperty('--mat-img', `url("${img}")`); else el.style.removeProperty('--mat-img');
}
