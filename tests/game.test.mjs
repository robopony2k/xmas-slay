import test from 'node:test';
import assert from 'node:assert/strict';
import { legacyJingleBells as jingleBells } from './legacy-levels.mjs';
import { GameSession } from '../.artifacts/unit/src/game/session.mjs';
import { DIFFICULTIES } from '../.artifacts/unit/src/game/difficulty.mjs';
import { GameScene } from '../.artifacts/unit/src/game/scene.mjs';
import { FlightController, routePosition, routeTime } from '../.artifacts/unit/src/game/flight.mjs';
import { MelodyMap } from '../.artifacts/unit/src/game/melody.mjs';
import { TUNING, pitchStep } from '../.artifacts/unit/src/game/types.mjs';
import { flightKey } from '../.artifacts/unit/src/game/input.mjs';
import { cottageShape, cottageBase } from '../.artifacts/unit/src/game/cottages.mjs';
import { flightLayout, leadPosition, pointerTempo } from '../.artifacts/unit/src/game/steering.mjs';
import { SantaSleighLayer } from '../.artifacts/unit/src/render/layers/santa.mjs';
import { deerGait, deerLeg, santaThrowArm, santaHandPoint, THROW_RELEASE_DELAY } from '../.artifacts/unit/src/render/layers/team-art.mjs';
import { ApproachSpeedHistory, hitPrecision, tallyScore } from '../.artifacts/unit/src/game/scoring.mjs';
import { snowWakeVelocity, driftSnow } from '../.artifacts/unit/src/game/snow-wake.mjs';
import { departureOpacity, drawNorthPole } from '../.artifacts/unit/src/game/departure.mjs';

const fixture = (times = [1, 2, 3, 4, 5, 6, 7, 8, 9], kind = 'fly') => ({
  id: 'test', title: 'Test carol', artist: 'Test', audioUrl: '/test.mp3', duration: 15,
  bpm: 120, seed: 1, notes: times.map((time, i) => ({ id: `note-${i}`, time, pitch: 'C6', kind })),
});
const target = game => game.melody.height(game.level.notes[0]);
const collect = (game, time, offset = 0) => game.advance(time, target(game) + offset).at(-1);
// Place the lead just past an uncollected note, then correct altitude at that
// position to exercise a precise late-entry height and timing independently.
const contact = (game, heightError = 0, timingError = 0, rate = 1) => {
  const time = 1 + timingError, height = target(game) + heightError;
  if (timingError > 0) game.advance(time, target(game) + .2, rate);
  return game.advance(time, height, rate).at(-1);
};
const chart = async () => jingleBells;

test('any pitch in a simultaneous group collects one target and scores once', () => {
  for (const kind of ['fly', 'accent']) for (const pitch of ['C6', 'E6', 'G6']) {
    const level = fixture([1], kind);
    level.notes[0].voices = ['C6', 'E6', 'G6'].map(pitch => ({ pitch, duration: .5 }));
    const game = new GameSession(level);
    const height = game.melody.heightForStep(pitchStep(pitch));
    game.advance(.9, height);
    const events = game.advance(1, height);
    assert.equal(events.length, 1); assert.equal(events[0].judgment, 'perfect');
    assert.equal(game.delivered, 1); assert.equal(game.score, kind === 'accent' ? 200 : 100); assert.equal(game.resolved.size, 1);
    game.advance(1.02, game.melody.heightForStep(pitchStep('G6')));
    assert.equal(game.delivered, 1, 'another member cannot collect the group again');
    assert.equal(game.melody.lanes.length, 3, 'keyboard assist includes every chord member');
  }
});

test('late corrections and roof contacts measure the closest member of the group', () => {
  const level = fixture([1], 'fly');
  level.notes[0].voices = ['C6', 'G6'].map(pitch => ({ pitch, duration: .5 }));
  const late = new GameSession(level), y = late.melody.heightForStep(pitchStep('G6'));
  late.advance(1, y - .1);
  const result = late.advance(1.1, y)[0];
  assert.equal(result.judgment, 'good'); assert(result.error > 0 && result.error < .1);
  const roof = new GameSession(level);
  roof.advance(1, y - .05);
  assert.equal(roof.advance(1.25, y - .05)[0].judgment, 'roof');
  const miss = new GameSession(level);
  miss.advance(1, y - .15);
  assert.equal(miss.advance(1.25, y - .15)[0].judgment, 'miss');
});

test('group validation rejects missing lead voices, duplicate pitches, and invalid lengths', () => {
  for (const voices of [[], [{ pitch: 'E6', duration: 1 }],
    [{ pitch: 'C6', duration: 1 }, { pitch: 'C6', duration: 1 }],
    [{ pitch: 'C6', duration: 0 }], [{ pitch: 'C6', duration: Infinity }], [{ pitch: 'C6', duration: 15 }]]) {
    const level = fixture([1]); level.notes[0].voices = voices;
    assert.throws(() => new GameSession(level), /group|lead/);
  }
});

test('all members of a group render at the same crossing and disappear together', () => {
  const level = fixture([5], 'fly');
  level.notes[0].voices = ['C6', 'E6', 'G6'].map(pitch => ({ pitch, duration: .5 }));
  const game = new GameSession(level), scene = new GameScene(level, {});
  scene.resize(1280, 720); scene.update(0, 5, 1, false);
  const heads = [];
  const ctx = new Proxy({}, { get: (_target, key) => (key === 'createLinearGradient' || key === 'createRadialGradient') ? () => ({ addColorStop() {} })
    : key === 'ellipse' ? (...args) => { if (args[2] === 7) heads.push(args); } : () => {} });
  scene.drawTiming(ctx, game, 5, true);
  assert.equal(heads.length, 3); assert.equal(new Set(heads.map(h => h[0])).size, 1);
  const height = game.melody.heightForStep(pitchStep('E6'));
  game.advance(4.9, height); game.advance(5, height);
  heads.length = 0; scene.drawTiming(ctx, game, 5, true); assert.equal(heads.length, 0);
});

test('gold notes retain their larger heads and show the points badge on desktop and phones', () => {
  for (const [width, height] of [[390, 844], [1280, 720]]) {
    const level = fixture([5, 5.5]); level.notes[0].kind = 'accent';
    const game = new GameSession(level), scene = new GameScene(level, {});
    scene.resize(width, height); scene.update(0, 5, 1, false);
    const labels = [], heads = [];
    const ctx = new Proxy({}, { get: (_target, key) => (key === 'createLinearGradient' || key === 'createRadialGradient') ? () => ({ addColorStop() {} })
      : key === 'fillText' ? text => labels.push(text)
      : key === 'ellipse' ? (_x, _y, radius) => heads.push(radius) : () => {} });
    scene.drawTiming(ctx, game, 5, true);
    assert(labels.includes('2\u00d7')); assert(!labels.includes('SPACE'));
    assert(heads.includes(9)); assert(heads.includes(7));
  }
});

test('rendered parallax speeds increase from distant trees through the village to foreground houses', async () => {
  const level = await chart();
  const scene = new GameScene(level, {});
  let canvasDepth = 0;
  const ctx = new Proxy({}, { get(target, key) {
    if (key === 'createRadialGradient') return () => ({ addColorStop() {} });
    return target[key] ?? (() => {});
  } });
  ctx.save = () => canvasDepth++; ctx.restore = () => canvasDepth--;
  for (const [w, h] of [[390, 844], [1280, 720], [1920, 1080]]) {
    scene.resize(w, h);
    const capture = time => {
      scene.update(0, time, 1, false);
      const trees = [], village = [];
      scene.tree = (_ctx, x, y, tree) => trees.push({ x, y, id: tree.id, layer: tree.layer });
      // Capture house placement, excluding transforms inside a window's glow.
      ctx.translate = (x, y) => { if (canvasDepth === 1) village.push({ x, y }); };
      scene.drawLandscape(ctx);
      scene.drawVillage(ctx);
      return { trees, village, house: scene.house(level.notes[20], time) };
    };
    for (const time of [1, 20, 60, 100]) {
      const before = capture(time), after = capture(time + .05);
      const treeSpeeds = [0, 1, 2].map(layer => {
        const a = before.trees.find(a => a.layer === layer && after.trees.some(b => b.id === a.id));
        assert(a, 'a stable tree remains visible in each band');
        const b = after.trees.find(b => b.id === a.id);
        return a.x - b.x;
      });
      const a = before.village.find(a => after.village.some(b => b.y === a.y));
      assert(a, 'a stable cottage remains visible');
      const b = after.village.find(b => b.y === a.y);
      const distances = [...treeSpeeds, a.x - b.x, before.house.x - after.house.x];
      for (let i = 0; i < distances.length; i++) {
        assert(distances[i] > 0, 'each depth scrolls left during flight');
        if (i) assert(distances[i] > distances[i - 1], 'a layer behind must scroll slower than the layer in front');
      }
    }
  }
});

test('cottages have one or two floors and the midground stays smaller at every viewport size', async () => {
  const level = await chart();
  const scene = new GameScene(level, {});
  for (const [w, h] of [[390, 844], [1280, 720], [1920, 1080], [1280, 480]]) {
    scene.resize(w, h);
    const houses = level.notes.map(n => scene.house(n, 12));
    assert(houses.filter(b => b.stories === 1).length > houses.length / 2);
    assert(houses.some(b => b.stories === 2));
    for (const b of houses) {
      assert(b.stories === 1 || b.stories === 2);
      assert(b.height / b.width < .81, 'walls retain cottage proportions');
      const mid = cottageShape(level.seed + b.index * 71, scene.houseScale * .46);
      assert(mid.width < Math.min(...houses.map(house => house.width)) * .6);
      assert.equal(mid.stories, b.stories);
    }
  }
});

test('clouds scroll left behind the distant trees at every flight tempo without camera wrap jumps', () => {
  const gradient = { addColorStop() {} };
  const ctx = new Proxy({}, { get: (target, key) => target[key] ??
    (String(key).startsWith('create') ? () => gradient : () => {}) });
  for (const [width, height] of [[390, 844], [1280, 720], [1920, 1080], [568, 320]]) {
    const level = fixture(), game = new GameSession(level), scene = new GameScene(level, {});
    scene.resize(width, height);
    let positions, translatedX;
    ctx.translate = x => { translatedX = x; };
    scene.clouds.drawCloud = (_ctx, cloud) => positions.set(cloud, translatedX);
    const capture = (time, dt, rate) => {
      scene.update(dt, time, rate, true);
      positions = new Map();
      // Exercise the camera supplied by the full gameplay draw, too.
      scene.draw(ctx, game, time, true);
      return positions;
    };
    for (const rate of [TUNING.minRate, 1, TUNING.maxRate]) {
      // Include both sides of the former modulo boundary, and a long flight.
      const boundary = routeTime(width * 5 / scene.units);
      for (const time of [1, 20, 60, 100, boundary - .01, 10000]) {
        const before = capture(time, 0, rate), after = capture(time + .05 * rate, .05, rate);
        const treeDistance = (routePosition(time + .05 * rate) - routePosition(time)) * scene.units * .08;
        let visible = 0;
        for (const [cloud, x] of before) {
          if (x + cloud.width < 8 || x > width - 8) continue;
          visible++;
          const distance = x - after.get(cloud);
          assert(distance > 0, 'visible clouds always move left during flight');
          assert(distance < treeDistance, `clouds remain behind the farthest trees: ${width}px, time ${time}, tempo ${rate}, cloud ${distance}, trees ${treeDistance}`);
        }
        assert(visible > 0, `a cloud remains visible at ${width}px, time ${time}, tempo ${rate}`);
      }
    }
  }
});

test('clouds pause, recycle over long flights, and return to their original sky on restart', () => {
  const scene = new GameScene(fixture(), {});
  scene.resize(1280, 720);
  const positions = () => {
    const result = [];
    const ctx = { save() {}, restore() {}, translate(x, y) { result.push([x, y]); } };
    scene.clouds.drawCloud = () => {};
    scene.clouds.draw(ctx, { x: scene.scroll, y: 0 });
    return result;
  };
  const start = positions(), count = scene.clouds.clouds.length;
  scene.clouds.update(300);
  scene.update(0, 300, 1, true);
  const travelled = positions();
  assert.notDeepEqual(travelled, start);
  scene.update(10, 300, 1, false);
  assert.deepEqual(positions(), travelled, 'paused clouds stay still');
  for (const [x, y] of travelled) assert(Number.isFinite(x) && Number.isFinite(y));
  assert.equal(scene.clouds.clouds.length, count, 'recycling keeps the sky populated with bounded work');
  scene.reset();
  assert.deepEqual(positions(), start, 'restart restores the same cloud field');
  scene.resize(1280, 720);
  assert.deepEqual(positions(), start, 'resizing back is deterministic');
});

test('foundations stay in the rendered terrain across the song, launch, slopes and resizing', async () => {
  const level = await chart();
  const scene = new GameScene(level, {});
  for (const [w, h] of [[390, 844], [1280, 720], [1920, 1080]]) {
    scene.resize(w, h);
    for (const blend of [1, .5, 0]) {
      scene.flight.groundBlend = blend;
      for (const time of [0, 1.5, 3, 20, 60, 100]) {
        scene.update(0, time, 1, false);
        for (const n of level.notes) {
          const b = scene.house(n, time);
          const left = b.x - b.width * .64;
          const width = b.width + 7 * b.scale;
          for (let i = 0; i <= 32; i++) {
            assert(b.ground >= scene.groundY(left + width * i / 32 + scene.scroll),
              `${n.id}: foundation floats above the snow`);
          }
          assert.equal(b.y, b.ground + b.receiver.y, 'delivery endpoint follows the drawn receiver');
        }
      }
      for (let i = -2; i < 80; i++) {
        const shape = cottageShape(level.seed + i * 71, scene.houseScale * .46);
        const x = i * 132 * scene.houseScale;
        const base = cottageBase(x, shape, wx => scene.villageGroundY(wx));
        for (let k = 0; k <= 32; k++) {
          const wx = x - shape.width * .64 + (shape.width + 7 * shape.scale) * k / 32;
          assert(base >= scene.villageGroundY(wx), 'midground foundation floats');
        }
      }
    }
  }
});

test('physical and assistive keyboard input use the same flight controls', () => {
  assert.equal(flightKey({ code: 'KeyW', key: 'z' }), 'KeyW');
  for (const [key, code] of [['W', 'KeyW'], ['d', 'KeyD'], [' ', 'Space'], ['Escape', 'Escape'], ['ArrowUp', 'ArrowUp']])
    assert.equal(flightKey({ code: '', key }), code);
});

test('pitch mapping preserves staff intervals and stays in the playable sky', async () => {
  const level = await chart(); const map = new MelodyMap(level.notes);
  assert.equal(pitchStep('Bb5'), pitchStep('B5'));
  assert(map.height({ pitch: 'C7' }) < map.height({ pitch: 'C6' }));
  for (const note of level.notes) for (const height of map.heights(note)) assert(height >= TUNING.flightTop - 1e-9 && height <= TUNING.flightBottom + 1e-9);
  assert.equal(level.notes.filter(n => n.kind === 'accent').length, 8);
  assert.equal(level.notes.at(-1).kind, 'accent');
});

test('ordinary notes collect at their timestamp without Space and never early', () => {
  const game = new GameSession(fixture([1], 'fly')); const y = target(game);
  assert.equal(game.advance(.99, y).length, 0);
  assert.equal(game.advance(1, y)[0].judgment, 'perfect');
  assert.equal(game.advance(1.01, y).length, 0);
  assert.equal(game.score, 100);
});

test('touching the right altitude early does not substitute for meeting the beat', () => {
  const game = new GameSession(fixture([1], 'fly')); const y = target(game);
  game.advance(.9, y); game.advance(1, y + .2);
  assert.equal(game.delivered, 0);
  assert.equal(game.advance(1.25, y + .2)[0].judgment, 'miss');
});

test('both note kinds share Perfect, Good, roof, and miss boundaries', () => {
  for (const kind of ['fly', 'accent']) for (const [offset, expected] of [[.018, 'perfect'], [.01801, 'good'], [.035, 'good'], [.03501, 'roof'], [.06, 'roof'], [.06001, 'miss']]) {
    const game = new GameSession(fixture([1], kind)); const y = target(game) + offset;
    game.advance(.9, y);
    const events = [...game.advance(1, y), ...game.advance(1.25, y)];
    assert.equal(events[0].judgment, expected, `height offset=${offset}`);
  }
});

test('late corrections for either kind collect as Good but cannot become Perfect', () => {
  for (const kind of ['fly', 'accent']) {
    const game = new GameSession(fixture([1], kind)); const y = target(game);
    game.advance(1, y + .1);
    const result = game.advance(1.15, y)[0];
    assert.equal(result.judgment, 'good'); assert(result.error > 0 && result.error < .15);
  }
});

test('correction after the Good window becomes a roof hit', () => {
  const game = new GameSession(fixture([1], 'fly')); const y = target(game);
  game.advance(1, y + .2); game.advance(1.2, y);
  assert.equal(game.advance(1.25, y)[0].judgment, 'roof');
});

test('holding the same altitude collects repeated notes separately', () => {
  const game = new GameSession(fixture([1, 1.13, 1.26], 'fly')); const y = target(game);
  game.advance(.9, y);
  const result = game.advance(1.3, y);
  assert.equal(result.length, 3); assert(result.every(r => r.judgment === 'perfect'));
  assert.equal(game.bestCombo, 3);
});

test('crossings in one frame score chronologically, including late corrections', () => {
  const level = fixture([1, 1.03, 3], 'fly');
  level.notes[0].pitch = 'C6'; level.notes[1].pitch = 'B5'; level.notes[2].pitch = 'F5';
  const game = new GameSession(level);
  const high = game.melody.height(level.notes[0]);
  game.advance(1, high + .1);
  const events = game.advance(1.2, high - .1);
  assert.equal(events[0].note.id, 'note-1'); assert.equal(events[1].note.id, 'note-0');
  assert(events[0].time < events[1].time);
});

test('delivery precision and gold values are independent of approach speed', () => {
  for (const kind of ['fly', 'accent']) for (const rate of [.8, 1, 2]) {
    const expected = [100, 50, 25];
    for (const [i, heightError, timingError] of [[0, 0, 0], [1, .035, 0], [1, 0, .15], [2, .035, .15]]) {
      const game = new GameSession(fixture([1], kind));
      const result = contact(game, heightError, timingError, rate);
      assert.equal(result.points, expected[i] * (kind === 'accent' ? 2 : 1)); assert.equal(result.approachSpeed, rate);
      assert.equal(result.streakMultiplier, 1); assert(Math.abs(result.heightError - heightError) < 1e-12);
      assert(Math.abs(result.error - timingError) < 1e-12);
    }
  }
});

test('precision rewards closeness continuously within Perfect and Good, for both axes', () => {
  for (const dimension of ['height', 'timing']) {
    const offsets = dimension === 'height' ? [0, .005, .01, .018, .018001, .025, .035] : [0, .02, .04, .08, .080001, .12, .15];
    let previous = null;
    for (const offset of offsets) {
      for (const sign of dimension === 'height' ? [-1, 1] : [1]) {
        const game = new GameSession(fixture([1]));
        const result = contact(game, dimension === 'height' ? offset * sign : 0, dimension === 'timing' ? offset : 0);
        assert.equal(result.judgment, (dimension === 'height' ? offset <= .018 : offset === 0) ? 'perfect' : 'good');
        const expected = 1 - .5 * offset / (dimension === 'height' ? .035 : .15);
        assert(Math.abs(result.precisionFactor - expected) < 1e-12);
        if (previous) assert(result.precisionFactor < previous.precisionFactor && result.points <= previous.points);
      }
      const game = new GameSession(fixture([1]));
      previous = contact(game, dimension === 'height' ? offset : 0, dimension === 'timing' ? offset : 0);
    }
  }
});

test('gold bonus rounds only once with precision and the earned streak tier', () => {
  for (const kind of ['fly', 'accent']) {
    const game = new GameSession(fixture([1, 2, 3, 4, 5], kind));
    for (let time = 1; time < 5; time++) collect(game, time);
    game.advance(5.04, target(game) + .2, 1.37);
    const result = game.advance(5.04, target(game) + .0124115, 1.37).at(-1);
    const base = 100 * (kind === 'accent' ? 2 : 1) * hitPrecision(.0124115, .04);
    assert.equal(result.streakMultiplier, 2);
    assert.equal(result.points, Math.round(base * 2));
    assert.notEqual(result.points, Math.round(base) * 2);
    assert.equal(result.multiplierChange, 'up');
    assert(Math.abs(game.averagePrecision - (4 + result.precisionFactor) / 5) < 1e-12);
  }
});

test('speed bonus averages active real time, resists flicks, and survives stationary playheads', () => {
  const game = new GameSession(fixture([1])); const y = target(game);
  game.advance(.8, y, .8);
  // Frozen playheads represent pause/buffering: neither idle frames nor new
  // requested rates can replace the existing approach history.
  for (let i = 0; i < 120; i++) game.advance(.8, y, 2);
  const result = game.advance(1, y, 2).at(-1);
  // Last .5 real seconds: .4 at .8x, then .1 at 2x.
  assert(Math.abs(result.approachSpeed - 1.04) < 1e-12);
  assert.equal(result.points, 100);
  assert.equal(game.finalScore, Math.round(100 * 4 ** .04));
  const sustained = new GameSession(fixture([2])); const sy = target(sustained);
  sustained.advance(1, sy, .8);
  assert.equal(sustained.advance(2, sy, 2).at(-1).points, 100);
  assert.equal(sustained.finalScore, 400);
  const restarted = new GameSession(fixture([.1]));
  assert.equal(restarted.advance(.1, target(restarted), .8).at(-1).approachSpeed, .8, 'new runs use only available approach history');
});

test('each crossing gets its own interpolated altitude and historical speed, even in a stalled frame', () => {
  const game = new GameSession(fixture([1, 1.1], 'fly')); const y = target(game);
  game.advance(.9, y + .02, .8);
  const results = game.advance(1.2, y - .01, 2);
  assert.equal(results.length, 2);
  assert(Math.abs(results[0].heightError - .01) < 1e-12);
  assert(results[1].heightError < 1e-12);
  assert(Math.abs(results[0].approachSpeed - .92) < 1e-12);
  assert(Math.abs(results[1].approachSpeed - 1.04) < 1e-12);
  assert.deepEqual(results.map(r => r.points), [86, 100]);
  const stalled = new GameSession(fixture([1, 1.1, 2], 'fly')); const sy = target(stalled);
  stalled.advance(.9, sy, .8);
  const crossed = stalled.advance(8, sy, 2);
  assert(Math.abs(crossed[0].approachSpeed - .92) < 1e-12, 'future fast playback cannot inflate an earlier hit');
  assert.equal(crossed.at(-1).approachSpeed, 2);
});

test('late corrections use first-entry height and lateness rather than the frame endpoint', () => {
  const game = new GameSession(fixture([1], 'fly')); const y = target(game);
  game.advance(1, y + .1);
  const result = game.advance(1.15, y)[0];
  assert.equal(result.judgment, 'good');
  assert(Math.abs(result.time - 1.0975) < 1e-12);
  assert(Math.abs(result.heightError - .035) < 1e-12);
  assert(Math.abs(result.precisionFactor - .3375) < 1e-12);
  assert.equal(result.points, 34);
});

test('failed gold and ordinary notes earn no points or precision statistics', () => {
  for (const kind of ['fly', 'accent']) {
    const game = new GameSession(fixture([1, 2, 3], kind)), y = target(game);
    assert.equal(game.averagePrecision, null); assert.equal(game.averageApproachSpeed, null);
    game.advance(1, y + .05, 2);
    const roof = game.advance(1.25, y + .05, 2)[0];
    game.advance(2, y + .2, 2);
    const miss = game.advance(2.25, y + .2, 2)[0];
    assert.equal(roof.judgment, 'roof'); assert.equal(miss.judgment, 'miss');
    for (const result of [roof, miss]) {
      assert.equal(result.points, 0); assert.equal(result.precisionFactor, 0);
    }
    assert.equal(game.averagePrecision, null);
    const hit = game.advance(3, y, 2).at(-1);
    game.finish();
    assert.equal(game.delivered, 1); assert.equal(game.averagePrecision, hit.precisionFactor);
    assert.equal(game.averageApproachSpeed, hit.approachSpeed);
    const empty = new GameSession(fixture([1], kind)); empty.finish();
    assert.equal(empty.averagePrecision, null); assert.equal(empty.averageApproachSpeed, 1);
    assert.equal(empty.finalScore, 0);
  }
});

test('approach history stays bounded through long runs with frequent rate changes', () => {
  const history = new ApproachSpeedHistory(); let songTime = 0;
  for (let i = 0; i < 12000; i++) {
    const rate = i % 2 ? .8 : 2, end = songTime + rate / 120;
    history.record(songTime, end, rate); history.prune(end); songTime = end;
  }
  assert(history.segments.length < 250);
  assert(Math.abs(history.averageBefore(songTime) - 1.4) < 1e-9);
});

test('exponential final bonus uses every target equally, including failed gold and chord targets', () => {
  const level = fixture([1, 2, 3]); level.notes[0].kind = 'accent';
  level.notes[1].voices = [{ pitch: 'C6', duration: .2 }, { pitch: 'E6', duration: .2 }];
  const game = new GameSession(level), y = target(game);
  game.advance(1, y + .2, .8);
  game.advance(1.25, y + .2, 2);
  const hit = game.advance(2, y, 2).at(-1);
  game.advance(3, y + .2, 1.5); game.advance(3.25, y + .2, 1.5);
  assert.equal(hit.points, 100);
  assert(Math.abs(game.averageApproachSpeed - (.8 + 2 + 1.5) / 3) < 1e-12);
  const speed = game.averageApproachSpeed;
  game.advance(12, y, 2); // Racing through silence cannot inflate the bonus.
  assert.equal(game.averageApproachSpeed, speed);
  game.finish();
  assert.equal(game.finalScore, Math.round(100 * 4 ** (speed - 1)));
  assert.equal(game.delivered, 1); assert.equal(game.misses, 2);
});

test('speed curve anchors and all-miss runs remain finite, with finish frozen and idempotent', () => {
  for (const [rate, bonus] of [[.8, 4 ** -.2], [1, 1], [1.5, 2], [2, 4]]) {
    const game = new GameSession(fixture([1]));
    game.advance(1, target(game), rate);
    assert(Math.abs(game.speedBonus - bonus) < 1e-12);
    game.finish();
    const state = JSON.stringify(game), finalScore = game.finalScore;
    assert.equal(finalScore, Math.round(100 * bonus));
    assert.deepEqual(game.finish(), []); assert.deepEqual(game.advance(15, .88, 2), []);
    assert.equal(JSON.stringify(game), state); assert.equal(game.finalScore, finalScore);
    const missed = new GameSession(fixture([1])); missed.advance(1.25, .88, rate); missed.finish();
    assert.equal(missed.finalScore, 0); assert.equal(missed.averagePrecision, null);
    assert.equal(missed.averageApproachSpeed, rate);
  }
  const unfinished = new GameSession(fixture([1, 2]));
  unfinished.advance(.4, target(unfinished), .8); unfinished.finish();
  assert.equal(unfinished.time, .4, 'finish adds no synthetic playback');
  assert.equal(unfinished.averageApproachSpeed, .8);
});

test('late correction and backwards recrossing retain the first target approach sample', () => {
  const game = new GameSession(fixture([1])); const y = target(game);
  game.advance(1, y + .1, .8);
  game.advance(1.1, y + .1, 2, .99);
  const hit = game.advance(1.2, y, 2, 1.1).at(-1);
  assert.equal(hit.judgment, 'good');
  assert.equal(hit.approachSpeed, .8);
  assert.equal(game.averageApproachSpeed, .8);
  game.finish(); assert.equal(game.averageApproachSpeed, .8);
});

test('results tally rises or falls to the fixed result in 1.2 seconds and respects reduced motion', () => {
  for (const finalScore of [0, 76, 100, 400]) {
    assert.equal(tallyScore(100, finalScore, -100), 100);
    assert.equal(tallyScore(100, finalScore, 0), 100);
    assert.equal(tallyScore(100, finalScore, 1200), finalScore);
    assert.equal(tallyScore(100, finalScore, 5000), finalScore);
    assert.equal(tallyScore(100, finalScore, 0, true), finalScore);
    let previous = 100;
    for (let elapsed = 100; elapsed < 1200; elapsed += 100) {
      const current = tallyScore(100, finalScore, elapsed);
      assert(current >= Math.min(100, finalScore) && current <= Math.max(100, finalScore));
      assert(finalScore >= 100 ? current >= previous : current <= previous);
      previous = current;
    }
  }
});

test('gold notes auto-collect once, never early, with double points and ordinary Spirit', () => {
  const game = new GameSession(fixture([1], 'accent')), y = target(game);
  assert.equal(game.advance(.99, y).length, 0);
  const hit = game.advance(1, y)[0];
  assert.equal(hit.judgment, 'perfect'); assert.equal(hit.points, 200);
  assert.equal(game.delivered, 1); assert.equal(game.combo, 1); assert.equal(game.hitsToNextTier, 4);
  assert.equal(game.advance(1.01, y).length, 0);
  game.advance(1.02, y, 1, .99);
  assert.equal(game.advance(1.03, y, 1, 1.01).length, 0);
  assert.equal(game.score, 200);
});

test('mixed notes crossed in one frame collect automatically in order', () => {
  const level = fixture([1, 1.02, 1.04]); level.notes[1].kind = 'accent';
  const game = new GameSession(level); game.advance(.9, target(game));
  const events = game.advance(1.1, target(game));
  assert.deepEqual(events.map(e => e.note.id), ['note-0', 'note-1', 'note-2']);
  assert(events.every(e => e.judgment === 'perfect'));
  assert.deepEqual(events.map(e => e.points), [100, 200, 100]);
  assert.equal(game.hitsToNextTier, 2); assert.equal(game.bestCombo, 3); assert.equal(game.accuracy, 1);
  assert.equal(game.averagePrecision, 1); assert.equal(game.averageApproachSpeed, 1);
});

test('gold points do not weight delivery counts, precision, or speed averages', () => {
  const level = fixture([1, 2]); level.notes[1].kind = 'accent';
  const game = new GameSession(level), y = target(game);
  const ordinary = game.advance(1, y, .8)[0];
  const gold = game.advance(2, y + .035, 2)[0];
  assert.equal(ordinary.precisionFactor, 1);
  assert(Math.abs(gold.precisionFactor - .5) < 1e-12);
  assert.equal(gold.points, 100);
  assert.equal(game.delivered, 2); assert.equal(game.combo, 2); assert.equal(game.hitsToNextTier, 3);
  assert(Math.abs(game.averagePrecision - .75) < 1e-12);
  assert.equal(game.averageApproachSpeed, (ordinary.approachSpeed + gold.approachSpeed) / 2);
});

test('missed notes expire once; finishing is idempotent', () => {
  const game = new GameSession(fixture());
  assert.equal(game.advance(2.3, .88).length, 2);
  assert.equal(game.advance(2.3, .88).length, 0);
  game.finish(); const count = game.misses; game.finish(); assert.equal(game.misses, count); assert.equal(count, 9);
});

test('missed notes collect backwards in contact order, retain late precision and first approach speed, and score once', () => {
  for (const kind of ['fly', 'accent']) {
    const game = new GameSession(fixture([1, 1.1], kind)), y = target(game);
    game.advance(1.4, y + .2, .8);
    assert.equal(game.misses, 2); assert.equal(game.combo, 0);
    game.advance(1.5, y, 2, 1.4);
    const hits = game.advance(1.6, y, 2, .9);
    assert.deepEqual(hits.map(hit => hit.note.time), [1.1, 1]);
    assert(hits[0].time < hits[1].time, 'return sounds follow contact order rather than chart order');
    assert(hits.every(hit => hit.judgment === 'good' && hit.error >= TUNING.good));
    assert(hits.every(hit => hit.precisionFactor === .5 && hit.approachSpeed === .8));
    assert(hits.every(hit => hit.points === (kind === 'accent' ? 100 : 50)));
    assert.equal(game.misses, 0); assert.equal(game.delivered, 2); assert.equal(game.good, 2);
    assert.equal(game.combo, 2); assert.equal(game.accuracy, 1);
    assert.equal(game.averageApproachSpeed, .8);
    const score = game.score;
    assert.deepEqual(game.advance(1.7, y, 2, 1.5), []);
    assert.deepEqual(game.advance(1.8, y, 2, .8), []);
    assert.equal(game.score, score); assert.equal(game.resolved.size, 2);
    assert.deepEqual(game.finish(), []); assert.deepEqual(game.advance(2, y, 2, 1.5), []);
  }
});

test('returns require altitude contact; a failed reverse pass can still collect on the next forward crossing', () => {
  const game = new GameSession(fixture([1])), y = target(game);
  game.advance(1.3, y + .2);
  assert.equal(game.advance(1.4, y + .2, 1, .9).length, 0);
  assert.equal(game.misses, 1);
  game.advance(1.5, y, 1, .9);
  const hit = game.advance(1.6, y, 1, 1.1)[0];
  assert.equal(hit.judgment, 'good'); assert.equal(game.misses, 0);
  assert.equal(game.delivered, 1);
});

test('a return crossing before expiry can collect a pending note without inventing a miss', () => {
  const game = new GameSession(fixture([1])), y = target(game);
  game.advance(1.2, y + .2);
  game.advance(1.21, y, 1, 1.2);
  const hit = game.advance(1.22, y, 1, .9)[0];
  assert.equal(hit.judgment, 'good'); assert.equal(game.delivered, 1);
  assert.equal(game.misses, 0); assert.equal(game.resolved.size, 1);
});

test('return pickups do not undo the original broken Spirit streak or replay roof contacts', () => {
  const game = new GameSession(fixture([1, 2, 3, 4, 5, 6, 7])), y = target(game);
  for (let time = 1; time <= 5; time++) collect(game, time);
  assert.equal(game.multiplier, 2);
  game.advance(6, y + .2); game.advance(6.3, y + .2);
  assert.equal(game.multiplier, 1); assert.equal(game.combo, 0);
  game.advance(6.31, y, 1, 6.3);
  game.advance(6.32, y, 1, 5.9);
  assert.equal(game.multiplier, 1); assert.equal(game.combo, 1);
  game.advance(7, y + .05, 1, 7);
  game.advance(7.3, y + .05, 1, 7.3);
  assert.equal(game.roofs, 1);
  game.advance(7.31, y, 1, 7.3);
  assert.deepEqual(game.advance(7.32, y, 1, 6.9), []);
  assert.equal(game.delivered, 6); assert.equal(game.roofs, 1);
});

test('Spirit tiers reward milestone deliveries and halve on roof hits and misses', () => {
  const level = fixture(Array.from({ length: 58 }, (_, i) => i + 1)); level.duration = 60;
  const game = new GameSession(level), y = target(game);
  for (let time = 1; time <= 30; time++) {
    const hit = collect(game, time, time % 2 ? 0 : .025);
    const tier = time < 5 ? 1 : time < 15 ? 2 : time < 30 ? 4 : 8;
    assert.equal(hit.streakMultiplier, tier, `delivery ${time}`);
    assert.equal(hit.points, Math.round(100 * hit.precisionFactor * tier));
    assert.equal(hit.multiplierChange, [5, 15, 30].includes(time) ? 'up' : null);
  }
  assert.equal(game.bestCombo, 30); assert.equal(game.highestMultiplier, 8);
  assert.equal(game.hitsToNextTier, 0); assert.equal(game.tierProgress, 1);
  const banked = game.score;
  const roof = game.advance(31.25, y + .05).at(-1);
  assert.equal(roof.judgment, 'roof'); assert.equal(roof.multiplierChange, 'down');
  assert.equal(game.multiplier, 4); assert.equal(game.hitsToNextTier, 15);
  assert.equal(game.combo, 0); assert.equal(game.tierProgress, 0); assert.equal(game.score, banked);
  for (let time = 32; time < 47; time++) collect(game, time);
  assert.equal(game.multiplier, 8, 'fifteen clean deliveries regain the lost tier');
  for (const [time, multiplier] of [[47, 4], [48, 2], [49, 1], [50, 1]]) {
    game.advance(time, y + .2);
    const miss = game.advance(time + .25, y + .2).at(-1);
    assert.equal(miss.judgment, 'miss'); assert.equal(game.multiplier, multiplier);
    assert.equal(game.tierProgress, 0); assert.equal(game.combo, 0);
  }
  assert.equal(game.bestCombo, 30); assert.equal(game.highestMultiplier, 8);
  for (let time = 51; time <= 55; time++) collect(game, time);
  assert.equal(game.multiplier, 2, 'recovery from 1× still takes five hits');
});

test('rests and stationary playheads preserve Spirit tier and progress', () => {
  for (const step of [.01, .05, .5]) {
    const game = new GameSession(fixture([1, 2, 3, 4, 5, 6, 12]));
    for (let time = 1; time <= 6; time++) collect(game, time);
    for (let time = 6 + step; time < 11; time += step) game.advance(time, target(game), 2);
    game.advance(11, target(game), 2);
    for (let i = 0; i < 10; i++) game.advance(11, target(game), .8);
    assert.equal(game.multiplier, 2); assert.equal(game.hitsToNextTier, 9);
    assert.equal(game.combo, 6); assert.equal(game.tierProgress, .1);
  }
});

test('invalid charts, note kinds and pitches fail validation', () => {
  for (const times of [[1, 1], [2, 1], [-1], [NaN], [16], []]) assert.throws(() => new GameSession(fixture(times)));
  for (const change of [{ kind: 'unknown' }, { pitch: 'H6' }, { pitch: '' }]) {
    const level = fixture(); Object.assign(level.notes[0], change); assert.throws(() => new GameSession(level));
  }
});

test('grounded -> takeoff -> airborne uses song time and ignores launch controls', () => {
  const map = new MelodyMap(fixture().notes); const flight = new FlightController(map);
  assert.equal(flight.phase, 'grounded'); assert.equal(flight.height, .88);
  flight.update(1, 2, 1, -1, true); assert.equal(flight.height, .88);
  flight.begin(); flight.update(1 / 60, .3, 1, -1, true);
  assert.equal(flight.phase, 'takeoff'); assert.equal(flight.height, .88); assert.equal(flight.horizontal, 0);
  flight.update(.02, 1.5, 1, -1, true); assert(flight.height < .88);
  const paused = JSON.stringify(flight); flight.update(1, 2.5, 0, 0, false); assert.equal(JSON.stringify(flight), paused);
  flight.update(.02, 3, 1, -1, true); assert.equal(flight.phase, 'airborne');
  assert.equal(flight.height, map.height(map.notes[0])); assert.equal(flight.groundBlend, 0);
  flight.reset(); assert.equal(flight.phase, 'grounded'); assert.equal(flight.height, .88);
});

test('takeoff lifts each pair before the sleigh, freezes mid-pull, and joins cruise smoothly at every viewport', () => {
  for (const [w, h] of [[390, 844], [568, 320], [1280, 720], [1920, 1080]]) {
    const outcomes = [];
    for (const fps of [30, 60, 120]) {
      const level = fixture([4]), flight = new FlightController(new MelodyMap(level.notes));
      const scene = new GameScene(level, {}, flight); scene.resize(w, h); flight.begin();
      const ground = h * .88, scale = scene.santaScale;
      for (let frame = 1; frame <= fps * 4; frame++) {
        const time = frame / fps;
        flight.update(1 / fps, time, 0, 0, true); scene.update(1 / fps, time, 1, true);
        const chain = scene.santa.chain;
        if (time === .7) {
          assert(chain[0].y + 17 * scale < ground - 1, 'front pair flies first');
          assert(Math.abs(chain[2].y + 17 * scale - ground) < 1e-8, 'middle pair is still running');
        }
        if (time === 1) {
          assert(chain[0].y < chain[2].y && chain[2].y < chain[4].y, 'the lift progresses back through the pairs');
          assert(Math.abs(scene.santa.pose.y + (20 / 3) * scale - ground) < 1e-8, 'runners stay on snow while reindeer climb');
          assert.equal(scene.santa.pose.angle, 0, 'grounded sleigh does not tip into the runway');
          const frozen = JSON.stringify([scene.santa.chain, scene.santa.pose, scene.santa.getPlayerSnowBodies()]);
          scene.update(1, time, 1, false);
          assert.equal(JSON.stringify([scene.santa.chain, scene.santa.pose, scene.santa.getPlayerSnowBodies()]), frozen);
          outcomes.push(chain.map(point => point.y));
        }
        if (time === 1.5) {
          assert(scene.santa.pose.y + (20 / 3) * scale < ground - 1, 'the harness finally lifts the sleigh');
          assert(scene.santa.pose.y > chain[4].y, 'the sleigh follows below the flying rear pair');
          assert(scene.santa.pose.angle < 0, 'the sleigh pitches toward the pulling reindeer');
        }
        if (time === 3) {
          const pose = { ...scene.santa.pose };
          scene.update(0, time, 1, false);
          assert.deepEqual(scene.santa.pose, pose, 'the transition to cruise does not move a paused sleigh');
        }
      }
      scene.resize(w === 390 ? 1280 : 390, 844);
      flight.reset(); scene.reset();
      assert.equal(scene.santa.pose.angle, 0);
      assert(Math.abs(scene.santa.pose.y + (20 / 3) * scene.santaScale - 844 * .88) < 1e-8);
    }
    for (const outcome of outcomes) outcome.forEach((y, i) => assert(Math.abs(y - outcomes[0][i]) < 1e-8));
  }
});

test('North Pole departure covers every destination until liftoff and fades before the first delivery', () => {
  assert.equal(departureOpacity(0), 1); assert.equal(departureOpacity(3), 1);
  assert(Math.abs(departureOpacity(3.4) - .5) < 1e-8); assert.equal(departureOpacity(3.8), 0);
  const text = [], gradient = { addColorStop() {} };
  const ctx = new Proxy({}, { get(target, key) {
    if (key in target) return target[key];
    if (key === 'fillText') return value => text.push(value);
    if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => gradient;
    return () => {};
  }});
  for (const [w, h] of [[390, 844], [1280, 720]]) {
    drawNorthPole(ctx, w, h, 0, 1);
    assert(text.includes('NORTH POLE')); assert(text.includes('SANTA’S WORKSHOP'));
  }
  text.length = 0; drawNorthPole(ctx, 1280, 720, 0, 0); assert.equal(text.length, 0);
});

test('steering integration is frame-rate independent in free flight', () => {
  const outcomes = [];
  for (const fps of [30, 60, 120]) {
    const flight = new FlightController(new MelodyMap(fixture().notes));
    flight.phase = 'airborne'; flight.height = .6;
    for (let i = 0; i < fps / 10; i++) flight.update(1 / fps, 5, 0, -1, true);
    outcomes.push([flight.height, flight.velocity]);
  }
  for (const result of outcomes) for (let i = 0; i < 2; i++) assert(Math.abs(result[i] - outcomes[0][i]) < 1e-9);
});

test('releasing the keyboard brakes onto the nearest lane and holds through future notes', () => {
  const level = fixture([1, 2, 3]);
  level.notes[0].pitch = 'C6'; level.notes[1].pitch = 'E6'; level.notes[2].pitch = 'G6';
  const map = new MelodyMap(level.notes);
  for (const fps of [30, 60, 120]) {
    const flight = new FlightController(map); flight.phase = 'airborne'; flight.height = map.height(level.notes[0]);
    flight.update(.1, 3, 0, -1, true);
    const lane = map.nearestLane(flight.height);
    for (let i = 0; i < fps; i++) flight.update(1 / fps, 4 + i / fps, 0, 0, true);
    assert.equal(flight.height, lane); assert.equal(flight.velocity, 0);
    flight.update(1, 10, 0, 0, true); assert.equal(flight.height, lane);
  }
});

test('pointer altitude is bounded, cannot overshoot, and stays exact between lanes', () => {
  const map = new MelodyMap([{ pitch: 'C6' }, { pitch: 'G6' }]);
  for (const fps of [30, 60, 120]) {
    const flight = new FlightController(map); flight.phase = 'airborne'; flight.height = .6;
    const target = .4123;
    flight.update(1 / fps, 4, 0, 0, true, target);
    assert(flight.height >= target); assert(flight.height >= .6 - TUNING.verticalSpeed / fps - 1e-9);
    for (let i = 0; i < fps; i++) flight.update(1 / fps, 4, 0, 0, true, target);
    assert.equal(flight.height, target);
    flight.update(1, 5, 0, 0, true); assert.equal(flight.height, target, 'lifting a finger holds precise altitude');
    const paused = JSON.stringify(flight); flight.update(1, 5, 0, 0, false, .6); assert.equal(JSON.stringify(flight), paused);
    flight.update(1, 5, 0, 0, true, -2); assert.equal(flight.height, TUNING.flightTop);
    flight.update(1, 5, 0, 0, true, 2); assert.equal(flight.height, TUNING.flightBottom);
    flight.update(.02, 5, 0, -1, true); flight.update(1, 5, 0, 0, true);
    assert.equal(flight.height, map.nearestLane(flight.height), 'keyboard takes over and restores lane assistance');
    flight.reset(); flight.begin(); flight.update(1, 3, 0, 0, true, target);
    assert.equal(flight.height, map.height(map.notes[0]), 'takeoff ignores pointer input');
  }
});

test('chart transitions remain reachable at cruise and within the Good window at 2x', async () => {
  const level = await chart(); const map = new MelodyMap(level.notes);
  for (const rate of [1.2, TUNING.maxRate]) for (let i = 1; i < level.notes.length; i++) {
    const a = level.notes[i - 1], b = level.notes[i];
    const from = map.height(a), to = map.height(b);
    const flight = new FlightController(map); flight.phase = 'airborne'; flight.height = from;
    // At 2x, the largest jumps need the existing late-Good correction window.
    // Keep the stricter beat-to-beat reachability check at the previous 1.2x cap.
    const correction = rate > 1.2 ? TUNING.good : 0;
    flight.update((b.time - a.time + correction) / rate, b.time, 0, Math.sign(to - from), true);
    const reachable = Math.abs(flight.height - from) + TUNING.goodHeight;
    assert(Math.abs(to - from) <= reachable + 1e-9, `${a.id} -> ${b.id} cannot be reached at ${rate}x`);
  }
});

function idealHeight(level, map, time) {
  const next = level.notes.findIndex(n => n.time >= time);
  if (next <= 0) return map.height(next === 0 ? level.notes[0] : level.notes.at(-1));
  const a = level.notes[next - 1], b = level.notes[next];
  return map.height(a) + (map.height(b) - map.height(a)) * (time - a.time) / (b.time - a.time);
}

test('complete chart scores match at 30/60/120 FPS for identical playback trajectories', async () => {
  const level = await chart(); const outcomes = new Map();
  const schedules = [[{ time: 0, rate: .8 }], [{ time: 0, rate: 1 }], [{ time: 0, rate: 1.2 }], [{ time: 0, rate: 2 }],
    [{ time: 0, rate: .8 }, { time: 20, rate: 2 }, { time: 45, rate: 1.2 }, { time: 70, rate: 1 }, { time: 90, rate: 2 }]];
  for (const fps of [30, 60, 120]) for (const [index, schedule] of schedules.entries()) {
    const game = new GameSession(level); let time = 0, segment = 0, nextNote = 0;
    while (time < level.duration) {
      const rate = schedule[segment].rate;
      const boundary = schedule[segment + 1]?.time ?? level.duration;
      const end = Math.min(level.duration, boundary, time + rate / fps);
      // Split the same ideal piecewise-linear height path at its turning points.
      while (nextNote < level.notes.length && level.notes[nextNote].time <= end) {
        const note = level.notes[nextNote++], height = game.melody.height(note);
        game.advance(note.time, height, rate);
      }
      game.advance(end, idealHeight(level, game.melody, end), rate); time = end;
      if (end === boundary && segment + 1 < schedule.length) segment++;
    }
    game.finish(); assert.equal(game.delivered, level.notes.length); assert.equal(game.perfect, level.notes.length);
    assert(Math.abs(game.averagePrecision - 1) < 1e-12);
    const points = [...game.resolved.values()].map(r => r.points);
    if (outcomes.has(index)) {
      assert.deepEqual(points, outcomes.get(index).points);
      assert.equal(game.finalScore, outcomes.get(index).finalScore);
      assert(Math.abs(game.averageApproachSpeed - outcomes.get(index).speed) < 1e-10);
    } else outcomes.set(index, { score: game.score, finalScore: game.finalScore, speed: game.averageApproachSpeed, points });
  }
  for (const [index, rate] of [[0, .8], [1, 1], [2, 1.2], [3, 2]]) {
    assert.equal(outcomes.get(index).score, outcomes.get(1).score);
    assert.equal(outcomes.get(index).finalScore, Math.round(outcomes.get(1).score * 4 ** (rate - 1)));
  }
});

test('route acceleration is continuous at liftoff and stays tied to song time', () => {
  assert.equal(routePosition(0), 0); assert.equal(routePosition(3), 1.5);
  assert(Math.abs(routePosition(3 - 1e-5) - (1.5 - 1e-5)) < 1e-9);
  assert.equal(routePosition(4) - routePosition(3), 1);
});

test('pointer X follows the lead halo and spans slower, cruise, and faster on desktop and phones', () => {
  for (const width of [320, 390, 1280, 1920]) {
    const layout = flightLayout(width);
    for (const axis of [-1, -.4, 0, .4, 1]) {
      const x = leadPosition(axis, width);
      assert(Math.abs(pointerTempo(x, width) - axis) < 1e-9);
      assert(x >= 24, 'the lead halo remains visible at the left edge');
      assert(x < width);
      const level = fixture(); const flight = new FlightController(new MelodyMap(level.notes));
      flight.phase = 'airborne'; flight.groundBlend = 0; flight.height = .4;
      for (let i = 0; i < 120; i++) flight.update(1 / 60, 5, axis, 0, true, .4);
      const scene = new GameScene(level, {}, flight); scene.resize(width, 720); scene.update(0, 5, 1, false);
      assert(Math.abs(scene.receiverX - x) < .06, 'rendered halo follows the same horizontal mapping as input');
      const lead = scene.santa.chain[0];
      assert(Math.abs(lead.x + 14 * layout.scale - scene.receiverX) < 1e-9);
      assert.equal(lead.y, flight.height * 720, 'lag never shifts the lead away from judged altitude');
      const sleigh = scene.santa.chain.at(-1);
      if (axis === -1) assert(sleigh.x + 50 * layout.scale < 0, 'Santa and the sleigh are fully off-screen at far left');
      if (axis === 0) assert(sleigh.x - 24 * layout.scale > 0, 'the sleigh returns into view at cruise');
    }
    assert.equal(pointerTempo(-100, width), -1); assert.equal(pointerTempo(width + 100, width), 1);
  }
});

test('offscreen hints use shorter, dimmer warnings at higher difficulties across tempos and viewports', () => {
  const profiles = Object.values(DIFFICULTIES);
  assert.deepEqual(profiles.map(p => p.notePreviewSeconds), [.95, .75, .5, .35]);
  assert.deepEqual(profiles.map(p => p.notePreviewOpacity), [.56, .44, .32, .24]);
  for (const [width, height] of [[320, 720], [390, 844], [844, 390], [1280, 720], [1920, 1080]]) {
    for (const profile of profiles) for (const rate of [profile.minRate, profile.cruiseRate, profile.maxRate]) {
      const level = fixture([10]), game = new GameSession(level, undefined, profile), scene = new GameScene(level, {});
      scene.resize(width, height);
      scene.flight.phase = 'airborne'; scene.flight.horizontal = 1;
      const entry = routeTime(routePosition(10) - (width + 14 - flightLayout(width).cruise) / scene.units);
      assert(Math.abs(scene.noteX(level.notes[0], entry) - width - 14) < 1e-8);
      const hint = seconds => {
        const time = entry - seconds * rate;
        scene.update(0, time, rate, false);
        return scene.upcomingNote(game, time);
      };
      const window = profile.notePreviewSeconds;
      assert.equal(hint(window + .01), null, 'no cue before the difficulty-specific warning window');
      const early = hint(window * .8), middle = hint(window * .5), imminent = hint(.001);
      assert(early && middle && imminent);
      assert(early.brightness > 0 && early.brightness < middle.brightness);
      assert(middle.brightness < imminent.brightness && imminent.brightness <= profile.notePreviewOpacity);
      assert(imminent.brightness > profile.notePreviewOpacity * .98);
      assert(middle.brightness < profile.notePreviewOpacity * .13, 'the cue stays faint until just before entry');
      assert(Math.abs(middle.seconds - window * .5) < 1e-8, 'tempo converts song time to real reaction time');
      assert(Math.abs(imminent.height - scene.flight.melody.height(level.notes[0])) <= .04);
      assert.notEqual(imminent.height, scene.flight.melody.height(level.notes[0]), 'the hint does not give an exact aiming height');
      assert.equal(hint(-.01), null, 'the actual note takes over when it enters');
      assert.equal(game.resolved.size, 0, 'hints never collect or judge a note');
      assert.equal(game.score, 0);
    }
  }
});

test('offscreen hints select the nearest unseen group and exclude resolved notes', () => {
  const level = fixture([10, 10.4, 10.8]), game = new GameSession(level), scene = new GameScene(level, {});
  scene.resize(390, 844); scene.flight.phase = 'airborne';
  const entry = routeTime(routePosition(10) - (390 + 14 - flightLayout(390).cruise) / scene.units);
  scene.update(0, entry - .2, 3, false);
  assert.equal(scene.upcomingNote(game, entry - .2).note.id, 'note-0');
  for (const judgment of ['perfect', 'good', 'roof', 'miss']) {
    game.resolved.set('note-0', { judgment });
    assert.equal(scene.upcomingNote(game, entry - .2).note.id, 'note-1');
  }
  game.resolved.set('note-1', { judgment: 'perfect' });
  game.resolved.set('note-2', { judgment: 'perfect' });
  assert.equal(scene.upcomingNote(game, entry - .2), null);
});

test('edge hints render one approximate glow without revealing chord targets or gold notes', () => {
  for (const kind of ['fly', 'accent']) for (const [width, height] of [[390, 844], [1280, 720]]) {
    const level = fixture([10], kind);
    level.notes[0].voices = ['C6', 'E6', 'G6'].map(pitch => ({ pitch, duration: .5 }));
    const game = new GameSession(level), scene = new GameScene(level, {});
    scene.resize(width, height);
    const entry = routeTime(routePosition(10) - (width + 14 - flightLayout(width).cruise) / scene.units);
    const time = entry - .05;
    scene.update(0, time, 1, false);
    const rings = [], labels = [], fills = [], positions = [], colors = [], state = {};
    const ctx = new Proxy(state, { get: (target, key) => target[key] ??
      ((key === 'createLinearGradient' || key === 'createRadialGradient') ? () => ({ addColorStop: (_at, color) => colors.push(color) })
      : key === 'arc' ? (x, y, radius) => rings.push({ x, y, radius, color: target.strokeStyle, alpha: target.globalAlpha })
      : key === 'fillRect' ? () => fills.push({ alpha: target.globalAlpha })
      : key === 'translate' ? (x, y) => positions.push({ x, y })
      : key === 'fillText' ? text => labels.push(text) : () => {}) });
    scene.drawTiming(ctx, game, time, false);
    assert.equal(fills.length, 0);
    scene.drawUpcomingNote(ctx, game, time);
    assert.equal(fills.length, 1, 'one broad glow even for a chord');
    assert.equal(rings.length, 0); assert.equal(labels.length, 0, 'no target rings, arrows or labels');
    assert.deepEqual(colors, ['#b6c8c2', '#b6c8c200'], 'ordinary and gold notes use the same muted glow');
    assert.deepEqual(positions, [{ x: width, y: scene.upcomingNote(game, time).height * height }]);
    assert(fills[0].alpha > .15 && fills[0].alpha <= DIFFICULTIES.normal.notePreviewOpacity);
    const frozen = scene.upcomingNote(game, time);
    scene.update(2, time, 1, false);
    assert.deepEqual(scene.upcomingNote(game, time), frozen, 'paused hints freeze with the notes');
  }
});

test('rendered notes stay fixed during steering and match foreground house travel at every tempo', () => {
  const level = fixture([5, 5.04, 5.08], 'fly');
  const game = new GameSession(level);
  const flight = new FlightController(game.melody);
  flight.phase = 'airborne'; flight.groundBlend = 0; flight.height = .4;
  const scene = new GameScene(level, {}, flight);
  let heads = [];
  const gradient = { addColorStop() {} };
  const ctx = new Proxy({}, { get(target, key) {
    if (key in target) return target[key];
    if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => gradient;
    if (key === 'ellipse') return (x, _y, radius) => { if (radius === 7) heads.push(x); };
    return () => {};
  }});
  const positions = time => {
    heads = []; scene.drawTiming(ctx, game, time, true);
    assert.equal(heads.length, 3); return [...heads];
  };
  for (const width of [320, 390, 1280, 1920]) {
    scene.resize(width, 720);
    let spacing, fixedPositions;
    for (const axis of [-1, 0, 1]) {
      flight.horizontal = axis; scene.update(0, 4.9, 1, false);
      const start = positions(4.9);
      fixedPositions ??= start;
      assert.deepEqual(start, fixedPositions, 'steering the lead never pushes notes away');
      const gap = start[1] - start[0];
      assert(gap > 0);
      spacing ??= gap;
      assert(Math.abs(gap - spacing) < 1e-9, 'moving right never compresses the sheet music');
      const normal = positions(4.91), fast = positions(4.92);
      const normalTravel = start[0] - normal[0], fastTravel = start[0] - fast[0];
      assert(normalTravel > 0);
      assert(Math.abs(normalTravel - (scene.house(level.notes[0], 4.9).x - scene.house(level.notes[0], 4.91).x)) < 1e-9);
      assert(Math.abs(fastTravel - (scene.house(level.notes[0], 4.9).x - scene.house(level.notes[0], 4.92).x)) < 1e-9);
      assert(Math.abs(fastTravel - 2 * normalTravel) < 1e-9, '2x playhead advance gives 2x pixel travel');
      assert(Math.abs(fast[1] - fast[0] - spacing) < 1e-9, 'tempo does not squeeze note gaps either');
      const onBeat = positions(5);
      assert(Math.abs(onBeat[0] - flightLayout(width).cruise) < 1e-9, 'the chart has a fixed world origin');
      const atCrossing = routeTime(routePosition(5) - (scene.receiverX - flightLayout(width).cruise) / scene.units);
      assert(Math.abs(scene.noteX(level.notes[0], atCrossing) - scene.receiverX) < 1e-9);
      assert(Math.abs(scene.encounterTime(atCrossing) - 5) < 1e-9, 'judgment follows the actual visible crossing');
    }
    for (const time of [0, 1, 2.9, 3, 5]) {
      const noteTravel = scene.noteX(level.notes[0], time) - scene.noteX(level.notes[0], time + .05);
      const houseTravel = scene.house(level.notes[0], time).x - scene.house(level.notes[0], time + .05).x;
      assert(Math.abs(noteTravel - houseTravel) < 1e-9, 'notes share takeoff acceleration with the houses');
    }
  }
});

test('misses and roof hits remain rendered behind the lead until they leave the viewport', () => {
  for (const judgment of ['miss', 'roof']) {
    const level = fixture([5], 'fly');
    const game = new GameSession(level), scene = new GameScene(level, {});
    scene.resize(1280, 720);
    const y = target(game) + (judgment === 'roof' ? .05 : .2);
    game.advance(4.9, y); game.advance(5.3, y);
    assert.equal(game.resolved.get(level.notes[0].id).judgment, judgment);
    let heads = [];
    const ctx = new Proxy({}, { get: (_target, key) => (key === 'createLinearGradient' || key === 'createRadialGradient') ? () => ({ addColorStop() {} })
      : key === 'ellipse' ? (x, _y, radius) => { if (radius === 7) heads.push(x); } : () => {} });
    for (const time of [5.3, 5.6, 5.9]) {
      heads = []; scene.drawTiming(ctx, game, time, true);
      assert.equal(heads.length, 1, 'expired judgment must not hide a visible note');
      assert(heads[0] < scene.receiverX);
    }
    heads = []; scene.drawTiming(ctx, game, 8, true); assert.equal(heads.length, 0);
    assert.equal(game.advance(8, target(game)).length, 0, 'sharing altitude without crossing cannot collect a passed note');
  }
});

test('forward and backward lead positions score at visible crossings using source-time speed history', () => {
  for (const kind of ['fly', 'accent']) for (const width of [390, 1280, 1920]) for (const axis of [-1, 0, 1]) for (const rate of [.8, 2]) {
    const level = fixture([8, 10], kind);
    const game = new GameSession(level), flight = new FlightController(game.melody);
    flight.phase = 'airborne'; flight.groundBlend = 0; flight.horizontal = axis;
    const scene = new GameScene(level, {}, flight); scene.resize(width, 720);
    const crossing = routeTime(routePosition(8) - (scene.receiverX - flightLayout(width).cruise) / scene.units);
    const y = target(game);
    game.advance(crossing - .2, y, rate, scene.encounterTime(crossing - .2));
    assert.equal(game.advance(crossing - .001, y, rate, scene.encounterTime(crossing - .001)).length, 0);
    const hit = game.advance(crossing + .001, y, rate, scene.encounterTime(crossing + .001))[0];
    assert.equal(hit.judgment, 'perfect'); assert.equal(hit.points, 100 * (kind === 'accent' ? 2 : 1));
    assert.equal(hit.approachSpeed, rate);
    assert(Math.abs(hit.time - crossing) < 1e-9, 'delivery timestamps remain on the audio clock');
    assert.equal(game.time, crossing + .001);
    // Moving back through the collected note never awards it a second time.
    game.advance(crossing + .01, y, rate, 7.5);
    assert.equal(game.advance(crossing + .02, y, rate, 8.2).length, 0);
    assert.equal(game.delivered, 1);
  }
});

test('moving the rendered lead back through a visible miss collects it and clears its note head', () => {
  for (const width of [390, 1280, 1920]) {
    const level = fixture([5]), game = new GameSession(level);
    const flight = new FlightController(game.melody);
    flight.phase = 'airborne'; flight.groundBlend = 0;
    const scene = new GameScene(level, {}, flight); scene.resize(width, 720);
    const y = target(game);
    game.advance(5.3, y + .2, 1, scene.encounterTime(5.3));
    assert.equal(game.misses, 1);
    game.advance(5.31, y, 1, scene.encounterTime(5.31));
    flight.horizontal = -1;
    const hits = game.advance(5.33, y, 1, scene.encounterTime(5.33));
    assert.equal(hits.length, 1); assert.equal(hits[0].judgment, 'good');
    let heads = 0;
    const ctx = new Proxy({}, { get: (_target, key) => (key === 'createLinearGradient' || key === 'createRadialGradient') ? () => ({ addColorStop() {} })
      : key === 'ellipse' ? (_x, _y, radius) => { if (radius === 7) heads++; } : () => {} });
    scene.drawTiming(ctx, game, 5.33, true);
    assert.equal(heads, 0, 'a collected return must disappear like any successful note');
  }
});

test('moving forward through several notes interpolates height and source-time speed at each hit', () => {
  const game = new GameSession(fixture([5, 5.1], 'fly')), y = target(game);
  game.advance(4, y + .02, .8, 4.9);
  const hits = game.advance(4.2, y - .02, 2, 5.2);
  assert.equal(hits.length, 2);
  assert(Math.abs(hits[0].time - (4 + .2 / 3)) < 1e-9);
  assert(Math.abs(hits[1].time - (4 + .4 / 3)) < 1e-9);
  assert(hits[1].approachSpeed > hits[0].approachSpeed);
  assert(hits.every(h => h.judgment === 'perfect'));
  const accentGame = new GameSession(fixture([5], 'accent'));
  const hit = accentGame.advance(4, target(accentGame), 2, 5).at(-1);
  assert.equal(hit.judgment, 'perfect'); assert.equal(hit.time, 4); assert.equal(hit.error, 0);
});

test('collected notes burst into falling snowflakes, freeze on pause and clear on restart', () => {
  for (const kind of ['fly', 'accent']) {
    const level = fixture([5], kind), game = new GameSession(level), scene = new GameScene(level, {});
    scene.resize(1280, 720); scene.update(0, 5, 1, false);
    game.advance(4.9, target(game));
    const hit = game.advance(5, target(game))[0];
    scene.addDrop(hit);
    assert.equal(scene.noteFlakes.length, kind === 'accent' ? 56 : 22);
    let heads = 0, flakes = 0;
    const ctx = new Proxy({}, { get: (_target, key) => (key === 'createLinearGradient' || key === 'createRadialGradient') ? () => ({ addColorStop() {} })
      : key === 'ellipse' ? (_x, _y, radius) => { if (radius === 7 || radius === 9) heads++; }
      : key === 'translate' ? () => { flakes++; } : () => {} });
    scene.drawTiming(ctx, game, 5, true); assert.equal(heads, 0, 'collected note is replaced by its flakes');
    scene.drawNoteFlakes(ctx); assert.equal(flakes, scene.noteFlakes.length);
    const origins = scene.noteFlakes.map(f => scene.noteFlakePosition(f));
    assert(origins.every(p => Math.abs(p.x - flightLayout(1280).cruise) < 1e-9));
    scene.update(.15, 5.15, 1, true);
    const spread = scene.noteFlakes.map(f => scene.noteFlakePosition(f));
    assert(Math.max(...spread.map(p => p.x)) - Math.min(...spread.map(p => p.x)) > 10);
    const frozen = JSON.stringify(scene.noteFlakes);
    scene.update(1, 5.15, 1, false); assert.equal(JSON.stringify(scene.noteFlakes), frozen);
    scene.update(1.05, 6.2, 1, true);
    scene.noteFlakes.forEach((f, i) => assert(scene.noteFlakePosition(f).y > origins[i].y + 40, 'gravity pulls even upward fragments down'));
    scene.resize(390, 844);
    assert(scene.noteFlakes.every(f => Number.isFinite(scene.noteFlakePosition(f).x)));
    scene.update(2, 8.2, 1, true); assert.equal(scene.noteFlakes.length, 0);
    scene.addDrop(hit); scene.reset(); assert.equal(scene.noteFlakes.length, 0);
  }
});

test('hitting any chord member bursts snow from every rendered head on phones and desktop', () => {
  for (const kind of ['fly', 'accent']) for (const [width, height] of [[390, 844], [1280, 720]]) {
    for (const hitPitch of ['C6', 'E6', 'G6']) {
      const level = fixture([5], kind);
      level.notes[0].voices = ['C6', 'E6', 'G6'].map(pitch => ({ pitch, duration: .5 }));
      const game = new GameSession(level), scene = new GameScene(level, {});
      scene.resize(width, height); scene.update(0, 5, 1, false);
      let heads = [];
      const ctx = new Proxy({}, { get: (_target, key) => (key === 'createLinearGradient' || key === 'createRadialGradient') ? () => ({ addColorStop() {} })
        : key === 'ellipse' ? (x, y, radius) => { if (radius === 7 || radius === 9) heads.push({ x, y }); } : () => {} });
      scene.drawTiming(ctx, game, 5, true);
      assert.equal(heads.length, 3);
      const hitHeight = game.melody.heightForStep(pitchStep(hitPitch));
      game.advance(4.9, hitHeight);
      const events = game.advance(5, hitHeight);
      assert.equal(events.length, 1);
      scene.addDrop(events[0]);
      const perHead = kind === 'accent' ? 56 : 22;
      for (const head of heads) {
        const origins = scene.noteFlakes.map(f => scene.noteFlakePosition(f));
        assert.equal(origins.filter(p => Math.abs(p.x - head.x) < 1e-9 && Math.abs(p.y - head.y) < 1e-9).length, perHead,
          'every chord head becomes snow, including voices the lead did not touch');
      }
      assert.equal(scene.noteFlakes.length, heads.length * perHead);
      heads = []; scene.drawTiming(ctx, game, 5, true); assert.equal(heads.length, 0);
      assert.equal(game.delivered, 1, 'one chord still counts as one delivery');
      assert.equal(game.advance(5.01, hitHeight).length, 0);
    }
  }
});

test('gold snow explosions have more flakes, larger flakes and a wider spread', () => {
  const bursts = ['fly', 'accent'].map(kind => {
    const level = fixture([5], kind), game = new GameSession(level), scene = new GameScene(level, {});
    scene.resize(1280, 720); scene.update(0, 5, 1, false);
    game.advance(4.9, target(game)); scene.addDrop(game.advance(5, target(game))[0]);
    scene.update(.15, 5.15, 1, true);
    const xs = scene.noteFlakes.map(f => scene.noteFlakePosition(f).x);
    return { count: scene.noteFlakes.length, size: scene.noteFlakes.reduce((sum, f) => sum + f.size, 0) / scene.noteFlakes.length,
      spread: Math.max(...xs) - Math.min(...xs) };
  });
  assert(bursts[1].count > bursts[0].count * 2, 'gold bursts have more than twice the snow');
  assert(bursts[1].size > bursts[0].size * 1.25, 'gold flakes are visibly larger');
  assert(bursts[1].spread > bursts[0].spread * 1.3, 'gold bursts scatter farther');
});

test('snow is pushed around either side, curls behind, scales with speed and coasts away locally', () => {
  const body = { x: 400, y: 300, previousX: 400, previousY: 300, radius: 25, vx: 400, vy: 0 };
  const above = snowWakeVelocity([body], 415, 290, 0, 1);
  const below = snowWakeVelocity([body], 415, 310, 0, 1);
  assert(above.y < 0 && below.y > 0, 'the nose parts snow instead of pulling it through the body');
  assert(above.x > 0, 'displaced snow inherits some forward motion');
  assert(snowWakeVelocity([{ ...body, vx: 800 }], 415, 310, 0, 1).y > below.y);
  assert.notEqual(snowWakeVelocity([body], 330, 315, .1, 1).y, snowWakeVelocity([body], 330, 315, .3, 1).y);
  assert.deepEqual(snowWakeVelocity([body], 900, 300, 0, 1), { x: 0, y: 0 });
  assert.deepEqual(snowWakeVelocity([body], 400, 600, 0, 1), { x: 0, y: 0 });
  assert.deepEqual(snowWakeVelocity([{ ...body, vx: 0 }], 415, 310, 0, 1), { x: 0, y: 0 });
  const velocity = { vx: 100, vy: -80 };
  const coast = driftSnow(velocity, { x: 0, y: 0 }, .2);
  assert(coast.x > 0 && coast.y < 0 && velocity.vx > 0 && velocity.vx < 100);
  driftSnow(velocity, { x: 0, y: 0 }, 2);
  assert(Math.hypot(velocity.vx, velocity.vy) < .1, 'snow returns smoothly to ordinary falling motion');
});

test('the actual trailing team disturbs both ambient and collected-note snow on desktop and phone', () => {
  for (const [width, height] of [[390, 844], [1280, 720]]) for (const kind of ['fly', 'accent']) {
    const level = fixture([5], kind), game = new GameSession(level);
    game.advance(4.9, target(game)); const hit = game.advance(5, target(game))[0];
    const scenes = [true, false].map(wake => {
      const flight = new FlightController(game.melody);
      Object.assign(flight, { phase: 'airborne', groundBlend: 0, height: target(game) });
      const scene = new GameScene(level, {}, flight); scene.resize(width, height); scene.update(0, 5, 1, false);
      const bodies = scene.santa.getPlayerSnowBodies();
      assert.equal(bodies.length, 7, 'each animal and Santa/sleigh has a wake');
      scene.flakes = bodies.map(b => ({ x: b.x + b.radius * .5, y: b.y + b.radius * .5,
        size: 2, phase: 0, depth: 1, vx: 0, vy: 0 }));
      if (!wake) scene.santa.getPlayerSnowBodies = () => [];
      scene.addDrop(hit); return scene;
    });
    for (let i = 1; i <= 18; i++) for (const scene of scenes) {
      // The sleigh trails the climb; its snow must follow its own pose.
      scene.flight.height = target(game) - i / 18 * .035;
      scene.update(1 / 60, 5 + i / 60, 1, true);
    }
    const [wake, still] = scenes;
    wake.flakes.forEach((f, i) => assert(Math.hypot(f.vx, f.vy) > 1, `body ${i} disturbs ambient snow`));
    assert(wake.noteFlakes.some((f, i) => {
      const a = wake.noteFlakePosition(f), b = still.noteFlakePosition(still.noteFlakes[i]);
      return Math.hypot(a.x - b.x, a.y - b.y) > 3;
    }), 'note fragments acquire the same visible wake drift');
    const frozen = JSON.stringify([wake.flakes, wake.noteFlakes]);
    wake.update(1, 5.3, 1, false);
    assert.equal(JSON.stringify([wake.flakes, wake.noteFlakes]), frozen);
    const f = wake.noteFlakes[0], offset = f.offsetY, velocity = f.drift.vy;
    wake.resize(width / 2, height / 2);
    assert.equal(f.offsetY, offset, 'wake displacement keeps its normalized projection after resize');
    assert.equal(f.drift.vy, velocity / 2, 'wake momentum scales with the resized projection');
    assert.equal(wake.flakes.length > 0, true);
    wake.reset(); assert.equal(wake.noteFlakes.length, 0);
    assert(wake.flakes.every(f => f.vx === 0 && f.vy === 0), 'restart clears residual momentum');
  }
});

test('snow wake crossings stay consistent at 30, 60 and 120 FPS during faster flight and turns', () => {
  for (const rate of [.8, 2]) for (const turn of [-1, 1]) {
    const outcomes = [30, 60, 120].map(fps => {
      const level = fixture([5]), game = new GameSession(level), flight = new FlightController(game.melody);
      Object.assign(flight, { phase: 'airborne', groundBlend: 0, height: target(game) });
      const scene = new GameScene(level, {}, flight); scene.resize(1280, 720); scene.update(0, 5, rate, false);
      game.advance(4.9, target(game)); scene.addDrop(game.advance(5, target(game))[0]);
      scene.flakes = [{ x: scene.receiverX + 15, y: target(game) * 720 + 12,
        size: 2, phase: 0, depth: 1, vx: 0, vy: 0 }];
      for (let i = 1; i <= fps / 2; i++) {
        flight.height = target(game) + turn * i / fps * .12;
        flight.horizontal = i / fps * .3;
        scene.update(1 / fps, 5 + i / fps * rate, rate, true);
      }
      return [scene.flakes[0], ...scene.noteFlakes.map(f => scene.noteFlakePosition(f))];
    });
    for (const outcome of outcomes) outcome.forEach((p, i) => {
      assert(Math.hypot(p.x - outcomes[2][i].x, p.y - outcomes[2][i].y) < 2,
        `particle ${i} at ${rate}x and turn ${turn} must follow the same path across frame rates`);
    });
  }
});

test('the team bends behind the lead, the sleigh lags, and the trail freezes and resets', () => {
  const outcomes = [];
  for (const fps of [30, 60, 120]) {
    const santa = new SantaSleighLayer(1280, 720);
    santa.setPlayerPose(300, 400, 1, { x: 400, y: 0 }, 0);
    for (let i = 1; i <= fps / 5; i++) {
      const time = i / fps;
      santa.setPlayerPose(300 + time * 120, 400 - time * 350, 1, { x: 400, y: -350 }, time);
    }
    const lead = santa.chain[0], sleigh = santa.chain.at(-1);
    assert.equal(lead.y, 330); assert.equal(lead.x, 510);
    assert(sleigh.y > lead.y + 30, 'sleigh trails the climb instead of moving as a rigid plane');
    assert(sleigh.x < 324, 'sleigh trails forward acceleration');
    assert(santa.chain[2].y > lead.y && santa.chain[2].y < sleigh.y);
    assert(santa.pose.angle < 0 && santa.pose.angle >= -.32);
    const drop = santa.getPlayerDropOrigin(); assert(Math.abs(drop.y - sleigh.y) < 50);
    const frozen = JSON.stringify(santa.chain);
    santa.setPlayerPose(324, 330, 1, { x: 400, y: 0 }, .2);
    assert.equal(JSON.stringify(santa.chain), frozen, 'a paused frame does not advance the trail');
    for (let i = 1; i <= fps; i++) santa.setPlayerPose(324, 330, 1, { x: 400, y: 0 }, .2 + i / fps);
    assert.equal(santa.chain.at(-1).y, 330); assert.equal(santa.chain.at(-1).x, 324);
    assert(santa.playerTrail.length < fps / 2 + 3, 'history stays bounded');
    outcomes.push(JSON.parse(frozen));
    santa.setPlayerPose(300, 600, 1, { x: 0, y: 0 }, 0, 1);
    assert.equal(santa.chain.at(-1).y, 600); assert.equal(santa.playerTrail.length, 0);
  }
  for (const chain of outcomes) for (let i = 0; i < chain.length; i++) {
    assert(Math.abs(chain[i].x - outcomes[0][i].x) < 1e-8);
    assert(Math.abs(chain[i].y - outcomes[0][i].y) < 1e-8);
  }
});

test('storybook pairs keep the visible lead nose on the receiver and wakes on every illustrated body', () => {
  for (const [width, height] of [[390, 844], [1280, 720], [1920, 1080]]) {
    const santa = new SantaSleighLayer(width, height), scale = flightLayout(width).scale;
    for (let frame = 0; frame <= 120; frame++) {
      const t = frame / 60, x = 100 + Math.sin(t * 2) * 50, y = height * .4 + Math.sin(t * 3) * 90;
      santa.setPlayerPose(x, y, scale, { x: 600, y: Math.cos(t * 3) * 270 }, t);
      const lead = santa.getDeerPose(0), bodies = santa.getPlayerSnowBodies();
      assert(Math.abs(lead.x + Math.cos(lead.angle) * 14 * scale - (x + 200 * scale)) < 1e-8);
      assert(Math.abs(lead.y + Math.sin(lead.angle) * 14 * scale - y) < 1e-8);
      assert.equal(bodies.length, 7);
      for (let i = 0; i < 6; i++) {
        const deer = santa.getDeerPose(i);
        assert(Math.abs(bodies[i].x - deer.x - Math.sin(deer.angle) * deer.scale * 2) < 1e-8);
        assert(Math.abs(bodies[i].y - deer.y + Math.cos(deer.angle) * deer.scale * 2) < 1e-8);
        if (i % 2) {
          const near = santa.getDeerPose(i - 1);
          assert.equal(deer.scale, near.scale * .9);
          assert(deer.x < near.x && deer.y < near.y, 'far animals read as staggered partners');
        }
      }
    }
  }
});

test('articulated gait preserves bone lengths and grounded stance follows the passing snow', () => {
  for (const blend of [0, .2, .5, .8, 1]) for (let frame = 0; frame < 120; frame++) {
    const gait = deerGait(frame / 120, .23, blend, frame / 3);
    for (const [index, foot] of gait.feet.entries()) {
      const leg = deerLeg(index % 2 ? -7 : 5, foot);
      assert(Math.abs(Math.hypot(leg.knee.x - leg.hip.x, leg.knee.y - leg.hip.y) - 8) < 1e-8);
      assert(Math.abs(Math.hypot(leg.hoof.x - leg.knee.x, leg.hoof.y - leg.knee.y) - 9) < 1e-8);
      assert(leg.hoof.y <= 16 + 1e-8, 'blended hooves cannot penetrate the ground');
      const dx = leg.hoof.x - leg.hip.x, dy = leg.hoof.y - leg.hip.y;
      assert(dx * (leg.knee.y - leg.hip.y) - dy * (leg.knee.x - leg.hip.x) > 0,
        'front wrists and hind hocks fold back, rather than inverting toward the nose');
    }
  }
  assert.equal(JSON.stringify(deerGait(0, .02, 0)), JSON.stringify(deerGait(7, .02, 0)), 'idle stance is still');
  const a = deerGait(.1, .02, 0, 7).feet[2], b = deerGait(.2, .02, 0, 7.1).feet[2];
  assert.equal(a.y, 16); assert.equal(b.y, 16);
  assert(Math.abs((b.x - a.x) + .1) < 1e-8, 'planted hoof cancels snow travel exactly');
  const scene = new GameScene(fixture(), {});
  scene.resize(1280, 720); scene.flight.begin();
  const plantedWorldX = time => {
    scene.flight.update(.0001, time, 0, 0, true); scene.update(.0001, time, 1, true);
    const deer = scene.santa.getDeerPose(0);
    const foot = deerGait(time, .02, 0, scene.santa.groundDistance).feet[2];
    assert.equal(foot.y, 16);
    return deer.x + foot.x * deer.scale + scene.scroll;
  };
  assert(Math.abs(plantedWorldX(.2) - plantedWorldX(.2001)) < 1e-8,
    'launch stance also cancels the team’s forward movement on screen');
});

test('pause freezes secondary motion and rendering; restart and resize remove stale momentum', () => {
  const santa = new SantaSleighLayer(1280, 720);
  for (let i = 0; i <= 30; i++) santa.setPlayerPose(300, 400 - i * 3, 1, { x: 400, y: -180 }, i / 60);
  const calls = [];
  const ctx = new Proxy({}, { get: (_, key) => (...args) => {
    calls.push([key, ...args]);
    if (key === 'createLinearGradient' || key === 'createRadialGradient') return { addColorStop(...stops) { calls.push(['stop', ...stops]); } };
  }});
  const snapshot = () => {
    calls.length = 0; santa.draw(ctx, { x: 0, y: 0 });
    return JSON.stringify([santa.pose, santa.pitchSpeed, santa.getPlayerSnowBodies(), calls]);
  };
  const frozen = snapshot();
  santa.setPlayerPose(300, 310, 1, { x: 400, y: 0 }, .5);
  assert.equal(snapshot(), frozen, 'cloth, limbs, spring and wake poses freeze together');
  santa.setPlayerPose(100, 600, .65, { x: 0, y: 0 }, 0, 1);
  assert.equal(santa.pitchSpeed, 0); assert.equal(santa.pose.angle, 0);
  assert.equal(santa.playerTrail.length, 0);
  santa.resize(390, 844);
  santa.setPlayerPose(50, 400, .65, { x: 400, y: 0 }, 1);
  assert.equal(santa.pitchSpeed, 0);
  assert.equal(santa.chain.at(-1).x, 50); assert.equal(santa.chain.at(-1).y, 400);
});

test('sleigh pitch settles smoothly across frame rates and gait uses source time at faster tempo', () => {
  const outcomes = [];
  for (const fps of [30, 60, 120]) {
    const santa = new SantaSleighLayer(1280, 720);
    let climbingPitch;
    for (let i = 0; i <= fps * 2; i++) {
      const time = i / fps, y = 400 - Math.min(time, .5) * 180;
      santa.setPlayerPose(300, y, 1, { x: 400, y: time < .5 ? -180 : 0 }, time);
      if (i === fps / 2) climbingPitch = santa.pose.angle;
      assert(Number.isFinite(santa.pose.angle) && Math.abs(santa.pose.angle) <= .32);
    }
    assert(climbingPitch < -.05);
    assert(Math.abs(santa.pose.angle) < .001 && Math.abs(santa.pitchSpeed) < .001);
    outcomes.push(climbingPitch);
  }
  assert(Math.max(...outcomes) - Math.min(...outcomes) < .025);
  const level = fixture(), scene = new GameScene(level, {});
  scene.resize(1280, 720); Object.assign(scene.flight, { phase: 'airborne', groundBlend: 0, height: .4 });
  scene.update(.1, .2, 2, true);
  assert.equal(scene.santa.animationTime, .2, '2x advances the gait with music rather than wall time');
  assert.equal(scene.santa.time, .1, 'path delay and load inertia retain their real-time response');
});

test('hat cloth reacts to sleigh movement, settles, freezes on pause and resets without stale inertia', () => {
  const outcomes = [];
  for (const fps of [30, 60, 120]) {
    const santa = new SantaSleighLayer(1280, 720);
    const flutter = [];
    for (let i = 0; i <= fps * 3; i++) {
      const t = i / fps;
      // A smooth climb then level flight exercises acceleration and pitch reversal.
      const y = t < 1 ? 400 - 60 * (1 - Math.cos(t * Math.PI)) : 280;
      santa.setPlayerPose(300, y, 1, { x: 400, y: t < 1 ? -60 * Math.PI * Math.sin(t * Math.PI) : 0 }, t);
      assert(Number.isFinite(santa.hatFlutter) && Math.abs(santa.hatFlutter) <= .7);
      flutter.push(santa.hatFlutter);
    }
    assert(Math.max(...flutter) - Math.min(...flutter) > .15, 'the tip visibly reacts to the climb');
    assert(Math.abs(santa.hatFlutter + .112) < .005, 'cloth settles to steady airflow after the turn');
    const frozen = [santa.hatFlutter, santa.hatSpeed, santa.hatSample];
    santa.setPlayerPose(300, 280, 1, { x: 0, y: 0 }, 3);
    assert.deepEqual([santa.hatFlutter, santa.hatSpeed, santa.hatSample], frozen);
    outcomes.push([flutter[Math.round(fps * .6)], flutter[Math.round(fps * 1.3)]]);
    santa.resetPlayerPath();
    santa.setPlayerPose(100, 600, .65, { x: 0, y: 0 }, 0, 1);
    assert.equal(santa.hatFlutter, 0); assert.equal(santa.hatSpeed, 0);
    santa.resize(390, 844);
    santa.setPlayerPose(50, 400, .65, { x: 400, y: 0 }, 1);
    assert.equal(santa.hatFlutter, 0); assert.equal(santa.hatSpeed, 0);
  }
  for (const values of outcomes) values.forEach((value, i) =>
    assert(Math.abs(value - outcomes[2][i]) < .06, 'cloth follows a similar path at 30, 60 and 120 FPS'));
});

test('Santa winds up on contact and the present leaves his throwing hand after pause and resize', () => {
  const game = new GameSession(fixture([1])), scene = new GameScene(game.level, {});
  scene.resize(1280, 720);
  Object.assign(scene.flight, { phase: 'airborne', groundBlend: 0, height: target(game) });
  scene.update(1 / 60, 1, 1, true);
  scene.addDrop(collect(game, 1));
  assert.equal(game.score, 100, 'scoring is immediate');
  assert(scene.noteFlakes.length > 0, 'note feedback is immediate');
  const gift = scene.gifts[0], release = gift.startTime;
  assert.equal(release, 1 + THROW_RELEASE_DELAY);
  assert.equal(gift.endTime, 1 + TUNING.flightTime, 'normal arrival timing stays fixed');
  assert.equal(gift.released, false);
  scene.update(.075, 1.075, 1, true);
  assert(santaThrowArm(scene.santa.animationTime - scene.santa.throwStart, scene.santa.throwFrom).holding);
  const beforePause = JSON.stringify([scene.santa.throwStart, scene.santa.animationTime, scene.gifts]);
  scene.update(1, 1.075, 1, false);
  assert.equal(JSON.stringify([scene.santa.throwStart, scene.santa.animationTime, scene.gifts]), beforePause);
  scene.resize(390, 844);
  assert.equal(scene.santa.throwStart, 1, 'resize retains the in-flight gesture');
  scene.update(release - 1.075, release, 1, true);
  assert(gift.released);
  const pose = scene.santa.pose;
  const arm = santaThrowArm(THROW_RELEASE_DELAY);
  const hand = santaHandPoint(scene.santa.getSantaMotion().lean, arm.hand);
  const x = pose.x + (Math.cos(pose.angle) * hand.x - Math.sin(pose.angle) * hand.y) * pose.scale;
  const y = pose.y + (Math.sin(pose.angle) * hand.x + Math.cos(pose.angle) * hand.y) * pose.scale;
  assert(Math.abs(gift.startX * 390 - x) < 1e-8 && Math.abs(gift.startY * 844 - y) < 1e-8);
  assert.equal(santaThrowArm(release - scene.santa.throwStart).holding, false);
  scene.update(.36, 1.5, 1, true);
  assert.deepEqual(santaThrowArm(scene.santa.animationTime - scene.santa.throwStart), santaThrowArm(Infinity));
  scene.reset(); assert.equal(scene.gifts.length, 0); assert.equal(scene.santa.throwStart, -Infinity);
});

test('rapid contacts share a release, later throws blend from the current arm, and misses never throw', () => {
  const santa = new SantaSleighLayer(1280, 720);
  santa.setPlayerPose(300, 400, 1, { x: 400, y: 0 }, 1);
  const firstRelease = santa.beginPlayerThrow();
  santa.setPlayerPose(300, 400, 1, { x: 400, y: 0 }, 1.04);
  assert.equal(santa.beginPlayerThrow(true), firstRelease);
  assert(santa.throwGold);
  santa.setPlayerPose(300, 400, 1, { x: 400, y: 0 }, 1.2);
  const current = santaThrowArm(santa.animationTime - santa.throwStart, santa.throwFrom);
  assert.equal(santa.beginPlayerThrow(), 1.2 + THROW_RELEASE_DELAY);
  const next = santaThrowArm(0, santa.throwFrom);
  assert.deepEqual(next.hand, current.hand); assert.deepEqual(next.elbow, current.elbow);
  const game = new GameSession(fixture([1])), scene = new GameScene(game.level, {});
  scene.resize(1280, 720); scene.addDrop({ judgment: 'miss', note: game.level.notes[0], time: 1 });
  assert.equal(scene.gifts.length, 0); assert.equal(scene.santa.throwStart, -Infinity);
});

test('ground contacts, staff, launches, full-song rendering and resizing stay valid', async () => {
  const level = await chart(); const game = new GameSession(level);
  const flight = new FlightController(game.melody); const scene = new GameScene(level, {}, flight);
  let draws = 0; const gradient = { addColorStop() {} };
  const ctx = new Proxy({}, { get(target, key) {
    if (key in target) return target[key];
    return (...args) => {
      for (const arg of args) if (typeof arg === 'number') assert(Number.isFinite(arg), `${key}: invalid number`);
      if (key === 'arc' || key === 'ellipse') assert(args[2] >= 0);
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return gradient;
      if (key === 'fillRect') draws++;
    };
  }});
  scene.resize(1280, 720);
  const santa = scene.santa, scale = scene.santaScale;
  assert(Math.abs(santa.chain.at(-1).y + (20 / 3) * scale - 720 * .88) < 1e-8);
  for (let i = 0; i < 6; i++) {
    const deer = santa.getDeerPose(i);
    assert(Math.abs(deer.y + 17 * deer.scale - 720 * .88) < 1e-8, 'near and smaller far hooves share the snow surface');
  }
  flight.begin();
  for (let frame = 0; frame <= Math.ceil(level.duration * 30); frame++) {
    const time = Math.min(frame / 30, level.duration);
    const events = [];
    if (time < 3) flight.update(1 / 30, time, 0, 0, true);
    else { flight.phase = 'airborne'; flight.groundBlend = 0; flight.height = idealHeight(level, game.melody, time); }
    events.push(...game.advance(time, flight.height));
    if (frame === 700) scene.resize(390, 844); if (frame === 1400) scene.resize(1920, 1080);
    scene.update(1 / 30, time, 1, true);
    for (const result of events) if (result.judgment !== 'miss') scene.addDrop(result);
    scene.draw(ctx, game, time, true);
    assert(scene.gifts.length < 15); assert(scene.bursts.length < 30); assert(scene.flakes.length <= 600);
    assert(scene.noteFlakes.length < 650, 'note debris stays bounded through a complete song');
  }
  assert.equal(game.delivered, level.notes.length); assert(draws > 10000);
  const count = game.resolved.size; scene.resize(1280, 720); assert.equal(game.resolved.size, count);
});
