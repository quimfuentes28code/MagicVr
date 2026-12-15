// Progreso del jugador: el Camino del Aprendiz (5 batallas contra bots que desbloquean
// el resto de la app), el oro y las victorias. Va dentro de la biblioteca, así que se
// sincroniza con el perfil igual que los mazos. Sin DOM, para poder probarlo.

/** Las 5 batallas del camino. Las 4 primeras basta con terminarlas; al jefe hay que ganarle. */
// Retrato de cada rival: el arte de un personaje característico de Magic (Scryfall, art_crop).
const ART = (p) => `https://cards.scryfall.io/art_crop/front/${p}.jpg`;

export const CAMPAIGN = [
  {
    id: 'golem', portrait: ART('0/5/055a00a2-0df2-4f49-ac51-e33dfaf7ee85'), // Karn, Silver Golem
    name: 'Golem de entrenamiento', title: 'El primer paso', color: 'G', level: 'easy', reward: 100,
    blurb: 'Un golem de musgo que sólo sabe atacar. Aprende a bajar tierras, invocar criaturas y atacar.',
    tip: 'Juega una tierra cada turno y lanza criaturas: ¡ataca cuando el golem no pueda bloquear!',
  },
  {
    id: 'witch', portrait: ART('e/f/efbb7256-9337-4183-8bda-a419f3f2c501'), // Liliana of the Veil
    name: 'Bruja del Pantano', title: 'Sombras en la ciénaga', color: 'B', level: 'easy', reward: 150,
    blurb: 'Destruye criaturas y roba vida. Aprende a no poner todos los huevos en la misma cesta.',
    tip: 'Si te destruye una criatura, no pasa nada: sigue presionando con varias pequeñas.',
  },
  {
    id: 'pyro', portrait: ART('4/0/40cb22c8-cb03-45c9-bb0e-b8cabdcc43cd'), // Chandra, Torch of Defiance
    name: 'Piromante Errante', title: 'Fuego en el paso', color: 'R', level: 'normal', reward: 150,
    blurb: 'Rápido y agresivo: hechizos de daño directo y criaturas con prisa.',
    tip: 'Bloquea con criaturas grandes y guarda vidas: el rojo se queda sin fuerza si la partida se alarga.',
  },
  {
    id: 'archivist', portrait: ART('c/8/c8817585-0d32-4d56-9142-0d29512e86a9'), // Jace, the Mind Sculptor
    name: 'Archivista de la Torre', title: 'La biblioteca prohibida', color: 'U', level: 'normal', reward: 200,
    blurb: 'Roba cartas, contrarresta y vuela. Aprende a jugar alrededor de la pila.',
    tip: 'Cuando tenga maná abierto, quizá guarde un contrahechizo: juega primero tu carta menos importante.',
  },
  {
    id: 'warden', portrait: ART('d/6/d608df31-bcc6-4fec-89f1-5cefe5c2ec99'), // Gideon Jura
    name: 'Señor de la Ciudadela', title: 'El guardián de las puertas', color: 'W', level: 'easy', reward: 500, boss: true,
    blurb: 'El jefe del camino. Véncele para abrir las puertas de Invoka: duelos libres, Commander, partidas online y la tienda.',
    tip: 'Empiezas con 30 vidas: tienes margen. Usa todo lo que has aprendido.',
    myLife: 30,
  },
];
export const CAMPAIGN_LEN = CAMPAIGN.length;

/** Oro por partida ganada fuera del camino. */
export const WIN_GOLD = { bot: 50, online: 100, ranked: 100 };

export const emptyProgress = () => ({ campaign: 0, legacy: false, gold: 0, wins: 0, games: 0 });

export function normProgress(p) {
  const e = emptyProgress();
  if (!p || typeof p !== 'object') return e;
  return {
    campaign: Math.max(0, Math.min(CAMPAIGN_LEN, p.campaign | 0)),
    legacy: !!p.legacy,
    gold: Math.max(0, p.gold | 0),
    wins: Math.max(0, p.wins | 0),
    games: Math.max(0, p.games | 0),
  };
}

/** ¿Está desbloqueado el resto de la app? */
export const unlocked = (p) => !!p && (p.legacy || p.campaign >= CAMPAIGN_LEN);

/** Siguiente batalla del camino (o null si ya está completo). */
export const nextStage = (p) => (p && p.campaign < CAMPAIGN_LEN ? CAMPAIGN[p.campaign] : null);

/**
 * Resultado de una batalla del camino. stage: índice; won: ¿has ganado?
 * Devuelve { progress, passed, gold, unlockedNow }.
 */
export function campaignResult(p, stage, won) {
  const cur = normProgress(p);
  const st = CAMPAIGN[stage];
  const out = { ...cur, games: cur.games + 1, wins: cur.wins + (won ? 1 : 0) };
  const passed = !!st && stage === cur.campaign && (won || !st.boss);
  let gold = 0;
  if (passed) { out.campaign = stage + 1; gold = st.reward; }
  else if (won && st && stage < cur.campaign) gold = WIN_GOLD.bot; // repetir una ya superada
  out.gold += gold;
  return { progress: out, passed, gold, unlockedNow: passed && out.campaign >= CAMPAIGN_LEN && !cur.legacy };
}

/** Partida normal terminada (kind: 'bot' | 'online' | 'ranked'). */
export function gameResult(p, kind, won) {
  const cur = normProgress(p);
  const gold = won ? WIN_GOLD[kind] || 0 : 0;
  return { progress: { ...cur, games: cur.games + 1, wins: cur.wins + (won ? 1 : 0), gold: cur.gold + gold }, gold };
}

/** Une el progreso de dos dispositivos: lo mayor de cada cosa. */
export function mergeProgress(a, b) {
  const x = normProgress(a);
  const y = normProgress(b);
  return {
    campaign: Math.max(x.campaign, y.campaign),
    legacy: x.legacy || y.legacy,
    gold: Math.max(x.gold, y.gold),
    wins: Math.max(x.wins, y.wins),
    games: Math.max(x.games, y.games),
  };
}

/** Progreso de una biblioteca: si es de antes de existir el camino y ya tenía algo, queda desbloqueada. */
export function progressOf(lib, usedBefore = false) {
  if (lib && lib.progress) return normProgress(lib.progress);
  const had = !!lib && ((lib.decks && lib.decks.length > 0) || Object.keys(lib.collection || {}).length > 0);
  return { ...emptyProgress(), legacy: had || usedBefore };
}
