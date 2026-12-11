// Orientación de la pantalla. La app va en horizontal, salvo el escáner en vertical
// (para añadir cartas rápido con el móvil en la mano, por ejemplo al abrir un sobre).

import { Capacitor } from '@capacitor/core';

const native = () => { try { return Capacitor.isNativePlatform(); } catch { return false; } };

/** 'portrait' | 'landscape'. Devuelve true si se ha podido fijar. */
export async function lockOrientation(kind) {
  document.body.classList.toggle('allow-portrait', kind === 'portrait');
  try {
    if (native()) {
      const { ScreenOrientation } = await import('@capacitor/screen-orientation');
      await ScreenOrientation.lock({ orientation: kind });
      return true;
    }
    await screen.orientation?.lock?.(kind);
    return true;
  } catch {
    return false; // el navegador no deja (p. ej. sin pantalla completa): basta con girar el móvil
  }
}

export const isPortrait = () => window.innerHeight > window.innerWidth;
