// Sinergias carta a carta: qué cartas PONEN EN MARCHA un plan («motores») y
// cuáles SACAN PROVECHO de él («beneficiarias»). Una carta que crea fichas vale
// más si en el mazo hay otra que gana algo por cada ficha, y al revés: la que
// gana por cada ficha no hace nada sin cartas que las creen.
// Lógica pura (sin pantalla): la usa src/deckbuilder.js.

// Cada eje: give = la carta alimenta el plan; want = la carta se beneficia de él.
// Las expresiones leen el texto oficial (inglés) sin el texto recordatorio.
export const AXES = {
  tokens: {
    es: 'fichas',
    give: [/\bcreate\b[^.]*\btokens?\b/i, /\bpopulate\b/i, /\bamass\b/i],
    want: [/whenever (a|another|one or more) (nontoken )?(creature )?tokens?[^.]*(enter|you control)/i, /for each (creature )?token/i,
      /tokens you control (get|have)/i, /\bpopulate\b/i, /whenever one or more (other )?creatures you control enter/i, /\bconvoke\b/i],
  },
  death: {
    es: 'muertes y sacrificios',
    give: [/\bsacrifice (a|another|an|x|two|one or more) (other )?(creature|permanent|artifact|token)s?\b/i, /each (player|opponent) sacrifices/i],
    want: [/whenever (a|another|one or more|[^.]{0,40} or another) (other )?(nontoken )?creatures? (you control |an opponent controls )?(dies|die|is put into a graveyard)/i, /whenever you sacrifice/i,
      /whenever (a|another) creature (an opponent controls )?dies/i, /\bmorbid\b/i],
  },
  fodder: {
    es: 'carne de cañón para sacrificar',
    soft: true, // cualquier criatura sirve: no se castiga si faltan cartas específicas
    give: [/\bcreate\b[^.]*\bcreature tokens?\b/i, /when [^.]*\bdies\b[^.]*(create|return|draw)/i, /\bembalm\b|\bunearth\b|\bpersist\b|\bundying\b/i],
    want: [/\bsacrifice (a|another|an|x|two|one or more) (other )?(creature|permanent)s?\b/i, /\bexploit\b|\bemerge\b|\bcasualty\b/i],
  },
  counters: {
    es: 'contadores +1/+1',
    give: [/\bputs? (a|one|two|three|x|\d+|that many) \+1\/\+1 counters?/i, /enters with (a|one|two|three|x|\d+) \+1\/\+1 counters?/i, /\bproliferate\b/i,
      /\b(adapt|bolster|outlast|evolve|training|backup|mentor)\b/i],
    want: [/with (a|one or more) \+1\/\+1 counters? on (it|them)/i, /whenever one or more \+1\/\+1 counters are put/i, /for each \+1\/\+1 counter/i,
      /\bproliferate\b/i, /counters? on it, (double|put)/i],
  },
  graveyard: {
    es: 'cementerio',
    give: [/\bmill\b/i, /\bsurveil\b/i, /\bdiscard (a|two|one or more|x|that) cards?\b/i, /put (them|the rest|those cards|that card) into your graveyard/i, /\bdredge\b|\bconnive\b/i],
    want: [/(return|cast|play)[^.]*from your graveyard/i, /\b(flashback|escape|unearth|delirium|threshold|embalm|eternalize|jump-start|disturb|retrace)\b/i,
      /for each (creature |instant |sorcery |land )?card in your graveyard/i, /cards? in your graveyard/i],
  },
  lifegain: {
    es: 'ganar vidas',
    give: [/\byou gain (\d+|x|that much|life equal)/i, /\bgain \d+ life\b/i],
    want: [/whenever you gain life/i, /if you('ve| have)? gained (\d+ or more )?life/i, /for each (1 )?life you('ve)? gained/i],
  },
  spells: {
    es: 'instantáneos y conjuros',
    give: [], // las propias cartas de instantáneo y conjuro (ver typeGives)
    want: [/whenever you cast (an|a|your) (instant|sorcery|noncreature)/i, /\b(prowess|magecraft)\b/i, /instant (and|or) sorcery (spells|cards) (you|in your)/i],
  },
  artifacts: {
    es: 'artefactos',
    give: [/\bcreate\b[^.]*\b(treasure|clue|food|blood|map|powerstone|gold|thopter|servo|artifact)\b[^.]*\btokens?\b/i, /\bfabricate\b|\binvestigate\b/i],
    want: [/for each artifact you control/i, /whenever (an|another|one or more) (nontoken )?artifacts? (you control )?(enters|is put)/i,
      /\b(affinity for artifacts|improvise|metalcraft)\b/i, /artifacts? you control (get|have)/i, /whenever you cast (an|a) artifact/i],
  },
  enchantments: {
    es: 'encantamientos',
    give: [],
    want: [/whenever (an|another) enchantment (you control )?enters/i, /\bconstellation\b/i, /for each enchantment you control/i,
      /whenever you cast (an|a) enchantment/i, /enchantments? you control (get|have)/i],
  },
  etb: {
    es: 'efectos al entrar (parpadeo)',
    give: [], // las criaturas con «cuando entre» (ver typeGives)
    want: [/exile (another |up to one )?(other )?target (creature|permanent|nonland permanent)s? you (control|own)[^.]*return (it|that card|them|those cards) to the battlefield/i,
      /\bblink\b|\bflicker\b/i, /return (it|that card) to the battlefield under its owner'?s control/i],
  },
  landfall: {
    es: 'tierras que entran (aterrizaje)',
    give: [/put (a|up to (one|two)|that|those) (basic )?land cards? onto the battlefield/i, /you may play an additional land/i,
      /search your library for (a|up to (one|two)) (basic )?land[^.]*battlefield/i],
    want: [/\blandfall\b/i, /whenever a land (you control )?enters/i],
  },
  voltron: {
    es: 'equipos y auras',
    give: [],
    want: [/for each (aura|equipment)s? (attached|you control)/i, /\bequipped creatures? (you control )?(get|have|gains?)[^.]*for each/i,
      /whenever (a|an) (equipped|enchanted) creature you control/i, /whenever you cast a spell that targets/i, /\bheroic\b/i, /aura and equipment spells/i],
  },
};

/** Qué ejes alimenta y de cuáles se beneficia una carta (sets de claves de AXES). */
export function synergyOf(card) {
  const t = (card.oracle || '').replace(/\([^)]*\)/g, ' ');
  const type = card.typeLine || '';
  const gives = new Set();
  const wants = new Set();
  for (const [k, ax] of Object.entries(AXES)) {
    if (ax.give.some((re) => re.test(t))) gives.add(k);
    if (ax.want.some((re) => re.test(t))) wants.add(k);
  }
  // por tipo de carta
  if (/\b(Instant|Sorcery)\b/.test(type)) gives.add('spells');
  if (/\bArtifact\b/.test(type) && !card.isLand) gives.add('artifacts');
  if (/\bEnchantment\b/.test(type)) gives.add('enchantments');
  if (/\b(Equipment|Aura)\b/.test(type)) gives.add('voltron');
  if (card.isCreature && /when (this creature|[^.]{0,40}) enters/i.test(t) && !/^enters/i.test(t)) gives.add('etb');
  if ((card.keywords || []).some((k) => /lifelink/i.test(k))) gives.add('lifegain');
  // una carta que pide y da lo mismo (proliferar, poblar…) cuenta en los dos lados,
  // pero no se empareja consigo misma
  return { gives, wants };
}

const syn = (c) => c._syn || (c._syn = synergyOf(c));

/**
 * Seguimiento de las sinergias del mazo mientras se construye.
 * add(card, n) suma la carta; score(card) dice cuánto encaja con lo que ya hay y con quién.
 */
export function synergyTracker(candidates = []) {
  const gives = {}; // eje -> [{ name, n }]
  const wants = {};
  // potencial del montón de cartas disponible (para no premiar planes imposibles)
  const poolG = {};
  const poolW = {};
  for (const c of candidates) {
    const s = syn(c);
    for (const a of s.gives) poolG[a] = (poolG[a] || 0) + 1;
    for (const a of s.wants) poolW[a] = (poolW[a] || 0) + 1;
  }
  const count = (list) => (list || []).reduce((a, x) => a + x.n, 0);
  const push = (map, a, card, n) => {
    const list = map[a] || (map[a] = []);
    const cur = list.find((x) => x.id === card.id);
    if (cur) cur.n += n; else list.push({ id: card.id, name: card.printedName || card.name, n });
    map[a] = list.filter((x) => x.n > 0);
  };
  return {
    add(card, n = 1) {
      const s = syn(card);
      for (const a of s.gives) push(gives, a, card, n);
      for (const a of s.wants) push(wants, a, card, n);
    },
    /** { s: puntos, why: ['pair:eje:Nombre', …] } */
    score(card) {
      const s = syn(card);
      let pts = 0;
      const why = [];
      for (const a of s.gives) {
        const partners = (wants[a] || []).filter((x) => x.id !== card.id);
        const n = count(partners);
        if (n) { pts += 0.6 + Math.min(n, 4) * 0.8; why.push(`pair:${a}:${partners[0].name}`); }
        else if (poolW[a]) pts += poolW[a] >= 3 ? 2 : 1.5; // en tu colección hay con quién combinarla: buena candidata
      }
      for (const a of s.wants) {
        const partners = (gives[a] || []).filter((x) => x.id !== card.id);
        const n = count(partners);
        if (n) { pts += 1.5 + Math.min(n, 5) * 0.6; why.push(`pair:${a}:${partners[0].name}`); }
        else if (poolG[a]) pts += 0.8 + Math.min(poolG[a], 4) * 0.2; // el plan es posible con tus cartas
        else if (!AXES[a].soft) pts -= 0.8; // sin cartas que la alimenten, no hace nada
      }
      return { s: pts, why };
    },
    /** Resumen de los planes del mazo: ejes con motores Y beneficiarias. */
    summary() {
      return Object.keys(AXES)
        .map((a) => ({ axis: a, label: AXES[a].es, enablers: gives[a] || [], payoffs: wants[a] || [] }))
        .filter((x) => count(x.enablers) >= 2 && count(x.payoffs) >= 1)
        .sort((x, y) => count(y.enablers) + 2 * count(y.payoffs) - (count(x.enablers) + 2 * count(x.payoffs)));
    },
  };
}
