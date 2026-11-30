import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitize, PREF_DEFAULTS, botDelayFor, pref, setPref, resetPrefs, sfxGain, musicGain, onPrefs } from '../src/settings.js';

test('valores por defecto y limpieza de valores raros', () => {
  assert.deepEqual(sanitize({}), PREF_DEFAULTS);
  assert.deepEqual(sanitize(null), PREF_DEFAULTS);
  const s = sanitize({ master: 5, sfxVol: -1, uiScale: 3, effects: 'ultra', botSpeed: 'fast', turnTimer: 45, expert: 1, vibration: 0, foo: 1 });
  assert.equal(s.master, 1);
  assert.equal(s.sfxVol, 0);
  assert.equal(s.uiScale, 1.3);
  assert.equal(s.effects, 'high'); // valor no válido → por defecto
  assert.equal(s.botSpeed, 'fast');
  assert.equal(s.turnTimer, 0); // sólo 0/60/120/180/300
  assert.equal(s.expert, true);
  assert.equal(s.vibration, false);
  assert.equal('foo' in s, false);
});

test('velocidad de los golems', () => {
  assert.ok(botDelayFor('slow') > botDelayFor('normal'));
  assert.ok(botDelayFor('fast') < botDelayFor('normal'));
  assert.equal(botDelayFor('raro'), 750);
});

test('volúmenes y silenciar todo', () => {
  resetPrefs();
  setPref('master', 0.5);
  setPref('sfxVol', 0.5);
  assert.equal(sfxGain(), 0.25);
  assert.equal(musicGain(), 0.5);
  setPref('muted', true);
  assert.equal(sfxGain(), 0);
  assert.equal(musicGain(), 0);
  resetPrefs();
  assert.equal(pref('muted'), false);
  assert.equal(sfxGain(), 1);
});

test('avisa de los cambios (y no si no cambia nada)', () => {
  resetPrefs();
  const seen = [];
  const off = onPrefs((k, v) => seen.push([k, v]));
  setPref('expert', true);
  setPref('expert', true); // igual: no avisa
  setPref('turnTimer', 120);
  resetPrefs();
  off();
  assert.deepEqual(seen, [['expert', true], ['turnTimer', 120], ['*', null]]);
});
