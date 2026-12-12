import test from 'node:test';
import assert from 'node:assert/strict';
import { carols } from '../.artifacts/unit/src/game/levels.mjs';
import { defaultChallenge, challengeFor, defaultSelection, InstrumentPreferences } from '../.artifacts/unit/src/game/arrangement.mjs';
import { developerMode } from '../.artifacts/unit/src/game/developer.mjs';
import { Leaderboards } from '../.artifacts/unit/src/game/leaderboards.mjs';
import { HelpGuide } from '../.artifacts/unit/src/help-guide.mjs';
import { normalizeMix } from '../.artifacts/unit/src/game/audio-mix.mjs';
import { installAudio, FakeAudioContext } from './fake-audio.mjs';
import { MusicTransport } from '../.artifacts/unit/src/game/transport.mjs';

test('developer tools require an explicit flag, and browser defaults cannot grant submission eligibility', async () => {
  for (const query of ['', '?dev=0', '?dev=true', '?developer=1']) assert.equal(developerMode(query), false);
  assert.equal(developerMode('?dev=1'), true);
  const song = carols[0], values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const preferences = new InstrumentPreferences(storage);
  preferences.saveDefault(song, { lead: false, tracks: [3] });
  const custom = challengeFor(song, preferences.loadDefault(song));
  assert.equal(defaultChallenge(carols, custom.key), false);
  assert.equal(defaultChallenge(carols, challengeFor(song, defaultSelection(song)).key), true);
  let requests = 0;
  const online = new Leaderboards({ gameKey: 'test', gameVersion: '1', developmentMode: true, boardPrefix: 'test' },
    async () => { requests++; throw Error('Must not request'); }, storage);
  for (const levelId of [custom.key, 'unknown', custom.key.replace('v3', 'v1')]) {
    await assert.rejects(online.submit({ levelId, score: 100, completedAt: Date.now(), submitted: new Set() }, 'Flyer'), /local score only/);
  }
  assert.equal(requests, 0, 'ineligible runs are rejected before authentication or name changes');
});

test('the real guide earns tiers, drops on a miss, recovers a missed note and supports reduced-motion stepping', t => {
  let reduced = false;
  const gradient = { addColorStop() {} };
  const context = new Proxy({}, { get(target, key) {
    if (key in target) return target[key];
    return (...args) => {
      for (const arg of args) if (typeof arg === 'number') assert(Number.isFinite(arg), `${key}: invalid number`);
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return gradient;
      if (key === 'measureText') return { width: String(args[0]).length * 10 };
    };
  }});
  class Element extends EventTarget {
    style = {}; textContent = ''; disabled = false;
    setAttribute() {}
    getContext() { return context; }
  }
  const elements = new Map();
  t.mock.method(globalThis, 'setInterval', () => 1);
  const document = new EventTarget();
  Object.assign(document, { getElementById: id => {
    if (!elements.has(id)) elements.set(id, new Element()); return elements.get(id);
  }, createElement: () => new Element() });
  const window = new EventTarget(); window.matchMedia = () => ({ matches: reduced });
  const old = { document: globalThis.document, window: globalThis.window };
  Object.assign(globalThis, { document, window });
  t.after(() => Object.assign(globalThis, old));
  const guide = new HelpGuide(carols[0], () => normalizeMix());
  const click = id => document.getElementById(id).dispatchEvent(new Event('click'));
  document.getElementById('help-scene').clientWidth = 350;
  guide.show();
  for (let i = 0; i < 190; i++) guide.frame(.05);
  assert(guide.session.delivered >= 5, 'collects ordinary, joined and gold examples');
  assert(guide.session.good > 0, 'demonstrates imperfect contact');
  click('help-next'); click('help-next');
  assert(guide.scene.receiverX < 350, 'changing pages preserves the miniature scene viewport');
  let highest = 1;
  for (let i = 0; i < 222; i++) { guide.frame(.05); highest = Math.max(highest, guide.session.multiplier); }
  assert.equal(highest, 8);
  assert.equal(guide.session.multiplier, 4, 'the mistake lowers the earned tier');
  assert.equal(guide.session.combo, 0);
  click('help-next');
  for (let i = 0; i < 61; i++) guide.frame(.05);
  assert.equal(guide.session.misses, 1);
  for (let i = 0; i < 11; i++) guide.frame(.05);
  assert.equal(guide.session.delivered, 1, 'a real reverse crossing recovers the target');
  assert.equal(guide.session.misses, 0);
  reduced = true; click('help-replay');
  const still = guide.time; guide.frame(.05); assert.equal(guide.time, still);
  click('help-pause'); assert(guide.time > still, 'manual next-moment control works');
  guide.close(); const closed = guide.time; guide.frame(.05); assert.equal(guide.time, closed);
});

test('cancelling transport initialization prevents delayed playback', async t => {
  installAudio(t);
  let resume;
  t.mock.method(FakeAudioContext.prototype, 'resume', () => new Promise(resolve => { resume = resolve; }));
  const transport = new MusicTransport(10);
  const pending = transport.play();
  transport.pause(); resume(); await pending;
  assert.equal(transport.paused, true);
});
