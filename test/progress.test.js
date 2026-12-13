import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAMPAIGN, emptyProgress, unlocked, campaignResult, gameResult, mergeProgress, progressOf, nextStage } from '../src/progress.js';

test('las 4 primeras basta con terminarlas; al jefe hay que ganarle', () => {
  let p = emptyProgress();
  for (let i = 0; i < 4; i++) { const r = campaignResult(p, i, false); assert.ok(r.passed); p = r.progress; }
  assert.equal(p.campaign, 4);
  assert.ok(!unlocked(p));
  const lost = campaignResult(p, 4, false);
  assert.ok(!lost.passed);
  assert.equal(lost.progress.campaign, 4);
  const won = campaignResult(lost.progress, 4, true);
  assert.ok(won.passed && won.unlockedNow && unlocked(won.progress));
  assert.equal(won.progress.gold, CAMPAIGN.reduce((a, s) => a + s.reward, 0));
  assert.equal(nextStage(won.progress), null);
});

test('no se puede saltar batallas; repetir una superada da oro si ganas', () => {
  const p = emptyProgress();
  assert.ok(!campaignResult(p, 2, true).passed);
  const done = { ...p, campaign: 3, gold: 0 };
  assert.equal(campaignResult(done, 0, true).gold, 50);
  assert.equal(campaignResult(done, 0, false).gold, 0);
});

test('oro por partida y unión de dispositivos', () => {
  assert.equal(gameResult(emptyProgress(), 'bot', true).progress.gold, 50);
  assert.deepEqual(mergeProgress({ campaign: 2, gold: 300, legacy: false }, { campaign: 4, gold: 100, legacy: false, wins: 3 }),
    { campaign: 4, legacy: false, gold: 300, wins: 3, games: 0 });
});

test('bibliotecas de antes: con contenido quedan desbloqueadas', () => {
  assert.ok(unlocked(progressOf({ decks: [{}], collection: {} })));
  assert.ok(unlocked(progressOf({ decks: [], collection: {} }, true)));
  assert.ok(!unlocked(progressOf({ decks: [], collection: {} })));
  assert.ok(!unlocked(progressOf({ decks: [{}], collection: {}, progress: { campaign: 1 } })));
});
