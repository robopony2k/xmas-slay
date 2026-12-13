import test from 'node:test';
import assert from 'node:assert/strict';
import leaderboardConfig from '../.artifacts/unit/src/config/leaderboards.mjs';
import { installAudio, FakeAudioContext } from './fake-audio.mjs';
import { GameSession } from '../.artifacts/unit/src/game/session.mjs';
import { GameScene } from '../.artifacts/unit/src/game/scene.mjs';
import { MusicTransport } from '../.artifacts/unit/src/game/transport.mjs';
import { carols } from '../.artifacts/unit/src/game/levels.mjs';
import { arrangeSong, challengeFor, DEFAULT_SELECTION } from '../.artifacts/unit/src/game/arrangement.mjs';
import { SCORE_STORAGE_KEY } from '../.artifacts/unit/src/game/personal-scores.mjs';
import { AUDIO_STORAGE_KEY } from '../.artifacts/unit/src/game/audio-mix.mjs';
import { compileWorld } from '../.artifacts/unit/src/game/campaign.mjs';
import { stageCarol, stageWorld, DEPARTURE_DURATION, TRAVEL_DURATION } from '../.artifacts/unit/src/game/journey.mjs';
import { SongTitle } from '../.artifacts/unit/src/game/song-title.mjs';

// Exercise the actual app entrypoint and its event listeners without browser timing noise.
for (const developer of [false, true]) test(`app ${developer ? 'developer' : 'player'} navigation, audio, interruptions and scores`, async t => {
  // These navigation scenarios intentionally exercise the offline release state,
  // independently of the developer's configured Game API key and real network.
  const previousGameKey = leaderboardConfig.gameKey;
  leaderboardConfig.gameKey = '';
  t.after(() => { leaderboardConfig.gameKey = previousGameKey; });
  let sceneDraws = 0;
  let drawnScene;
  const drawScene = GameScene.prototype.draw;
  t.mock.method(GameScene.prototype, 'draw', function (...args) { sceneDraws++; drawnScene = this; return drawScene.apply(this, args); });
  installAudio(t);
  let transport, goldHit, session;
  let titleFrame;
  const drawTitle = SongTitle.prototype.draw;
  t.mock.method(SongTitle.prototype, 'draw', function (...args) {
    titleFrame = { start: this.start, time: args[3], clearance: args[5] };
    return drawTitle.apply(this, args);
  });
  const advance = GameSession.prototype.advance;
  t.mock.method(GameSession.prototype, 'advance', function (...args) {
    session = this;
    const events = advance.apply(this, args);
    goldHit = events.find(result => result.note?.kind === 'accent' && result.points > 0) ?? goldHit;
    return events;
  });
  const play = MusicTransport.prototype.play;
  t.mock.method(MusicTransport.prototype, 'play', function () { transport = this; return play.call(this); });
  t.after(() => transport?.pause());
  const notes = stageCarol(arrangeSong(carols.find(song => song.id === 'jingle-bells'), DEFAULT_SELECTION)).notes;
  const elements = new Map();
  const frames = [];
  let canvasLayoutReads = 0;
  let audio;
  let now = performance.now();
  t.mock.method(performance, 'now', () => now);
  const gradient = { addColorStop() {} };
  const ctx = new Proxy({}, { get(target, key) {
    if (key in target) return target[key];
    return (...args) => {
      for (const arg of args) if (typeof arg === 'number') assert(Number.isFinite(arg), `${key}: invalid number`);
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return gradient;
      if (key === 'measureText') return { width: String(args[0]).length * 20 };
      if (key === 'getImageData') return { data: new Uint8ClampedArray(args[2] * args[3] * 4) };
    };
  }});
  class Element extends EventTarget {
    textContent = ''; innerHTML = ''; style = {}; dataset = {}; hidden = false;
    disabled = false; open = false; value = '65'; attributes = new Map(); tagName = 'DIV';
    setAttribute(key, value) { this.attributes.set(key, value); }
    getAttribute(key) { return this.attributes.get(key); }
    matches(selector) { return selector.split(',').some(s => s.trim().toUpperCase() === this.tagName); }
    closest(selector) { return this.matches(selector) ? this : null; }
    focus() { document.activeElement = this; }
    click() { this.dispatchEvent(new Event('click')); }
    blur() { document.activeElement = document.body; }
    getContext() { return ctx; }
    getBoundingClientRect() {
      if (this === elements.get('scene')) canvasLayoutReads++;
      if (this === elements.get('flight-field')) {
        return { top: 74, left: 92, right: innerWidth, bottom: innerHeight - 66 };
      }
      const height = this === elements.get('hud') ? 180 : innerHeight;
      return { top: 0, left: 0, width: innerWidth, height, bottom: height, right: innerWidth };
    }
    captured = new Set();
    setPointerCapture(id) { this.captured.add(id); }
    hasPointerCapture(id) { return this.captured.has(id); }
    releasePointerCapture(id) { this.captured.delete(id); }
    showModal() { this.open = true; }
    close() { this.open = false; }
    classList = { add() {}, remove() {} };
    insertAdjacentHTML(_position, html) {
      this.insertedHtml = html;
      for (const match of html.matchAll(/<([\w-]+)[^>]*\bid="([^"]+)"[^>]*>/g)) {
        const element = new Element(); element.tagName = match[1].toUpperCase();
        for (const attribute of match[0].matchAll(/([\w-]+)="([^"]*)"/g)) element.setAttribute(attribute[1], attribute[2]);
        elements.set(match[2], element);
      }
    }
  }
  const body = new Element();
  const canvas = new Element(); canvas.tagName = 'CANVAS'; elements.set('scene', canvas);
  let reducedMotion = false;
  let touchMode = false;
  const touchPreference = new EventTarget();
  Object.defineProperty(touchPreference, 'matches', { get: () => touchMode });
  const win = new EventTarget(); win.matches = () => false; win.location = { search: developer ? '?dev=1' : '' };
  const saved = new Map(); win.localStorage = { getItem:key=>saved.get(key)??null,setItem:(key,value)=>saved.set(key,value) };
  win.matchMedia = query => {
    if (query === '(any-pointer: coarse)') return touchPreference;
    if (query === '(orientation: portrait)') return { get matches() { return innerHeight >= innerWidth; } };
    return { matches: reducedMotion };
  };
  const doc = new EventTarget();
  let denyFullscreen = false;
  const documentElement = new Element();
  documentElement.requestFullscreen = async options => {
    assert.equal(options.navigationUI, 'hide');
    if (denyFullscreen) throw new Error('Request denied');
    doc.fullscreenElement = documentElement;
    doc.dispatchEvent(new Event('fullscreenchange'));
  };
  Object.assign(doc, { body, activeElement: body, visibilityState: 'visible', hidden: false,
    documentElement, fullscreenEnabled: true, fullscreenElement: null,
    exitFullscreen: async () => { doc.fullscreenElement = null; doc.dispatchEvent(new Event('fullscreenchange')); },
    createElement: () => new Element(),
    getElementById: id => elements.get(id),
    querySelector: selector => selector === '#scene' ? canvas : elements.get('song-progress-fill'),
  });
  Object.assign(globalThis, { window: win, document: doc,
    HTMLMediaElement: { HAVE_FUTURE_DATA: 3 }, innerWidth: 1280, innerHeight: 720,
    devicePixelRatio: 1, requestAnimationFrame: fn => frames.push(fn) });
  const flush = async () => { for (let i = 0; i < 32; i++) await Promise.resolve(); };
  const frame = () => {
    const pending = frames.splice(0); assert(pending.length);
    now += 16; for (const callback of pending) callback(now);
  };
  const click = async id => {
    const event = new Event('click'); Object.assign(event, { detail: 0 });
    elements.get(id).dispatchEvent(event); await flush();
  };
  const key = (code, repeat = false, type = 'keydown') => {
    const event = new Event(type, { cancelable: true });
    Object.assign(event, { code, key: code === 'Space' ? ' ' : code, repeat });
    win.dispatchEvent(event);
  };
  const pointer = (type, height, pointerType = 'mouse', pointerId = 1, x = null, target = canvas) => {
    const event = new Event(type, { cancelable: true });
    const { cruise } = flightLayout(innerWidth);
    Object.assign(event, { clientX: x ?? cruise, clientY: height * innerHeight, pointerType, pointerId, button: 0 });
    target.dispatchEvent(event);
  };

  const { flightLayout } = await import('../.artifacts/unit/src/game/steering.mjs');
  const { MelodyMap } = await import('../.artifacts/unit/src/game/melody.mjs');
  const map = new MelodyMap(notes);
  if (!developer) {
    saved.set('xmas-slay:instruments:jingle-bells', JSON.stringify({ source: carols.find(song => song.id === 'jingle-bells').score.sha256, selection: { lead: false, tracks: [3] } }));
  }
  await import(`../.artifacts/unit/src/main.mjs?developer=${developer}`); await flush(); frame();
  assert.equal(body.dataset.state, 'ready');
  assert.equal(elements.has('accent'), false, 'the obsolete Accent control is removed');
  assert.doesNotMatch(canvas.getAttribute('aria-label'), /Press Space|Accent button/);
  assert.equal(body.dataset.page, 'home');
  assert.equal(elements.get('song-player').hidden, true);
  assert.equal(elements.has('instruments-dialog'), developer);
  assert.equal(elements.has('leaderboard-setup'), false);
  key('Space'); await flush(); frame();
  assert.equal(body.dataset.state, 'ready', 'home shortcut cannot start a hidden flight');
  await click('help-open'); frame();
  assert.equal(body.dataset.page, 'help');
  assert.equal(elements.get('help-title').textContent, 'Follow the melody');
  const beforeHelpScores = saved.get(SCORE_STORAGE_KEY);
  await click('help-next'); frame();
  assert.equal(elements.get('help-title').textContent, 'Find your pace');
  await click('help-next'); frame();
  assert.equal(elements.get('help-title').textContent, 'Build Christmas Spirit');
  await click('help-next'); frame();
  assert.equal(elements.get('help-title').textContent, 'Come back for a miss');
  assert.equal(saved.get(SCORE_STORAGE_KEY), beforeHelpScores, 'guide does not save scores');
  await click('help-back');
  await click('menu-sound'); assert.equal(elements.get('audio-panel').hidden, false);
  await click('audio-close'); assert.equal(document.activeElement, elements.get('menu-sound'));
  await click('menu-credits');
  assert.equal(elements.get('credits').open, true);
  await click('credits-software'); assert.equal(elements.get('credits-page-music').hidden, true);
  assert.equal(elements.get('credits-page-software').hidden, false);
  await click('credits-art'); assert.equal(elements.get('credits-page-art').hidden, false);
  await click('close-credits');
  await click('home-scores'); assert.match(elements.get('world-personal-best').textContent, /Christmas Eve/);
  await click('close-scores');
  await click('single-open'); frame();
  assert.equal(body.dataset.page, 'song');
  assert.equal(elements.get('song-player').hidden, false);
  assert.equal(elements.get('deliveries').textContent, `0 / ${notes.length} delivered`, 'player uses released defaults despite saved custom selection');
  if (!developer) {
  // Exercise difficulty selection through the actual app, including World and run locking.
  const { DIFFICULTIES, difficultyKey, DIFFICULTY_STORAGE_KEY } = await import('../.artifacts/unit/src/game/difficulty.mjs');
  const setDifficulty = async (prefix, id) => {
    await click(`${prefix}-difficulty-${id}`); frame();
  };
  for (const id of ['easy', 'hard', 'expert', 'normal']) {
    const profile = DIFFICULTIES[id];
    await setDifficulty('song', id);
    assert.equal(saved.get(DIFFICULTY_STORAGE_KEY), id);
    assert.equal(elements.get(`world-difficulty-${id}`).getAttribute('aria-pressed'), 'true');
    assert.match(elements.get('song-difficulty-summary').textContent, new RegExp(`${Math.round(profile.zoneScale * 100)}% hit zones`));
    await click('start'); frame();
    audio = FakeAudioContext.instances.at(-1);
    assert.equal(transport.rate, profile.cruiseRate);
    assert.equal(session.difficulty.id, id);
    assert.equal(elements.get(`song-difficulty-${id}`).disabled, true);
    const started = session;
    await setDifficulty('song', id === 'normal' ? 'expert' : 'normal');
    assert.equal(session, started); assert.equal(transport.difficulty.id, id);
    await click('pause'); await setDifficulty('world', 'easy');
    assert.equal(transport.difficulty.id, id);
    await click('resume'); frame(); assert.equal(session, started);
    await click('pause'); await click('restart-paused'); frame();
    assert.equal(transport.rate, profile.cruiseRate);
    assert.notEqual(session, started);
    audio.advance((transport.duration + .001 - transport.time) / transport.rate); frame();
    assert.equal(body.dataset.state, 'results');
    const challenge = challengeFor(carols.find(song => song.id === 'jingle-bells'), DEFAULT_SELECTION, id);
    assert.equal(JSON.parse(saved.get(SCORE_STORAGE_KEY)).bests[challenge.key], session.finalScore);
    assert(elements.get('result-song').textContent.endsWith(profile.label));
    await click('choose-song-results'); frame();
    assert.equal(elements.get(`song-difficulty-${id}`).getAttribute('aria-pressed'), 'true');
    await click('song-back'); await click('world-open'); frame();
    assert.equal(elements.get(`world-difficulty-${id}`).getAttribute('aria-pressed'), 'true');
    await click('world-start'); frame();
    assert.equal(session.difficulty.id, id); assert.equal(transport.rate, profile.cruiseRate);
    const worldSession = session;
    audio.advance((session.level.notes[0].time + .001) / transport.rate); frame();
    assert.equal(session, worldSession);
    audio.advance((transport.duration + .001 - transport.time) / transport.rate); frame();
    assert.equal(body.dataset.state, 'results');
    assert.equal(JSON.parse(saved.get('xmas-slay:world-scores')).bests[difficultyKey(stageWorld(compileWorld()).key, id)], session.finalScore);
    await click('choose-song-results'); frame();
    await click('world-back'); await click('single-open'); frame();
  }
  // Restore a clean baseline for the pre-existing input/audio assertions below.
  saved.delete(SCORE_STORAGE_KEY); saved.delete('xmas-slay:world-scores');
  audio = undefined;
  }
  if (!developer) {
    key('Escape'); assert.equal(body.dataset.page, 'home');
    await click('world-open'); frame(); assert.equal(body.dataset.mode, 'world');
    await click('world-back'); frame(); assert.equal(body.dataset.page, 'home');
    await click('single-open'); frame(); assert.equal(body.dataset.mode, 'carol');
    assert.equal(elements.get('deliveries').textContent, `0 / ${notes.length} delivered`);
    assert.match(saved.get('xmas-slay:instruments:jingle-bells'), /false/);
    key('Space'); await flush(); audio = FakeAudioContext.instances.at(-1); frame();
    assert.equal(body.dataset.state, 'takeoff');
    await click('pause'); await click('home-paused'); frame();
    assert.equal(body.dataset.page, 'home'); assert.equal(transport.paused, true);
    let completeLoad;
    const deferredLoad = t.mock.method(MusicTransport.prototype, 'load', () => new Promise(resolve => { completeLoad = resolve; }));
    await click('world-open'); assert.equal(body.dataset.state, 'loading');
    await click('world-back'); await click('help-open');
    completeLoad(); await flush(); frame();
    assert.equal(body.dataset.page, 'help', 'late loading cannot navigate away from the guide');
    deferredLoad.mock.restore();
    const failedLoad = t.mock.method(MusicTransport.prototype, 'load', async () => { throw Error('Test sound unavailable'); });
    await click('help-back'); await click('world-open');
    assert.equal(body.dataset.state, 'error');
    await click('world-back'); await click('menu-credits');
    assert.equal(elements.get('credits').open, true, 'credits remain reachable after audio failure');
    await click('close-credits'); await click('help-open'); frame();
    assert.equal(body.dataset.page, 'help');
    failedLoad.mock.restore();
    return;
  }
  key('Space'); await flush(); audio = FakeAudioContext.instances.at(-1); frame();
  assert.equal(body.dataset.state, 'takeoff'); assert.equal(transport.paused, false);
  assert.equal(body.dataset.flight, 'takeoff');
  assert.equal(titleFrame.start, DEPARTURE_DURATION - 1.2, 'title waits for the final silent approach');
  assert(titleFrame.time < titleFrame.start, 'no title during takeoff');
  assert.equal(titleFrame.clearance, 192, 'title uses the measured HUD bottom plus a gap');
  assert.equal(document.activeElement, canvas, 'starting explicitly focuses keyboard controls');
  assert.equal(audio.leadNotes.length, 0, 'takeoff does not play the lead melody');
  assert.equal(elements.get('volume').value, '75');
  assert.equal(elements.get('audio-player').value, '100');
  assert.equal(elements.get('audio-accompaniment').value, '45');
  assert.equal(elements.get('audio-drums').value, '35');
  assert.equal(elements.get('audio-countIn').value, '50');
  await click('audio-button');
  assert.equal(elements.get('audio-panel').hidden, false);
  assert.equal(transport.paused, false, 'opening the mixer keeps the flight running');
  const mixerTime = transport.time, mixerRate = transport.rate;
  await click('audio-mute-player'); assert.equal(transport.mix.player.muted, true);
  elements.get('audio-player').value = '60'; elements.get('audio-player').dispatchEvent(new Event('input'));
  assert.deepEqual(transport.mix.player, { volume: .6, muted: false });
  await click('audio-mute-drums'); await click('audio-mute-master');
  assert.equal(transport.muted, true); assert.equal(transport.mix.drums.muted, true);
  elements.get('audio-accompaniment').value = '20'; elements.get('audio-accompaniment').dispatchEvent(new Event('input'));
  assert.equal(transport.muted, true, 'moving a source slider does not clear master mute');
  assert.equal(transport.mix.drums.muted, true);
  assert.equal(transport.time, mixerTime); assert.equal(transport.rate, mixerRate);
  assert.deepEqual(JSON.parse(saved.get(AUDIO_STORAGE_KEY)), transport.mix);
  key('Escape'); assert.equal(elements.get('audio-panel').hidden, true);
  assert.equal(transport.paused, false, 'Escape closes the mixer before pausing');
  await click('audio-button'); await click('audio-reset');
  assert.equal(transport.volume, .75); assert.equal(transport.muted, false);
  assert.equal(transport.mix.drums.muted, false); assert.equal(transport.mix.player.volume, 1);
  await click('audio-close');
  const seek = time => audio.advance((time - transport.time) / transport.rate);

  key('KeyD'); key('ArrowUp'); seek(1); frame();
  assert.equal(transport.rate, 1, 'takeoff locks tempo and flight inputs');
  win.dispatchEvent(new Event('blur')); frame(); assert.equal(body.dataset.state, 'paused');
  const launchTime = transport.time; frame(); assert.equal(transport.time, launchTime);
  await click('resume'); frame(); assert.equal(body.dataset.state, 'takeoff');
  await audio.suspend(); assert.equal(body.dataset.state, 'paused');
  await click('resume'); assert.equal(body.dataset.state, 'takeoff');
  seek(3); frame(); assert.equal(body.dataset.state, 'travelling');
  assert.equal(body.dataset.travel, 'departure');
  seek(5.9); frame();
  const travelTime = transport.time, travelScore = elements.get('score').textContent;
  await click('pause'); frame(); assert.equal(body.dataset.state, 'paused');
  const frozenDraws = sceneDraws;
  for (let i = 0; i < 10; i++) frame();
  assert.equal(sceneDraws, frozenDraws, 'paused frames keep the existing canvas instead of repainting scenery');
  win.dispatchEvent(new Event('resize')); frame();
  assert.equal(sceneDraws, frozenDraws + 1, 'resizing repaints the frozen scene once');
  frame(); assert.equal(transport.time, travelTime); assert.equal(elements.get('score').textContent, travelScore);
  await click('resume'); assert.equal(body.dataset.state, 'travelling');
  seek(DEPARTURE_DURATION - 1); frame();
  assert(titleFrame.time > titleFrame.start, 'title appears just before the track begins');
  seek(DEPARTURE_DURATION); frame(); assert.equal(body.dataset.state, 'playing');
  assert.equal(body.dataset.travel, 'none');

  await click('audio-button');
  const sliderKey = new Event('keydown', { cancelable: true });
  Object.assign(sliderKey, { code: 'ArrowRight', key: 'ArrowRight', repeat: false });
  Object.defineProperty(sliderKey, 'target', { value: { closest: selector => selector === '#audio-panel' ? elements.get('audio-panel') : null } });
  win.dispatchEvent(sliderKey);
  for (let i = 0; i < 90; i++) frame();
  assert.equal(transport.rate, 1, 'keys used in the mixer do not steer the flight');
  assert.equal(sliderKey.defaultPrevented, false, 'native slider keyboard behavior remains available');
  key('Escape'); assert.equal(body.dataset.state, 'playing');

  key('KeyD'); for (let i = 0; i < 90; i++) frame();
  assert(transport.rate > 1.99); key('KeyD', false, 'keyup');
  for (let i = 0; i < 90; i++) frame(); assert.equal(transport.rate, 1);
  key('KeyA'); for (let i = 0; i < 90; i++) frame();
  assert(transport.rate < .81); key('KeyA', false, 'keyup');
  key('ArrowUp'); frame(); key('ArrowUp', false, 'keyup');

  // Return the lead to cruise so this audio-clock assertion meets the fixed world chart.
  pointer('pointermove', map.height(notes[0]));
  assert.equal(canvasLayoutReads, 0, 'steering uses viewport coordinates without forcing layout');
  for (let i = 0; i < 300; i++) frame();

  seek(notes[0].time);
  frame();
  const firstScore = '100';
  assert.equal(elements.get('score').textContent, firstScore, 'delivery subtotal excludes the end-of-run speed bonus');
  assert.equal(elements.get('spirit-meter').getAttribute('aria-valuenow'), '20');
  assert.equal(elements.get('combo-copy').textContent, '1 in a row · 4 to 2×');
  assert.equal(elements.get('speed-bonus').textContent, `Speed bonus ×${session.speedBonus.toFixed(2)}`);
  assert.equal(elements.get('deliveries').textContent, `1 / ${notes.length} delivered`);
  assert.equal(audio.leadNotes.length, notes[0].voices.length, 'the visible crossing plays the lead group');
  key('Space', true); frame();
  assert.equal(elements.get('score').textContent, firstScore, 'holding Space has no scoring effect');

  // Actual input listeners steer the flight, preserve touch ownership, and collect gold notes without a tap.
  pointer('pointermove', .6, 'mouse', 1, flightLayout(innerWidth).max);
  for (let i = 0; i < 90; i++) frame();
  assert.equal(transport.rate, 2, 'moving the pointer forward reaches double tempo');
  pointer('pointermove', .6, 'mouse', 1, flightLayout(innerWidth).min);
  for (let i = 0; i < 90; i++) frame();
  assert.equal(transport.rate, .8, 'moving it backward slows down the carol');
  pointer('pointermove', .6);
  for (let i = 0; i < 90; i++) frame();
  assert.equal(transport.rate, 1, 'the neutral pointer position cruises');
  touchMode = true;
  touchPreference.dispatchEvent(new Event('change')); frame();
  assert.equal(body.dataset.touch, 'true');
  const accent = notes.find(n => n.kind === 'accent');
  const accentHeight = map.height(accent);
  const pad = elements.get('touch-steering');
  pointer('pointerdown', accentHeight, 'touch', 7);
  assert.equal(canvas.hasPointerCapture(7), false, 'touching the notes does not steer');
  const touchY = .72;
  const pixelsPerAltitude = drawnScene.pixelsPerAltitude;
  const hitY = touchY + (accentHeight - .6) * pixelsPerAltitude / innerHeight;
  pointer('pointerdown', touchY, 'touch', 7, 80, pad);
  assert(pad.hasPointerCapture(7));
  assert.equal(pad.dataset.used, 'true', 'the first accepted touch dismisses the hint');
  frame();
  assert.equal(transport.rate, 1, 'touching down does not change tempo');
  pointer('pointermove', touchY - 20 / innerHeight, 'touch', 7, 89, pad);
  for (let i = 0; i < 8; i++) frame();
  assert(Math.abs((.6 - drawnScene.flight.height) * pixelsPerAltitude - 20) < 1e-8, 'altitude follows a twenty-pixel drag one for one');
  assert.equal(transport.rate, 1, 'nine pixels of sideways drift stays in the dead zone');
  pointer('pointermove', hitY, 'touch', 7, 80, pad);
  pointer('pointerdown', .85, 'touch', 8, 98, pad); pointer('pointermove', .85, 'touch', 8, 98, pad);
  for (let i = 0; i < 30; i++) frame();
  // Let the eased lead reach the world crossing, just beyond the chart timestamp.
  seek(accent.time + .001);
  frame();
  assert.equal(goldHit?.judgment, 'perfect', JSON.stringify(goldHit));
  assert.match(elements.get('feedback').textContent, /Perfect/);
  assert.equal(goldHit.note.id, accent.id, 'touch steering alone collects the gold group');
  assert.equal(goldHit.points, Math.round(200 * goldHit.precisionFactor * goldHit.streakMultiplier));
  assert(Math.abs(audio.leadNotes.at(-1).cents) < 1e-9, 'a centered gold note plays in tune');
  const goldScore = elements.get('score').textContent;
  const goldFeedback = elements.get('feedback').textContent;
  const goldSounds = audio.leadNotes.length;
  key('Space'); key('Space', true);
  assert.equal(elements.get('score').textContent, goldScore, 'Space cannot score or penalize during flight');
  assert.equal(elements.get('feedback').textContent, goldFeedback);
  assert.equal(audio.leadNotes.length, goldSounds, 'Space cannot replay the lead');
  frame();
  pointer('pointerup', hitY, 'touch', 7, 80, pad);
  assert.equal(pad.hasPointerCapture(7), false);
  const delivered = elements.get('deliveries').textContent;
  pointer('pointerdown', .73, 'touch', 9, 80, pad);
  pointer('pointermove', .73, 'touch', 9, 148, pad);
  for (let i = 0; i < 90; i++) frame();
  assert.equal(transport.rate, 2, 'dragging right from touch down speeds up');
  pointer('pointercancel', .73, 'touch', 9, 148, pad);
  for (let i = 0; i < 90; i++) frame();
  assert.equal(transport.rate, 1, 'cancelling a drag returns to cruise');
  const releasedAltitude = drawnScene.flight.height;
  pointer('pointerdown', .73, 'touch', 9, 80, pad);
  frame(); assert.equal(drawnScene.flight.height, releasedAltitude, 're-gripping preserves altitude');
  pointer('pointermove', .73, 'touch', 9, 36, pad);
  for (let i = 0; i < 90; i++) frame();
  assert.equal(transport.rate, .8, 'a deliberate left drag reaches minimum tempo');
  globalThis.innerHeight = 700;
  win.dispatchEvent(new Event('resize')); frame();
  assert.equal(pad.hasPointerCapture(9), false, 'viewport changes release captured touch');
  pointer('pointerdown', .73, 'touch', 9, 80, pad);
  win.dispatchEvent(new Event('blur'));
  assert.equal(pad.hasPointerCapture(9), false, 'pausing releases a captured touch');
  pointer('pointermove', .6); key('Space');
  assert.equal(elements.get('deliveries').textContent, delivered, 'paused pointer and Space input do not score');
  await click('resume');

  pointer('pointerdown', .73, 'touch', 10, 80, pad);
  globalThis.innerWidth = 390; globalThis.innerHeight = 844;
  win.dispatchEvent(new Event('resize')); frame();
  assert.equal(elements.get('rotate-device').open, true);
  assert.equal(body.dataset.state, 'paused', 'portrait pauses an active flight');
  assert.equal(pad.hasPointerCapture(10), false, 'rotating releases touch');
  audio.advance(5);
  key('Escape'); await click('resume'); frame();
  assert.equal(transport.paused, true, 'portrait blocks resume');
  assert(Math.abs(transport.time - (accent.time + .001)) < 1e-9, 'portrait freezes the playhead');
  globalThis.innerWidth = 844; globalThis.innerHeight = 390;
  win.dispatchEvent(new Event('resize')); frame();
  assert.equal(elements.get('rotate-device').open, false);
  assert.equal(transport.paused, true, 'landscape waits for an explicit resume');
  await click('pause-audio'); assert.equal(elements.get('audio-panel').hidden, false);
  assert.equal(transport.paused, true);
  await click('audio-mute-player');
  assert.equal(JSON.parse(saved.get(AUDIO_STORAGE_KEY)).player.muted, true);
  await click('audio-mute-player'); await click('audio-close');
  assert.equal(document.activeElement, elements.get('pause-audio'));
  denyFullscreen = true;
  await click('pause-fullscreen'); assert.match(elements.get('fullscreen-message').textContent, /Couldn't|Couldn’t/);
  assert.equal(transport.paused, true);
  denyFullscreen = false;
  await click('pause-fullscreen'); assert.equal(elements.get('pause-fullscreen').textContent, 'Exit fullscreen');
  await click('resume'); frame();
  assert.equal(elements.get('deliveries').textContent, delivered);
  assert(Math.abs(transport.time - (accent.time + .001)) < 1e-9);
  await doc.exitFullscreen(); frame();
  assert.equal(body.dataset.state, 'paused'); assert.equal(transport.paused, true);
  assert.equal(elements.get('pause-reason').textContent, 'Fullscreen ended.');
  touchMode = false;
  touchPreference.dispatchEvent(new Event('change')); frame();
  const pausedScore = elements.get('score').textContent;
  key('Space'); frame();
  assert.equal(elements.get('score').textContent, pausedScore, 'paused input cannot score');
  key('Escape'); await flush(); frame();
  assert.equal(body.dataset.state, 'playing');
  await audio.suspend(); assert.equal(body.dataset.state, 'paused');
  await click('resume'); assert.equal(body.dataset.state, 'playing');

  elements.get('volume').value = '30'; elements.get('volume').dispatchEvent(new Event('input'));
  assert.equal(transport.volume, .3);
  await click('mute'); assert.equal(transport.muted, true);
  await click('credits-button'); assert.equal(body.dataset.state, 'paused');
  assert.equal(elements.get('credits').open, true);
  await click('close-credits'); assert.equal(elements.get('credits').open, false);
  await click('resume'); assert.equal(body.dataset.state, 'playing');
  doc.hidden = true; doc.visibilityState = 'hidden'; doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(body.dataset.state, 'paused');
  doc.hidden = false; doc.visibilityState = 'visible'; await click('resume');

  seek(transport.duration + .001); frame();
  assert.equal(body.dataset.state, 'results');
  assert.equal(elements.get('final-score').textContent, session.score.toLocaleString());
  assert.equal(elements.get('score-calculation').textContent, `${session.score.toLocaleString()} × ${session.speedBonus.toFixed(2)} speed bonus`);
  const tallyTarget = session.finalScore;
  for (let i = 0; i < 80; i++) frame();
  assert.equal(elements.get('final-score').textContent, tallyTarget.toLocaleString());
  assert.match(elements.get('result-stats').innerHTML, new RegExp(`<strong>${session.delivered}<small> / ${notes.length}</small>`));
  assert.match(elements.get('result-stats').innerHTML, /Precision \d+% · Avg\. tempo \d\.\d{2}×/);
  await click('replay'); frame();
  assert.equal(body.dataset.state, 'takeoff'); assert.equal(transport.time, 0);
  assert.equal(body.dataset.flight, 'takeoff');
  assert.equal(elements.get('score').textContent, '0');
  assert.equal(elements.get('deliveries').textContent, `0 / ${notes.length} delivered`);
  assert.equal(elements.get('spirit-meter').getAttribute('aria-valuenow'), '0');
  assert.equal(transport.rate, 1);
  seek(transport.duration + .001); frame();
  assert.match(elements.get('result-stats').innerHTML, /Precision — · Avg\. tempo 1\.00×/, 'misses contribute speed even when none are delivered');

  // Exercise the real picker and all song-scoped state through the app entrypoint.
  const songPickerMarkup = body.insertedHtml.match(/<select id="song-select"[^>]*>([\s\S]*?)<\/select>/)[1];
  assert.equal([...songPickerMarkup.matchAll(/<option value=/g)].length, carols.length);
  await click('choose-song-results'); frame();
  assert.equal(body.dataset.state, 'ready');
  const picker = elements.get('song-select');
  const contexts = FakeAudioContext.instances.length;
  const selectorSpace = new Event('keydown', { cancelable: true });
  Object.assign(selectorSpace, { code: 'Space', key: ' ', repeat: false });
  Object.defineProperty(selectorSpace, 'target', { value: picker });
  win.dispatchEvent(selectorSpace); await flush(); frame();
  assert.equal(body.dataset.state, 'ready', 'Space on the native selector must not start a flight');
  for (const song of carols) {
    picker.value = song.id; picker.dispatchEvent(new Event('change')); await flush(); frame();
    assert.equal(body.dataset.state, 'ready'); assert.equal(picker.disabled, false);
    assert.equal(elements.get('track-title').textContent, song.title);
    assert.equal(elements.get('result-song').textContent, `${song.title} · Normal`);
    assert.equal(elements.get('credit-source').getAttribute('href'), song.score.sourcePage);
    assert.equal(elements.get('credit-composer').textContent, `Composer: ${song.score.composer}`);
    const staged = stageCarol(arrangeSong(song, DEFAULT_SELECTION));
    assert.equal(transport.duration, staged.duration); assert.equal(transport.bpm, song.bpm);
    assert.deepEqual(transport.backing, staged.backing, 'the selected carol supplies its own complete backing after arrival');
    assert.equal(transport.time, 0); assert.equal(transport.rate, 1);
    assert.equal(transport.volume, .3); assert.equal(transport.muted, true);
    assert.equal(elements.get('deliveries').textContent, `0 / ${song.notes.length} delivered`);
    assert.equal(elements.get('score').textContent, '0');
    await click('start'); frame();
    assert.equal(picker.disabled, true); assert.equal(body.dataset.state, 'takeoff');
    seek(DEPARTURE_DURATION); frame();
    const songMap = new MelodyMap(song.notes);
    pointer('pointermove', songMap.height(song.notes[0]));
    for (let i = 0; i < 60; i++) frame();
    const sources = audio.leadNotes.length;
    seek(staged.notes[0].time + .001); frame();
    assert.equal(elements.get('deliveries').textContent, `1 / ${song.notes.length} delivered`, song.title);
    assert.equal(audio.leadNotes.length - sources, song.notes[0].voices.length, 'new song plays its own first lead group');
    await click('pause'); await click('choose-song-paused'); frame();
    assert.equal(body.dataset.state, 'ready'); assert.equal(picker.value, song.id);
  }
  assert.equal(FakeAudioContext.instances.length, contexts, 'picking all songs never allocates extra audio contexts');
  picker.value = 'not-a-carol'; picker.dispatchEvent(new Event('change')); await flush();
  assert.equal(picker.value, carols.at(-1).id, 'invalid selections cannot replace the active song');
  await click('start'); frame(); await click('pause'); await click('restart-paused'); frame();
  assert.equal(transport.duration, stageCarol(arrangeSong(carols.at(-1), DEFAULT_SELECTION)).duration);
  assert.equal(transport.time, 0); assert.equal(body.dataset.state, 'takeoff');
  seek(transport.duration + .001); frame();
  assert.equal(body.dataset.state, 'results');
  assert.equal(elements.get('result-song').textContent, `${carols.at(-1).title} · Normal`);
  // Reduced motion completes the tally immediately, and navigation cancels it.
  reducedMotion = true; frame();
  assert.equal(elements.get('final-score').textContent, session.finalScore.toLocaleString());
  await click('choose-song-results'); frame();
  assert.equal(body.dataset.state, 'ready'); assert.equal(transport.time, 0);
  assert.equal(elements.get('final-score').textContent, '0');

  // Per-song part editing changes the actual chart/audio and its score identity.
  picker.value='jingle-bells';picker.dispatchEvent(new Event('change'));await flush();frame();
  const jingle=carols[0],solo=arrangeSong(jingle,{lead:false,tracks:[3]});
  await click('instruments-button');
  assert.equal(elements.get('instruments-dialog').open,true);
  assert.match(elements.get('instrument-details').textContent,/150 BPM/);
  assert.match(elements.get('instrument-name-3').textContent,/Piano/);
  assert.match(elements.get('instrument-info-3').textContent,/432 notes/);
  assert.equal(elements.get('instrument-track-7').disabled,true,'the drum track stays automatic');
  key('Space');await flush();assert.equal(body.dataset.state,'ready','Space in part settings cannot start a flight');
  const check=(id,value)=>{elements.get(id).checked=value;elements.get(id).dispatchEvent(new Event('change'));};
  check('instrument-lead',false);assert.equal(elements.get('instruments-apply').disabled,true);
  check('instrument-track-3',true);assert.equal(elements.get('instruments-apply').disabled,false);
  await click('instruments-cancel');assert.equal(elements.get('instruments-dialog').open,false);
  assert.equal(elements.get('deliveries').textContent,`0 / ${jingle.notes.length} delivered`,'cancel does not alter the chart');
  await click('instruments-button');assert.equal(elements.get('instrument-lead').checked,true);
  assert.equal(elements.get('instrument-track-3').checked,false);
  check('instrument-lead',false);check('instrument-track-3',true);
  await click('instruments-apply');frame();
  assert.equal(elements.get('instruments-dialog').open,false);assert.equal(body.dataset.state,'ready');
  assert.equal(elements.get('deliveries').textContent,`0 / ${solo.notes.length} delivered`);
  assert(!transport.backing.performance.notes.some(note=>note.track===3));
  assert.match(elements.get('parts-summary').textContent,/Piano · right hand/);
  assert.match(elements.get('personal-summary').textContent,/Personal best: —/);
  assert.deepEqual(JSON.parse(saved.get('xmas-slay:instruments:jingle-bells')).selection,{lead:false,tracks:[3]});
  picker.value='silent-night';picker.dispatchEvent(new Event('change'));await flush();frame();
  assert.deepEqual(transport.backing,stageCarol(arrangeSong(carols.find(song=>song.id==='silent-night'),DEFAULT_SELECTION)).backing,'other songs retain their own selection');
  picker.value='jingle-bells';picker.dispatchEvent(new Event('change'));await flush();frame();
  assert.equal(elements.get('deliveries').textContent,`0 / ${solo.notes.length} delivered`,'returning restores this song’s saved parts');
  await click('start');frame();
  assert.equal(elements.get('instruments-button').disabled,true);
  await click('instruments-button');assert.equal(elements.get('instruments-dialog').open,false,'part changes cannot alter a live run');
  seek(DEPARTURE_DURATION);frame();pointer('pointermove',new MelodyMap(solo.notes).height(solo.notes[0]));
  for(let i=0;i<60;i++)frame();
  const beforeSolo=audio.leadNotes.length;seek(solo.notes[0].time+DEPARTURE_DURATION+.001);frame();
  assert.equal(audio.leadNotes.length-beforeSolo,solo.notes[0].voices.length);
  assert(audio.leadNotes.slice(beforeSolo).every(note=>note.program===0),'the selected piano is actually player controlled');
  seek(transport.duration+.001);frame();
  const bests=JSON.parse(saved.get(SCORE_STORAGE_KEY)).bests;
  assert.equal(bests[solo.challenge.key],session.finalScore);
  assert(Object.hasOwn(bests,challengeFor(jingle,DEFAULT_SELECTION).key),'the original melody score remains separate');
  await click('choose-song-results');frame();await click('instruments-button');
  assert.equal(elements.get('instrument-track-3').checked,true);assert.equal(elements.get('instrument-lead').checked,false);
  check('instrument-lead',true);await click('instruments-apply');frame();
  const combo=challengeFor(jingle,{lead:true,tracks:[3]});
  await click('start');frame();seek(transport.duration+.001);frame();
  assert.equal(JSON.parse(saved.get(SCORE_STORAGE_KEY)).bests[combo.key],0);
  await click('scores-button');await click('online-tab');
  assert.equal(elements.has('leaderboard-setup'), false, 'rankings have no custom setup picker');
  assert.equal(elements.get('submit-run').hidden, true, 'developer setups cannot offer submission');
  assert.match(elements.get('leaderboard-message').textContent,/aren't connected/);
  await click('close-scores');await click('choose-song-results');frame();

  // World mode uses the real audio/flight loop, with one uninterrupted session.
  const world = stageWorld(compileWorld()), carolBests = saved.get(SCORE_STORAGE_KEY);
  const instrumentPreference = saved.get('xmas-slay:instruments:jingle-bells');
  await click('world-open'); frame();
  assert.equal(body.dataset.mode, 'world');
  assert.equal(elements.get('world-map-card').hidden, false);
  assert.equal(transport.duration, world.level.duration);
  assert.equal(elements.get('track-title').textContent, 'Christmas Eve Lights');
  await click('departure-node-7');
  assert.equal(elements.get('world-inspect-title').textContent, world.chapters[7].name);
  assert.match(elements.get('world-inspect-song').textContent, /Joy to the World/);
  assert.equal(transport.time, 0, 'inspecting a destination cannot skip chapters');
  await click('world-start'); frame();
  assert.equal(body.dataset.state, 'takeoff');
  assert.equal(elements.get('world-map-card').hidden, true);
  assert.equal(elements.get('world-flight').hidden, false);
  assert.equal(elements.get('world-location').textContent, 'North Pole');
  assert.equal(elements.get('world-next').textContent, `First stop: ${world.chapters[0].name}`);
  seek(3); frame();
  assert.equal(body.dataset.flight, 'airborne');
  seek(DEPARTURE_DURATION); frame();
  assert.equal(elements.get('world-location').textContent, world.chapters[0].name);
  const worldSession = session;
  for (const chapter of world.chapters.slice(1)) {
    seek(chapter.start + .05); frame();
    assert.equal(session, worldSession, 'chapter transitions keep one scoring session');
    assert.equal(body.dataset.state, 'travelling');
    assert.equal(body.dataset.flight, 'airborne', 'no repeated takeoff');
    assert.equal(elements.get('world-location').textContent, chapter.name);
    assert.equal(elements.get('track-title').textContent, chapter.song.title);
    assert(Math.abs(titleFrame.start - (chapter.start + TRAVEL_DURATION - 1.2)) < 1e-8,
      'each world song title waits for its own final approach');
    assert(titleFrame.time < titleFrame.start, 'no title while the chapter camera pans up');
    assert.equal(elements.get('world-transition').hidden, true, 'the camera sequence replaces the map overlay');
    assert.equal(elements.get('share-score').hidden, true);
    if (chapter.index === 1) {
      await audio.suspend(); frame();
      assert.equal(body.dataset.state, 'paused');
      assert.equal(elements.get('world-transition').hidden, true);
      assert.equal(elements.get('restart-paused').hidden, true);
      const frozen = transport.time;
      await click('restart-paused'); frame();
      assert.equal(transport.time, frozen, 'hidden chapter restart handler is also guarded');
      picker.value = 'jingle-bells'; picker.dispatchEvent(new Event('change')); await flush();
      assert.equal(transport.duration, world.level.duration, 'a paused campaign cannot change songs');
      await click('resume'); frame();
      assert.equal(body.dataset.state, 'travelling');
      assert.equal(transport.time, frozen);
      assert.equal(elements.get('world-transition').hidden, true);
    }
    seek(chapter.start + TRAVEL_DURATION + .1); frame();
    assert.equal(body.dataset.state, 'playing');
    assert.equal(elements.get('world-transition').hidden, true);
  }
  const returnLeg = world.level.journey.legs.at(-1);
  seek(returnLeg.start + .1); frame();
  assert.equal(body.dataset.state, 'travelling'); assert.equal(body.dataset.travel, 'return');
  assert.equal(elements.get('results').hidden, true, 'results wait until Santa lands');
  assert.equal(elements.get('world-location').textContent, 'North Pole');
  seek(returnLeg.end - .8); frame();
  const returnTime = transport.time;
  await click('pause'); frame(); frame(); assert.equal(transport.time, returnTime);
  win.dispatchEvent(new Event('resize')); frame(); assert.equal(transport.time, returnTime, 'resizing a paused landing retains its clock');
  await click('resume'); assert.equal(body.dataset.state, 'travelling');
  seek(transport.duration + .01); frame();
  assert.equal(body.dataset.state, 'results');
  assert.equal(elements.get('result-route').textContent, '12 / 12 visited');
  assert.equal((elements.get('world-summary').innerHTML.match(/%<\/b>/g) ?? []).length, 12);
  assert.equal(saved.get(SCORE_STORAGE_KEY), carolBests, 'world records never overwrite carol records');
  assert.equal(saved.get('xmas-slay:instruments:jingle-bells'), instrumentPreference);
  assert.equal(JSON.parse(saved.get('xmas-slay:world-scores')).bests[world.key], session.finalScore);
  const worldSave = saved.get('xmas-slay:world-scores'); frame(); frame();
  assert.equal(saved.get('xmas-slay:world-scores'), worldSave, 'results record once');
  await click('replay'); frame();
  assert.equal(body.dataset.state, 'takeoff'); assert.equal(transport.time, 0);
  assert.equal(session.combo, 0); assert.equal(session.score, 0);
  await click('pause'); await click('choose-song-paused'); frame();
  assert.equal(body.dataset.state, 'ready'); assert.equal(elements.get('world-map-card').hidden, false);
  await click('world-back'); frame();
  assert.equal(body.dataset.page, 'home');
  await click('single-open'); frame();
  assert.equal(body.dataset.mode, 'carol'); assert.equal(elements.get('world-map-card').hidden, true);
  assert.equal(elements.get('deliveries').textContent, `0 / ${arrangeSong(jingle,{lead:true,tracks:[3]}).notes.length} delivered`);

  // Review the whole source without starting the clock or creating a score.
  const scoreSnapshot = saved.get(SCORE_STORAGE_KEY), frozenTime = transport.time;
  await click('instruments-button');
  assert.match(elements.get('review-stats').textContent, /targets\/s average/);
  assert.match(elements.get('review-overview').innerHTML, /Full song target density/);
  assert.match(elements.get('review-detail').innerHTML, /Playable pitch chart/);
  elements.get('review-speed').value = '2'; elements.get('review-speed').dispatchEvent(new Event('change'));
  assert.match(elements.get('review-stats').textContent, /at 2×/);
  elements.get('review-position').value = '50'; elements.get('review-position').dispatchEvent(new Event('input'));
  assert.match(elements.get('review-position-label').textContent, /^0:50\.0/);
  await click('review-busiest');
  assert.notEqual(elements.get('review-position-label').textContent, '0:00.0');
  for (const width of [340, 720]) {
    elements.get('review-detail').clientWidth = width;
    elements.get('review-overview').clientWidth = width;
    win.dispatchEvent(new Event('resize'));
    assert.match(elements.get('review-detail').innerHTML, new RegExp(`viewBox="0 0 ${width} 240"`));
    assert.doesNotMatch(elements.get('review-detail').innerHTML, /NaN|Infinity/);
    assert.doesNotMatch(elements.get('review-overview').innerHTML, /NaN|Infinity/);
  }
  check('instrument-lead', false); check('instrument-track-3', false);
  assert.equal(elements.get('instruments-apply').disabled, true);
  assert.equal(elements.get('instruments-save-default').disabled, true);
  assert.equal(elements.get('review-detail').innerHTML, '', 'invalid drafts cannot leave a stale chart visible');
  check('instrument-track-3', true);
  await click('review-stop');
  await click('review-play');
  const previewAudio = FakeAudioContext.instances.at(-1);
  assert.notEqual(previewAudio, audio, 'audition has its own clock');
  assert.equal(elements.get('review-play').textContent, 'Pause preview');
  previewAudio.advance((solo.notes[0].time + .001) / 2); frame();
  assert(previewAudio.leadNotes.length > 0, 'selected piano sounds without playing a flight');
  assert(previewAudio.leadNotes.every(note => note.program === 0 && !note.isDrum));
  assert.equal(previewAudio.backingNotes.length, 0, 'unchecked instruments, drums and count-in stay silent');
  assert.equal(transport.time, frozenTime);
  const soloStats = elements.get('review-stats').textContent;
  check('instrument-track-4', true);
  assert.notEqual(elements.get('review-stats').textContent, soloStats, 'instrument toggles update the real chart');
  assert.equal(elements.get('review-play').textContent, 'Pause preview', 'toggling parts keeps the audition playing');
  check('instrument-track-4', false);
  elements.get('review-position').value = '50'; elements.get('review-position').dispatchEvent(new Event('input'));
  assert.match(elements.get('review-position-label').textContent, /^0:50\.0/);
  await click('review-play');
  assert.equal(elements.get('review-play').textContent, 'Play selected parts');
  previewAudio.advance(1); frame();
  assert.match(elements.get('review-position-label').textContent, /^0:50\.0/, 'pause freezes the preview cursor');
  await click('review-play');
  await click('instruments-cancel');
  assert.equal(previewAudio.state, 'suspended', 'closing the dialog stops its sound');
  await click('instruments-button');
  check('instrument-lead', false);
  assert.equal(elements.get('review-play').textContent, 'Play selected parts', 'reopening cannot auto-play');
  await click('instruments-save-default');
  assert.deepEqual(JSON.parse(saved.get('xmas-slay:level-defaults:v1')).songs[jingle.id].selection, { lead: false, tracks: [3] });
  await click('instruments-export');
  const exported = JSON.parse(elements.get('instrument-export-json').value);
  assert.equal(Object.keys(exported.songs).length, carols.length);
  assert.deepEqual(exported.songs[jingle.id].selection, { lead: false, tracks: [3] });
  check('instrument-lead', true);
  await click('instruments-load-default');
  assert.equal(elements.get('instrument-lead').checked, false);
  assert.equal(elements.get('instrument-track-3').checked, true);

  const reviewPicker = elements.get('instrument-song-select');
  await click('review-play');
  assert.equal(elements.get('review-play').textContent, 'Pause preview');
  reviewPicker.value = 'silent-night'; reviewPicker.dispatchEvent(new Event('change'));
  assert.match(elements.get('instrument-song').textContent, /Silent Night/);
  assert.match(elements.get('review-position-label').textContent, /^0:00\.0/);
  assert.equal(elements.get('review-play').textContent, 'Play selected parts', 'changing songs pauses the audition');
  reviewPicker.value = jingle.id; reviewPicker.dispatchEvent(new Event('change'));
  assert.equal(elements.get('instrument-lead').checked, false, 'switching songs retains the review draft');
  assert.equal(elements.get('instrument-track-3').checked, true);
  reviewPicker.value = 'silent-night'; reviewPicker.dispatchEvent(new Event('change'));
  assert.equal(transport.time, frozenTime, 'reviewing and scrubbing never advances the game clock');
  assert.equal(saved.get(SCORE_STORAGE_KEY), scoreSnapshot, 'review never awards scores');
  await click('review-play');
  await click('instruments-apply'); frame();
  assert.equal(picker.value, 'silent-night', 'apply uses the song selected inside the reviewer');
  assert.equal(body.dataset.state, 'ready');
  assert.equal(elements.get('instruments-dialog').open, false);
  assert.equal(previewAudio.state, 'suspended', 'applying the song cannot leak preview audio');
});
