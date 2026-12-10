import test from 'node:test';
import assert from 'node:assert/strict';
import { cottageShape, cottageBase, drawCottage } from '../.artifacts/unit/src/game/cottages.mjs';
import { DEFAULT_HOUSES, REGIONAL_HOUSES } from '../.artifacts/unit/src/game/house-profiles.mjs';
import { chapterDefinitions, chapterAt, compileWorld } from '../.artifacts/unit/src/game/campaign.mjs';
import { GameScene } from '../.artifacts/unit/src/game/scene.mjs';
import { GameSession } from '../.artifacts/unit/src/game/session.mjs';

const sizes = [[390, 844], [1280, 720], [1920, 1080], [568, 320]];
const level = { id: 'houses', title: 'Houses', artist: 'Test', audioUrl: '/test.mp3', duration: 40,
  bpm: 120, seed: 19, notes: Array.from({ length: 10 }, (_, i) => ({ id: `n${i}`, time: 4 + i * 3, pitch: 'C6', kind: 'fly' })) };
const near = (a, b) => assert(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
function recordingContext() {
  let depth = 0;
  const calls = [], colors = [];
  return { calls, colors, depth: () => depth, ctx: new Proxy({}, { get(target, key) {
    if (key in target) return target[key];
    if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => ({ addColorStop() {} });
    return (...args) => {
      for (const n of args) if (typeof n === 'number') assert(Number.isFinite(n), `${key}: invalid geometry`);
      if (key === 'arc') assert(args[2] >= 0);
      if (key === 'ellipse') assert(args[2] >= 0 && args[3] >= 0);
      if (key === 'save') depth++;
      if (key === 'restore') assert(--depth >= 0, 'unbalanced Canvas restore');
      if (key === 'fill') colors.push(target.fillStyle);
      calls.push([key, ...args]);
    };
  } }) };
}

test('all twelve regional mixes have both deterministic styles without changing seeded storeys or scale', () => {
  assert.equal(chapterDefinitions.length, 12);
  for (const chapter of chapterDefinitions) {
    const profile = chapter.scenery.houses;
    assert.equal(profile, REGIONAL_HOUSES[chapter.id]); assert.equal(profile.styles.length, 2);
    const seen = new Set();
    for (let seed = -32; seed < 96; seed++) {
      const base = cottageShape(seed, 1), b = cottageShape(seed, 1, profile);
      assert.deepEqual(b, cottageShape(seed, 1, profile));
      seen.add(b.architecture.id);
      assert.equal(b.stories, base.stories); assert.equal(b.width, base.width); assert.equal(b.height, base.height);
      assert(b.stories === 1 || b.stories === 2);
      assert.equal(b.receiver.kind, b.architecture.chimney ? 'chimney' : 'nook');
      assert(b.receiver.y < b.roofY && b.roofY < b.top);
      for (const scale of [.46, .55, 1.4]) {
        const small = cottageShape(seed, scale, profile);
        assert.equal(small.architecture, b.architecture);
        near(small.width / scale, b.width); near(small.receiver.y / scale, b.receiver.y);
      }
    }
    assert.deepEqual(seen, new Set(profile.styles.map(style => style.id)));
  }
  assert(DEFAULT_HOUSES.styles.every(style => style.chimney));
});

test('regional foundations cover porches and stilts over slopes, launch and every viewport', () => {
  const scene = new GameScene(level, {});
  for (const [w, h] of sizes) {
    scene.resize(w, h);
    for (const chapter of chapterDefinitions) {
      scene.setRegion(chapter.scenery);
      for (const blend of [0, .5, 1]) {
        scene.flight.groundBlend = blend;
        scene.update(0, 10, 1, false);
        for (const note of level.notes) {
          const b = scene.house(note, 10);
          for (let i = 0; i <= 64; i++) {
            const x = b.x + scene.scroll + b.footprint.left + (b.footprint.right - b.footprint.left) * i / 64;
            assert(b.ground >= scene.groundY(x), `${chapter.id}: floating house support`);
          }
          near(b.y, b.ground + b.receiver.y);
        }
      }
      for (let i = -4; i < 12; i++) {
        const b = cottageShape(level.seed + i * 71, scene.houseScale * .46, chapter.scenery.houses);
        const x = i * 132 * scene.houseScale, ground = cottageBase(x, b, wx => scene.villageGroundY(wx));
        for (let k = 0; k <= 64; k++) assert(ground >= scene.villageGroundY(x + b.footprint.left
          + (b.footprint.right - b.footprint.left) * k / 64), 'floating village support');
      }
    }
  }
});

test('every house style renders bounded finite artwork with simpler distant detail and distinct delivery states', () => {
  for (const chapter of chapterDefinitions) for (const style of chapter.scenery.houses.styles) {
    // Force each style, so rare variants cannot escape the renderer checks.
    const profile = { ...chapter.scenery.houses, styles: [style] };
    for (const scale of [.253, .55, 1, 1.4]) for (const seed of [1, 7, 19]) {
      const b = cottageShape(seed, scale, profile);
      const recordings = [], colors = [];
      for (const [delivered, active, distant] of [[false, false, false], [false, true, false], [true, false, false], [false, false, true]]) {
        const rec = recordingContext(); drawCottage(rec.ctx, b, -3, delivered, active, distant, chapter.scenery.snow);
        assert.equal(rec.depth(), 0); recordings.push(rec.calls); colors.push(rec.colors);
      }
      assert(recordings[3].length < recordings[0].length, 'village detail must be reduced');
      // Successful deliveries change light/colour only, never the architectural geometry.
      assert.deepEqual(recordings[0], recordings[2]);
      assert.deepEqual(recordings[0], recordings[1]);
      assert.notDeepEqual(colors[0], colors[1], 'the active receiver is highlighted');
      assert.notDeepEqual(colors[0], colors[2], 'delivered houses have warmer windows and completed trim');
    }
  }
});

test('world foreground houses and flying gift endpoints keep their own region across every border', () => {
  const world = compileWorld();
  const scene = new GameScene(world.level, {}, undefined, note => chapterAt(world, note.time).scenery);
  for (const [w, h] of sizes) {
    scene.resize(w, h); scene.flight.groundBlend = 0;
    for (let i = 1; i < world.chapters.length; i++) {
      const before = world.chapters[i - 1], after = world.chapters[i];
      const time = after.start;
      for (const note of [before.notes.at(-1), after.notes[0]]) {
        scene.setRegion(before.scenery); const a = scene.house(note, time);
        const endpoints = ['perfect', 'good', 'roof', 'miss'].map(judgment => scene.giftEnd({ result: { note, judgment } }, time));
        scene.setRegion(after.scenery); const b = scene.house(note, time);
        assert.deepEqual(a, b, 'changing the sky/village must not morph a delivery house');
        const profile = chapterAt(world, note.time).scenery.houses;
        assert(profile.styles.includes(b.architecture)); assert.equal(b.snow, chapterAt(world, note.time).scenery.snow);
        for (const [j, judgment] of ['perfect', 'good', 'roof', 'miss'].entries()) {
          assert.deepEqual(scene.giftEnd({ result: { note, judgment } }, time), endpoints[j]);
          near(endpoints[j].y, b.y + (judgment === 'perfect' || judgment === 'good' ? 3 : 23));
        }
      }
    }
  }
});

test('full regional scenes keep balanced Canvas state at phone, desktop and landscape sizes', () => {
  const scene = new GameScene(level, {}), session = new GameSession(level);
  for (const [w, h] of sizes) {
    scene.resize(w, h);
    for (const chapter of chapterDefinitions) {
      scene.setRegion(chapter.scenery); scene.update(0, 10, 1, false);
      const rec = recordingContext(); scene.draw(rec.ctx, session, 10, false); assert.equal(rec.depth(), 0);
    }
  }
});
