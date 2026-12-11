// Seguimiento de la mano con la cámara (MediaPipe Hand Landmarker), para que la
// decoración de la mesa reaccione a tu dedo de verdad.
//
// Se carga sólo cuando hace falta y desde internet (el motor pesa ~15 MB y el
// modelo ~8 MB: no van dentro de la app). Sin conexión, la decoración sigue
// funcionando y responde a los toques en la pantalla.

const VERSION = '1.3.0';
const WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/wasm`;
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

let loading = null;
let failed = false;

/** Carga el detector (una vez). Devuelve null si no se puede. */
export function loadHands() {
  if (failed) return Promise.resolve(null);
  if (loading) return loading;
  loading = (async () => {
    try {
      const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
      const files = await FilesetResolver.forVisionTasks(WASM);
      const make = (delegate) => HandLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: MODEL, delegate },
        runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: 0.5, minTrackingConfidence: 0.5,
      });
      try { return await make('GPU'); } catch { return await make('CPU'); }
    } catch (e) {
      console.warn('Seguimiento de la mano no disponible:', e);
      failed = true;
      return null;
    }
  })();
  return loading;
}

/**
 * Manos en un fotograma del vídeo: [{ tip: {x,y} (índice), pts: [{x,y}×21] }]
 * en coordenadas 0..1 del fotograma.
 */
export function detectHands(det, video, now = performance.now()) {
  if (!det || !video.videoWidth) return [];
  let r;
  try { r = det.detectForVideo(video, now); } catch { return []; }
  return (r.landmarks || []).map((lm) => ({ tip: lm[8], pts: lm }));
}

/** Pares de puntos que forman los dedos y la palma (para tapar la decoración con tu mano). */
export const HAND_BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];
export const PALM = [0, 1, 5, 9, 13, 17];
