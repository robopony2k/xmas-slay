import test from 'node:test';
import assert from 'node:assert/strict';
import { DIFFICULTIES, difficultyIds, difficultyKey, DIFFICULTY_STORAGE_KEY, loadDifficulty, saveDifficulty } from '../.artifacts/unit/src/game/difficulty.mjs';
import { TUNING } from '../.artifacts/unit/src/game/types.mjs';
import { GameSession } from '../.artifacts/unit/src/game/session.mjs';
import { GameScene } from '../.artifacts/unit/src/game/scene.mjs';
import { MusicTransport } from '../.artifacts/unit/src/game/transport.mjs';
import { ApproachSpeedHistory, hitPrecision } from '../.artifacts/unit/src/game/scoring.mjs';
import { bellTone } from '../.artifacts/unit/src/game/instrument.mjs';
import { percussionBuffer, DRUMS } from '../.artifacts/unit/src/game/percussion.mjs';
import { carols } from '../.artifacts/unit/src/game/levels.mjs';
import { arrangeSong, challengeFor, challengeFromKey, defaultSelection, defaultChallenge } from '../.artifacts/unit/src/game/arrangement.mjs';
import { PersonalScores } from '../.artifacts/unit/src/game/personal-scores.mjs';
import { compileWorld } from '../.artifacts/unit/src/game/campaign.mjs';
import { installAudio, FakeAudioContext } from './fake-audio.mjs';

const fixture = kind => ({ id: 'difficulty-test', title: 'Test', artist: 'Test', duration: 3, bpm: 120, seed: 1,
  notes: [{ id: 'target', time: 1, pitch: 'C5', kind: kind ?? 'fly' }] });
const gameFor = (profile, kind) => new GameSession(fixture(kind), undefined, profile);
function crossing(profile, offset) {
  const game = gameFor(profile), height = game.melody.height(game.level.notes[0]) + offset;
  game.advance(.9, height, profile.cruiseRate);
  const result = game.advance(1, height, profile.cruiseRate)[0];
  return { game, result, height };
}
const close = (actual, expected) => assert(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);

test('difficulty preferences survive storage and safely fall back when unavailable or invalid', () => {
  const values = new Map(), storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  assert.equal(loadDifficulty(storage), 'normal');
  for (const id of difficultyIds) { saveDifficulty(storage, id); assert.equal(loadDifficulty(storage), id); }
  for (const value of ['unknown', 'NORMAL', '', '{}', '__proto__']) {
    values.set(DIFFICULTY_STORAGE_KEY, value); assert.equal(loadDifficulty(storage), 'normal');
  }
  const broken = { getItem() { throw Error('blocked'); }, setItem() { throw Error('blocked'); } };
  assert.equal(loadDifficulty(broken), 'normal'); assert.equal(loadDifficulty(null), 'normal');
  assert.doesNotThrow(() => saveDifficulty(broken, 'expert'));
});

for (const id of difficultyIds) {
  const profile = DIFFICULTIES[id];
  test(`${id}: steering endpoints, easing and reset use the selected speed range`, async t => {
    installAudio(t);
    for (const fps of [30, 60, 120]) {
      const transport = new MusicTransport(100, 120, 4, 0, undefined, profile);
      assert.equal(transport.rate, profile.cruiseRate);
      for (const [axis, expected] of [[-1, profile.minRate], [1, profile.maxRate], [0, profile.cruiseRate]]) {
        const previous = transport.rate; transport.updateRate(axis, 1 / fps);
        assert(transport.rate >= Math.min(previous, expected) && transport.rate <= Math.max(previous, expected));
        for (let frame = 0; frame < fps * 3; frame++) transport.updateRate(axis, 1 / fps);
        close(transport.rate, expected);
      }
      await transport.play();
      const audio = FakeAudioContext.instances.at(-1);
      audio.advance(.25); close(transport.time, .25 * profile.cruiseRate);
      transport.pause(); const time = transport.time, rate = transport.rate;
      audio.advance(1); assert.equal(transport.time, time); assert.equal(transport.rate, rate);
      await transport.play(); audio.advance(.25); close(transport.time, time + .25 * rate);
      transport.reset(); assert.equal(transport.time, 0); assert.equal(transport.rate, profile.cruiseRate);
      transport.setDifficulty(DIFFICULTIES.normal); assert.equal(transport.rate, 1);
    }
  });

  test(`${id}: Perfect, Good and roof boundaries and precision follow the profile`, () => {
    assert.equal(crossing(profile, profile.perfectHeight).result.judgment, 'perfect');
    assert.equal(crossing(profile, profile.perfectHeight + .00001).result.judgment, 'good');
    assert.equal(crossing(profile, profile.goodHeight).result.judgment, 'good');
    const outside = crossing(profile, profile.goodHeight + .00001);
    assert.equal(outside.result, undefined);
    const roof = crossing(profile, profile.roofHeight);
    const result = roof.game.advance(1 + profile.roof + .001, roof.height, profile.cruiseRate)[0];
    assert.equal(result.judgment, 'roof'); assert.equal(result.difficulty, id);
    const miss = crossing(profile, profile.roofHeight + .00001);
    assert.equal(miss.game.advance(1 + profile.roof + .001, miss.height, profile.cruiseRate)[0].judgment, 'miss');
    close(hitPrecision(profile.goodHeight, profile.good, profile), .25);
    close(hitPrecision(0, 0, profile), 1);
    close(bellTone({ ...result, heightError: (profile.goodHeight + profile.roofHeight) / 2 }).cents, -52.5);
  });

  test(`${id}: late allowance and reverse pickups use the same scaled zones`, () => {
    for (const [delay, expected] of [[profile.good, true], [profile.good + .001, false]]) {
      const game = gameFor(profile), target = game.melody.height(game.level.notes[0]);
      game.advance(1 + delay, target + .2, profile.cruiseRate);
      const results = game.advance(1 + delay, target, profile.cruiseRate);
      assert.equal(results.some(result => result.judgment === 'good'), expected);
    }
    const game = gameFor(profile), target = game.melody.height(game.level.notes[0]);
    game.advance(1.5, target + .2, profile.cruiseRate);
    assert.equal(game.misses, 1);
    game.advance(1.6, target, profile.cruiseRate, 1.5);
    const recovered = game.advance(1.7, target, profile.cruiseRate, .9)[0];
    assert.equal(recovered.judgment, 'good'); assert(recovered.error >= profile.good);
    assert.equal(game.misses, 0); assert.equal(game.delivered, 1);
    assert.equal(game.advance(1.8, target, profile.cruiseRate, 1.1).length, 0);
    close(recovered.approachSpeed, profile.cruiseRate);
  });

  test(`${id}: sustained speed history includes both extremes and survives pruning`, () => {
    for (const rate of [profile.minRate, profile.maxRate]) {
      const history = new ApproachSpeedHistory(profile);
      close(history.averageBefore(0), profile.cruiseRate);
      history.record(0, 1, rate); close(history.averageBefore(1), rate);
      history.prune(1); history.record(1, 2, rate); close(history.averageBefore(2), rate);
      const game = gameFor(profile, 'accent'), target = game.melody.height(game.level.notes[0]);
      game.advance(.9, target, rate); const hit = game.advance(1, target, rate)[0];
      assert.equal(hit.points, TUNING.basePoints * TUNING.goldBonus);
      close(game.averageApproachSpeed, rate); close(game.speedBonus, 4 ** (rate - 1));
    }
  });
}

test('challenge identities round-trip every difficulty and preserve released Normal keys', () => {
  for (const song of carols) {
    const normal = challengeFor(song, defaultSelection(song));
    const keys = new Set();
    assert(!normal.key.includes('difficulty'));
    for (const id of difficultyIds) {
      const challenge = challengeFor(song, defaultSelection(song), id);
      assert.deepEqual(challengeFromKey(carols, challenge.key), challenge);
      assert(defaultChallenge(carols, challenge.key)); keys.add(challenge.key);
      assert.equal(arrangeSong(song, defaultSelection(song), id).challenge.key, challenge.key);
      assert(challenge.label.includes(DIFFICULTIES[id].label));
    }
    assert.equal(keys.size, 4);
    for (const suffix of ['-difficulty1-normal', '-difficulty2-easy', '-difficulty1-unknown']) {
      assert.equal(challengeFromKey(carols, normal.key + suffix), null);
    }
  }
});

test('carol and World bests remain separate across modes, including legacy Normal saves', () => {
  const values = new Map(), storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  const song = carols[0], normal = challengeFor(song, defaultSelection(song));
  new PersonalScores([], storage, key => challengeFromKey(carols, key) !== null).record(normal.key, 500);
  const scores = new PersonalScores([], storage, key => challengeFromKey(carols, key) !== null);
  assert.equal(scores.best(normal.key), 500);
  const world = compileWorld(), keys = difficultyIds.map(id => difficultyKey(world.key, id));
  const worldScores = new PersonalScores(keys, storage, undefined, 'xmas-slay:world-scores');
  difficultyIds.forEach((id, i) => {
    scores.record(challengeFor(song, defaultSelection(song), id).key, 100 + i);
    worldScores.record(difficultyKey(world.key, id), 200 + i);
  });
  const reloaded = new PersonalScores(keys, storage, undefined, 'xmas-slay:world-scores');
  difficultyIds.forEach((id, i) => assert.equal(reloaded.best(difficultyKey(world.key, id)), 200 + i));
  assert.equal(scores.best(normal.key), 500);
  assert.equal(keys[1], world.key);
});

test('procedural drums have enough buffer for the slowest supported playback', t => {
  installAudio(t); const context = new FakeAudioContext();
  for (const [sound, spec] of Object.entries(DRUMS)) {
    assert(percussionBuffer(context, sound).duration >= spec.duration / DIFFICULTIES.easy.minRate);
  }
});

test('receiver halos render the selected Perfect and Good heights at phone and desktop sizes', () => {
  for (const id of difficultyIds) for (const [width, height] of [[390, 844], [1366, 768]]) {
    const profile = DIFFICULTIES[id], game = gameFor(profile);
    const scene = new GameScene(game.level, {}); scene.resize(width, height);
    const ellipses = [], gradient = { addColorStop() {} };
    const context = new Proxy({}, { get(target, key) {
      if (key in target) return target[key];
      if (key === 'ellipse') return (...args) => ellipses.push(args);
      if (key === 'createLinearGradient') return () => gradient;
      return () => {};
    } });
    scene.drawTiming(context, game, .8, true);
    const halos = ellipses.filter(args => args[0] === scene.receiverX);
    assert(halos.some(args => args[2] === 16 && Math.abs(args[3] - height * profile.goodHeight) < 1e-8));
    assert(halos.some(args => args[2] === 10 && Math.abs(args[3] - height * profile.perfectHeight) < 1e-8));
  }
});

test('touch flight aligns noteheads, receiver and judgment windows without changing encounter timing', () => {
  const near = (actual, expected) => assert(Math.abs(actual - expected) < 1e-8, `${actual} should equal ${expected}`);
  const profile = DIFFICULTIES.normal;
  const game = gameFor(profile, 'accent');
  const scene = new GameScene(game.level, {});
  const [width, height] = [740, 250];
  const area = { left: 92, right: 720, top: 74, bottom: 184 };
  const noteHeight = game.melody.height(game.level.notes[0]);
  Object.assign(scene.flight, { phase: 'airborne', height: noteHeight, groundBlend: 0, horizontal: -.7 });
  scene.resize(width, height);
  const encounter = scene.encounterTime(1);
  scene.resize(width, height, area);
  near(scene.encounterTime(1), encounter);
  near(scene.altitudeAt(area.top), TUNING.flightTop);
  near(scene.altitudeAt(area.bottom), TUNING.flightBottom);
  assert(scene.receiverX > area.left);
  scene.flight.horizontal = 0;
  scene.update(0, 1, 1, true);
  const ellipses = [];
  const context = new Proxy({}, { get(target, key) {
    if (key in target) return target[key];
    if (key === 'ellipse') return (...args) => ellipses.push(args);
    if (key === 'createLinearGradient') return () => ({ addColorStop() {} });
    return () => {};
  } });
  scene.drawTiming(context, game, 1, true);
  const note = ellipses.find(([, , radius]) => radius === 9);
  const halo = ellipses.find(([, , radius]) => radius === 16);
  assert(note && halo);
  near(note[0], halo[0]); near(note[1], halo[1]);
  near(scene.altitudeAt(halo[1]), noteHeight);
  near(halo[3], scene.pixelsPerAltitude * profile.goodHeight);
});
