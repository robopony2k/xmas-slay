import test from 'node:test';
import assert from 'node:assert/strict';
import { REGIONAL_LANDMARKS, LANDMARK_NAMES, LANDMARK_SPAN, LANDMARK_PARALLAX,
  landmarkPlacements, landmarkPalette, drawLandmark, drawLandmarks } from '../.artifacts/unit/src/game/landmarks.mjs';
import { chapterDefinitions, compileWorld } from '../.artifacts/unit/src/game/campaign.mjs';
import { GameScene } from '../.artifacts/unit/src/game/scene.mjs';
import { GameSession } from '../.artifacts/unit/src/game/session.mjs';
import { jingleBells } from '../.artifacts/unit/src/game/levels.mjs';
import { stageWorld } from '../.artifacts/unit/src/game/journey.mjs';
import { routeTime } from '../.artifacts/unit/src/game/flight.mjs';

const sizes = [[390, 844], [1280, 720], [1920, 1080], [568, 320]];
function recording() {
  const calls = [], stack = [];
  const state = { globalAlpha: 1, fillStyle: '', strokeStyle: '' };
  const ctx = new Proxy(state, { get(target, key) {
    if (key in target) return target[key];
    if (key === 'createLinearGradient' || key === 'createRadialGradient') return (...args) => {
      const gradient = { kind: key, args, stops: [] };
      gradient.addColorStop = (offset, color) => gradient.stops.push([offset, color]);
      return gradient;
    };
    return (...args) => {
      for (const arg of args) if (typeof arg === 'number') assert(Number.isFinite(arg), `${String(key)}: finite geometry`);
      assert(Number.isFinite(target.globalAlpha) && target.globalAlpha >= 0 && target.globalAlpha <= 1);
      if (key === 'save') stack.push({ ...target });
      if (key === 'restore') { assert(stack.length, 'balanced restore'); Object.assign(target, stack.pop()); }
      calls.push([key, args, target.globalAlpha, key === 'stroke' ? target.strokeStyle : target.fillStyle]);
    };
  } });
  return { ctx, calls, stack };
}

test('all twelve chapters have two named, distinct original landmark groups', () => {
  const kinds = new Set(), signatures = new Set();
  for (const chapter of chapterDefinitions) {
    const profile = chapter.scenery.landmarks;
    assert.strictEqual(profile, REGIONAL_LANDMARKS[chapter.id]); assert.equal(profile.groups.length, 2);
    for (const kind of profile.groups) {
      assert(LANDMARK_NAMES[kind]); kinds.add(kind);
      const rec = recording(); drawLandmark(rec.ctx, kind, landmarkPalette(chapter.scenery.sky, chapter.scenery.horizon));
      assert.equal(rec.stack.length, 0);
      signatures.add(JSON.stringify(rec.calls.map(([name, args]) => [name, args])));
    }
  }
  assert.equal(kinds.size, 24); assert.equal(signatures.size, 24, 'each motif has its own geometry');
});

test('rendered landmarks move left slower than every wooded hill band, even at tile crossings and different tempos', () => {
  for (const [w, h] of sizes) for (const region of chapterDefinitions.map(c => c.scenery)) {
    const scene = new GameScene(jingleBells, {}); scene.resize(w, h); scene.setRegion(region);
    const capture = (time, rate) => {
      scene.update(0, time, rate, false);
      const placements = landmarkPlacements(region.landmarks, w, h, scene.scroll);
      const rec = recording(); scene.drawLandmarkBackground(rec.ctx, time);
      const actual = rec.calls.filter(([name]) => name === 'translate');
      assert.equal(actual.length, placements.length);
      return new Map(placements.map((p, i) => [p.id, actual[i][1][0]]));
    };
    const boundary = routeTime(LANDMARK_SPAN * Math.min(w / 1100, h / 600) / LANDMARK_PARALLAX / scene.units);
    for (const rate of [.8, 1, 2]) for (const time of [12, 100, boundary - .01, 10000]) {
      const before = capture(time, rate), after = capture(time + .05 * rate, rate);
      const trees = [];
      scene.tree = (_ctx, x, _y, tree) => trees.push({ id: tree.id, x, layer: tree.layer });
      scene.update(0, time, rate, false); scene.drawLandscape(recording().ctx);
      const firstTrees = trees.splice(0);
      scene.update(0, time + .05 * rate, rate, false); scene.drawLandscape(recording().ctx);
      let seen = 0;
      for (const [id, x] of before) if (after.has(id)) {
        const distance = x - after.get(id); assert(distance > 0);
        for (let layer = 0; layer < 3; layer++) {
          const tree = firstTrees.find(a => a.layer === layer && trees.some(b => b.id === a.id));
          assert(tree, 'a stable tree in every band');
          assert(distance < tree.x - trees.find(b => b.id === tree.id).x);
        }
        seen++;
      }
      assert(seen > 0, 'stable landmark remains visible across the sample');
    }
  }
});

test('panoramas repeat seamlessly and keep the same geometry after resize and long flights', () => {
  for (const [w, h] of sizes) for (const { scenery: r } of chapterDefinitions) {
    const span = LANDMARK_SPAN * Math.min(w / 1100, h / 600);
    const a = landmarkPlacements(r.landmarks, w, h, 175);
    const b = landmarkPlacements(r.landmarks, w, h, 175 + span / LANDMARK_PARALLAX);
    assert.equal(a.length, b.length);
    for (let i = 0; i < a.length; i++) {
      assert.equal(a[i].kind, b[i].kind); assert(Math.abs(a[i].x - b[i].x) < 1e-8);
    }
    const scene = new GameScene(jingleBells, {}); scene.resize(w, h); scene.setRegion(r); scene.update(0, 12, 1, false);
    const before = recording(); scene.drawLandmarkBackground(before.ctx, 12);
    scene.resize(800, 600); scene.update(0, 10000, 1, false);
    scene.resize(w, h); scene.update(0, 12, 1, false);
    const after = recording(); scene.drawLandmarkBackground(after.ctx, 12);
    assert.deepEqual(after.calls, before.calls);
  }
});

test('portrait layouts leave recognizable silhouette height above the far hill line', () => {
  const w = 390, h = 844;
  for (const { scenery: r } of chapterDefinitions) for (const placement of landmarkPlacements(r.landmarks, w, h, 0)) {
    const rec = recording(); drawLandmark(rec.ctx, placement.kind, landmarkPalette(r.sky, r.horizon));
    const ys = rec.calls.flatMap(([name, args]) => {
      if (['moveTo', 'lineTo', 'fillRect'].includes(name)) return [args[1]];
      if (['quadraticCurveTo', 'bezierCurveTo'].includes(name)) return args.filter((_, i) => i % 2 === 1);
      if (name === 'arc') return [args[1] - args[2]];
      return [];
    });
    const top = placement.y + Math.min(...ys) * placement.scale;
    assert(top < h * .63 - 90 * placement.scale, `${placement.kind}: portrait hills must not swallow the skyline`);
  }
});

test('one source-second border dissolve has correct endpoints, freezes on pause, and supports direct seeking and reset', () => {
  const [from, to] = chapterDefinitions.map(c => c.scenery);
  const scene = new GameScene(jingleBells, {}); scene.resize(1280, 720);
  const render = time => { const rec = recording(); scene.drawLandmarkBackground(rec.ctx, time); return rec.calls; };
  scene.setRegion(from); scene.update(0, 10, 1, false);
  const outgoing = render(10);
  scene.setRegion(to, { start: 10, from }); assert.deepEqual(render(10), outgoing);
  scene.update(0, 10.5, 1, false);
  const midpoint = render(10.5);
  assert(midpoint.some(([name, , alpha]) => name === 'fill' && alpha === .5));
  scene.update(1, 10.5, 2, false); assert.deepEqual(render(10.5), midpoint, 'wall time and tempo do not advance a paused dissolve');
  scene.update(0, 11, 1, false);
  const end = render(11);
  const direct = new GameScene(jingleBells, {}); direct.resize(1280, 720); direct.setRegion(to); direct.update(0, 11, 1, false);
  const expected = recording(); direct.drawLandmarkBackground(expected.ctx, 11); assert.deepEqual(end, expected.calls);
  const seek = new GameScene(jingleBells, {}); seek.resize(1280, 720); seek.setRegion(to, { start: 10, from }); seek.update(0, 10.5, 1, false);
  const sought = recording(); seek.drawLandmarkBackground(sought.ctx, 10.5); assert.deepEqual(sought.calls, midpoint);
  // A caller can supply a border after the incoming region was already selected.
  direct.update(0, 10.5, 1, false); direct.setRegion(to, { start: 10, from });
  const sameRegion = recording(); direct.drawLandmarkBackground(sameRegion.ctx, 10.5);
  assert.deepEqual(sameRegion.calls, midpoint);
  scene.reset(); assert.equal(scene.landmarkTransition, null);
  scene.setRegion(null); assert.equal(render(0).length, 0, 'standalone sky has no regional landmarks');
});

test('clouds draw behind landmarks and hills in gameplay and every regional travel approach', () => {
  const world = stageWorld(compileWorld()), scene = new GameScene(world.level, {}), session = new GameSession(world.level);
  scene.resize(1280, 720);
  const events = [];
  scene.drawLandmarkBackground = () => events.push('landmarks');
  scene.clouds.draw = () => events.push('clouds'); scene.drawLandscape = () => events.push('hills');
  for (const leg of world.level.journey.legs.filter(leg => leg.to)) {
    events.length = 0;
    const time = leg.start + (leg.kind === 'departure' ? 3 : 0) + 4;
    scene.update(0, time, 1, false); scene.draw(recording().ctx, session, time, false);
    assert.deepEqual(events.slice(0, 3), ['clouds', 'landmarks', 'hills']);
    assert.strictEqual(scene.region, leg.to);
    assert.equal(scene.landmarkTransition.start, leg.start + (leg.kind === 'departure' ? 3 : 0) + 2.2);
  }
  const regular = new GameScene(jingleBells, {}); regular.resize(1280, 720); regular.setRegion(chapterDefinitions[0].scenery);
  regular.drawLandmarkBackground = () => events.push('landmarks'); regular.clouds.draw = () => events.push('clouds');
  regular.drawLandscape = () => events.push('hills'); events.length = 0;
  regular.draw(recording().ctx, new GameSession(jingleBells), 12, false);
  assert.deepEqual(events.slice(0, 3), ['clouds', 'landmarks', 'hills']);
});

test('all panorama geometry is finite with balanced Canvas state and inherited opacity', () => {
  for (const [w, h] of sizes) for (const { scenery: r } of chapterDefinitions) {
    const rec = recording(); rec.ctx.globalAlpha = .4;
    drawLandmarks(rec.ctx, r.landmarks, w, h, 250000, r.sky, r.horizon, .5);
    assert.equal(rec.stack.length, 0); assert.equal(rec.ctx.globalAlpha, .4);
    assert(rec.calls.some(([name, , alpha]) => name === 'fill' && alpha === .2));
  }
});

test('every regional song and travel phase keeps full-screen skies in the night brightness range', () => {
  const w = 1280, h = 720, world = stageWorld(compileWorld());
  const check = (scene, session, time) => {
    const { ctx, calls } = recording(); scene.draw(ctx, session, time, false);
    const backgrounds = calls.filter(([name, args, , fill]) => name === 'fillRect'
      && args.join(',') === `0,0,${w},${h}` && fill?.kind === 'createLinearGradient');
    assert(backgrounds.length, 'must inspect the actual painted sky');
    for (const [, , , gradient] of backgrounds) for (const [, hex] of gradient.stops) {
      const [r, g, b] = [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16));
      assert((r * .2126 + g * .7152 + b * .0722) / 255 <= .222,
        `${hex}: a song or travel sky must not restore a bright horizon`);
    }
  };
  for (const { scenery } of chapterDefinitions) {
    const scene = new GameScene(jingleBells, {}); scene.resize(w, h); scene.setRegion(scenery);
    check(scene, new GameSession(jingleBells), 12);
  }
  const scene = new GameScene(world.level, {}), session = new GameSession(world.level); scene.resize(w, h);
  for (const leg of world.level.journey.legs) for (const phase of [.1, 2.7, 4.8]) {
    const time = leg.start + (leg.kind === 'departure' ? 3 : 0) + phase;
    scene.update(0, time, 1, false); check(scene, session, time);
  }
});
