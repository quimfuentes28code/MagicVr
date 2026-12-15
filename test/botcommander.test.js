import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { _loadForTests } from '../src/carddb.js';
import { buildBotCommanderDeck } from '../src/botcommander.js';
import { commanderDeckIssues } from '../src/commanderrules.js';
import { createGame, apply } from '../src/engine/game.js';
import { nextBotAction as decide } from '../src/engine/bot.js';

const DB = new URL('../public/carddb.json', import.meta.url);
const have = fs.existsSync(DB);

test('los mazos de Commander de los golems cumplen las reglas y se juegan', { skip: !have && 'sin carddb.json' }, () => {
  _loadForTests(JSON.parse(fs.readFileSync(DB)));
  const decks = {};
  for (const c of 'GRWBU') {
    const d = buildBotCommanderDeck(c);
    assert.deepEqual(commanderDeckIssues(d.deck, d.commander), [], c);
    decks[c] = d;
  }
  // 1 contra 1 en Commander entre dos golems: la partida termina
  let s = createGame({ mode: 'commander', seed: 3, players: ['G', 'B'].map((c, i) => ({ id: 'p' + i, name: c, isBot: true, deck: decks[c].deck, commander: decks[c].commander })) });
  assert.equal(s.players[0].life, 40);
  let n = 0;
  while (!s.winner && n++ < 40000) {
    const a = decide(s);
    if (!a) break;
    s = apply(s, a);
  }
  assert.ok(s.winner, 'hay ganador (turno ' + s.turn + ')');
});
