import test from 'node:test';
import assert from 'node:assert/strict';
import { stageCarol, stageWorld, journeyAt, journeyFrame, DEPARTURE_DURATION, TRAVEL_DURATION, RETURN_DURATION } from '../.artifacts/unit/src/game/journey.mjs';
import { arrangeSong, DEFAULT_SELECTION } from '../.artifacts/unit/src/game/arrangement.mjs';
import { carols } from '../.artifacts/unit/src/game/levels.mjs';
import { compileWorld } from '../.artifacts/unit/src/game/campaign.mjs';
import { GameScene } from '../.artifacts/unit/src/game/scene.mjs';
import { GameSession } from '../.artifacts/unit/src/game/session.mjs';
import { OrchestraCore } from '../.artifacts/unit/src/game/orchestra-core.mjs';

test('every carol keeps all source onsets, note lengths and count-ins outside departure and return', () => {
  for (const song of carols) {
    const arranged = arrangeSong(song, DEFAULT_SELECTION), level = stageCarol(arranged);
    assert.equal(level.challenge.key, arranged.challenge.key);
    assert.equal(level.duration, arranged.duration + DEPARTURE_DURATION + RETURN_DURATION);
    for (const [i, note] of level.notes.entries()) {
      assert.equal(note.time, arranged.notes[i].time + DEPARTURE_DURATION);
      assert.deepEqual(note.voices, arranged.notes[i].voices);
    }
    const automatic = level.backing.performance.notes.filter(note => !note.id.startsWith('journey-count-in/'));
    assert.equal(automatic.length, arranged.backing.performance.notes.length);
    for (const [i, note] of automatic.entries()) {
      assert.equal(note.time, arranged.backing.performance.notes[i].time + DEPARTURE_DURATION);
      assert.equal(note.duration, arranged.backing.performance.notes[i].duration);
    }
    const countIn = level.backing.performance.notes.filter(note => note.channel === 48);
    assert.equal(countIn[0].time, DEPARTURE_DURATION);
    assert(countIn.every(note => note.time < level.notes[0].time));
    assert.equal(journeyAt(level.journey, 9), null, 'the source count-in begins after arrival');
  }
});

test('world travel has quiet gaps between complete songs and a return after the final release', () => {
  const original = compileWorld(), world = stageWorld(original);
  assert.equal(world.level.duration, original.level.duration + DEPARTURE_DURATION + 11 * TRAVEL_DURATION + RETURN_DURATION);
  assert.equal(world.level.notes.length, original.level.notes.length);
  assert.equal(world.level.backing.performance.notes.length, original.level.backing.performance.notes.length);
  for (const leg of world.level.journey.legs) {
    assert(!world.level.notes.some(note => note.time >= leg.start && note.time < leg.end));
    assert(!world.level.backing.performance.notes.some(note => note.time >= leg.start && note.time < leg.end));
    assert(!world.level.backing.performance.notes.some(note => note.time < leg.start && note.time + note.duration > leg.start + 1e-8), 'the previous song releases fully before travel');
  }
  for (const chapter of world.chapters) {
    const shift = DEPARTURE_DURATION + chapter.index * TRAVEL_DURATION;
    for (const [i, note] of chapter.notes.entries()) {
      assert.equal(note.time, original.chapters[chapter.index].notes[i].time + shift);
      assert.deepEqual(note.voices, original.chapters[chapter.index].notes[i].voices);
    }
  }
  const heard = [];
  const sink = { start(note) { heard.push(note); }, stop() {}, silence() {}, render() {} };
  const core = new OrchestraCore(sink, 100);
  core.setSong(world.level.backing.performance); core.sync(0, 0, 1, true);
  for (let time = 0; time < world.level.duration; time += .1) core.render(new Float32Array(10), new Float32Array(10), time);
  assert.equal(heard.length, world.level.backing.performance.notes.length, 'the real scheduler plays every automatic event once');
});

test('travel climbs offscreen, hides all ground for the moon crossing, and enters before music', () => {
  const level = stageCarol(arrangeSong(carols[0], DEFAULT_SELECTION));
  const leg = level.journey.legs[0];
  assert.equal(journeyFrame(leg, 2).launch, true);
  assert.equal(journeyFrame(leg, 4.4).climb, 1);
  const sky = journeyFrame(leg, 5.9);
  assert.equal(sky.camera, 1); assert(sky.flyby > 0 && sky.flyby < 1);
  assert.equal(journeyFrame(leg, 9).entry, 1);
  for (const [w, h] of [[390, 844], [568, 320], [1280, 720]]) {
    const scene = new GameScene(level, {}); scene.resize(w, h); scene.flight.begin();
    for (let frame = 1; frame <= 9 * 60; frame++) {
      const time = frame / 60;
      if (time <= 3) scene.flight.update(1 / 60, time, 0, 0, true);
      scene.update(1 / 60, time, 1, true);
      if (time === 4.5) assert(scene.santa.getPlayerSnowBodies().every(body => body.y + body.radius < 0), 'the full-size team exits above the viewport');
      if (time === 5.9) {
        assert(scene.tinySanta.pose.scale < .2);
        assert(Math.abs(scene.tinySanta.pose.y - h * .36) < 1e-8);
        const frozen = JSON.stringify([scene.santa.pose, scene.tinySanta.pose]);
        scene.update(1, time, 1, false);
        assert.equal(JSON.stringify([scene.santa.pose, scene.tinySanta.pose]), frozen);
        scene.resize(w, h); scene.update(0, time, 1, false);
        assert.equal(scene.travelLeg, leg, 'resize stays in the current shot');
      }
    }
    assert.equal(scene.travelLeg, null);
    assert.equal(scene.flight.height, leg.arrivalHeight);
    assert.equal(scene.flight.phase, 'airborne');
    assert(Math.abs(scene.receiverX - (w * .23 + 200 * scene.santaScale)) < 1e-8);
  }
});

test('single carols and world tours glide through the old landing pause and settle on the snow', () => {
  const levels = [stageCarol(arrangeSong(carols[0], DEFAULT_SELECTION)), stageWorld(compileWorld()).level];
  for (const level of levels) {
    const leg = level.journey.legs.at(-1);
    for (const [w, h] of [[390, 844], [568, 320], [1280, 720]]) {
      const scene = new GameScene(level, {});
      scene.resize(w, h);
      scene.update(0, leg.start, 1, false);
      const dt = 1 / 60;
      for (let i = 1; i <= RETURN_DURATION / dt; i++) {
        const previous = scene.santa.pose;
        const time = i * dt;
        scene.update(dt, leg.start + time, 1, true);
        const { x, y } = scene.santa.pose;
        if (time >= 5.6) {
          assert(x > previous.x && y > previous.y, 'the visible sleigh keeps gliding forward and down until contact');
          assert(y <= h * .88 - (20 / 3) * scene.santaScale + 1e-8);
        }
        if (Math.abs(time - 6) < .1) assert(y - previous.y > h * .004, 'there is no midair braking at the old join');
        if (time === RETURN_DURATION) assert(y - previous.y < h * .0001, 'the runners ease into contact');
      }
      assert.equal(scene.travelLeg, leg);
      assert(Math.abs(scene.santa.pose.y + (20 / 3) * scene.santaScale - h * .88) < 1e-8);
      assert.equal(scene.santa.pose.angle, 0);
      const landed = scene.santa.pose;
      scene.update(0, leg.end, 1, false);
      assert.deepEqual(scene.santa.pose, landed, 'the results hold the touchdown pose');
    }
  }
});

test('stars and clouds move with the upward camera pan and stay continuous across the moon cut', () => {
  const level = stageCarol(arrangeSong(carols[0], DEFAULT_SELECTION));
  const scene = new GameScene(level, {}), session = new GameSession(level);
  scene.resize(1280, 720);
  // An identifiable star well clear of the seam isolates camera motion from twinkle.
  scene.stars.stars = [{ x: 720, y: 100, radius: 1, phase: Math.PI / 2, speed: 0 }];
  let x = 0, y = 0, layer, star, clouds;
  const stack = [];
  const ctx = new Proxy({
    save() { stack.push([x, y, this.globalAlpha]); },
    restore() { [x, y, this.globalAlpha] = stack.pop(); },
    translate(dx, dy) { x += dx; y += dy; },
    arc(sx, sy) { if (layer === 'stars') star = { x: sx + x, y: sy + y }; },
    ellipse(cx, cy) { if (layer === 'clouds') clouds.push({ x: cx + x, y: cy + y }); },
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return this.createLinearGradient(); },
    globalAlpha: 1,
  }, { get: (target, key) => target[key] ?? (() => {}) });
  for (const key of ['stars', 'clouds']) {
    const draw = scene[key].draw.bind(scene[key]);
    scene[key].draw = (...args) => { layer = key; draw(...args); layer = undefined; };
  }
  const sample = time => {
    star = undefined; clouds = [];
    scene.update(0, time, 1, false); scene.draw(ctx, session, time, false);
    return { star, clouds };
  };
  const pole = sample(3.6), climbing = sample(4.6);
  const starTravel = climbing.star.y - pole.star.y;
  assert(starTravel > 20 && climbing.star.x < pole.star.x);
  assert(pole.clouds.length > 0, 'clouds are already present above the North Pole');
  assert(climbing.clouds[0].y - pole.clouds[0].y > starTravel, 'nearer clouds pan faster than stars');
  const before = sample(5.199), after = sample(5.201);
  assert.equal(after.clouds.length, before.clouds.length);
  const displacement = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  assert(displacement(before.star, after.star) < .1);
  assert(after.clouds.every((cloud, i) => displacement(cloud, before.clouds[i]) < .1));
});
