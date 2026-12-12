import test from 'node:test';
import assert from 'node:assert/strict';
import { SpiritCheer, SpiritPresentation, spiritTier, cheerLaunch, CHEER_CAP, CHEER_REDUCED_CAP } from '../.artifacts/unit/src/game/spirit.mjs';
import { spiritPalette, spiritBlendedPalette } from '../.artifacts/unit/src/render/spirit-palette.mjs';
import { SpiritEffects, spiritPulse } from '../.artifacts/unit/src/render/spirit-effects.mjs';
import { GameScene } from '../.artifacts/unit/src/game/scene.mjs';
import { GameSession } from '../.artifacts/unit/src/game/session.mjs';

const source = { x: 500, y: 300, scale: 1, angle: 0 };
const alive = cheer => cheer.particles.filter(p => p.age < p.lifetime);

test('meter precharges the next appearance while promotions start immediately and cruise emits nothing', () => {
  const look = new SpiritPresentation(), cheer = new SpiritCheer();
  look.update(1, 1, .8);
  assert(look.level > .7 && look.level < 1); assert.equal(look.aura, 0);
  cheer.update(1, 0, source, source, 1, 1000, 600, true, false, look.level); assert.equal(cheer.count, 0);
  look.update(0, 2, 0);
  assert.equal(look.level, 1); assert(look.aura > 0, 'first glow begins on promotion frame even without an elapsed interval');
  look.update(1, 2, .9); assert(look.level > 1.8 && look.aura > 1.8);
  look.update(0, 4, 0); assert.equal(look.level, 2); assert.equal(look.aura, 2);
  look.update(1, 4, 14 / 15); assert(look.level > 2.8 && look.level < 3);
  look.update(0, 8, 1); assert.equal(look.level, 3); assert.equal(look.aura, 3);
});

test('meter changes and tier drops ease in active time, freeze on pause and reset on replay', () => {
  const simulate = fps => {
    const look = new SpiritPresentation(); look.update(0, 2, 0);
    for (let i = 0; i < fps; i++) look.update(1 / fps, 2, .7);
    return look;
  };
  const base = simulate(60);
  for (const fps of [30, 120]) {
    const look = simulate(fps);
    assert(Math.abs(look.level - base.level) < 1e-10); assert(Math.abs(look.aura - base.aura) < 1e-10);
  }
  const look = new SpiritPresentation(); look.update(0, 2, 0);
  look.update(1 / 60, 2, .8); assert(look.level > 1 && look.level < 1.76, 'one meter step does not snap appearance');
  look.update(0, 8, 1); look.update(1 / 60, 4, 0);
  assert(look.level > 2 && look.level < 3); assert(look.aura > 2 && look.aura < 3);
  const frozen = JSON.stringify(look); look.update(0, 4, 0); assert.equal(JSON.stringify(look), frozen);
  look.update(.6, 1, 0); assert(look.aura < .01);
  look.reset(); assert.equal(look.level, 0); assert.equal(look.aura, 0);
});

test('intermediate colours and launch strength bridge tiers without changing earned tier palettes', () => {
  const warm = spiritBlendedPalette(1.5), lower = spiritPalette(1), upper = spiritPalette(2);
  assert.notEqual(warm.reindeer, lower.reindeer); assert.notEqual(warm.reindeer, upper.reindeer);
  assert.equal(warm.hoof, lower.hoof); assert.strictEqual(spiritBlendedPalette(1.5), warm);
  assert.strictEqual(spiritBlendedPalette(2), upper);
  const magnitude = level => Math.hypot(...Object.values(cheerLaunch(level, 3)));
  assert(magnitude(1) < magnitude(1.5) && magnitude(1.5) < magnitude(2));
});
test('spirit tiers charge materials while preserving ink, facial detail, and far-pair depth', () => {
  assert.deepEqual([1, 2, 4, 8].map(spiritTier), [0, 1, 2, 3]);
  assert.equal(spiritTier(NaN), 0);
  const natural = spiritPalette(0), gold = spiritPalette(2), mint = spiritPalette(3);
  assert.equal(natural.reindeer, '#a66a49'); assert.equal(natural.sleigh, '#9b3048');
  assert.notEqual(gold.reindeer, natural.reindeer); assert.notEqual(mint.reindeer, gold.reindeer);
  assert.notEqual(mint.sleigh, natural.sleigh); assert.equal(mint.hoof, natural.hoof);
  assert.notEqual(mint.reindeer, spiritPalette(3, true).reindeer);
  assert.strictEqual(spiritPalette(3), mint, 'palettes are cached rather than rebuilt each frame');
});

test('cheer launches radially, grows faster with tier, and starts inside the actual sleigh pose', () => {
  for (const tier of [1, 2, 3]) {
    const launch = Array.from({ length: 48 }, (_, i) => cheerLaunch(tier, i));
    for (const axis of ['x', 'y']) assert(launch.some(p => p[axis] > 0) && launch.some(p => p[axis] < 0));
  }
  assert(Math.hypot(...Object.values(cheerLaunch(3, 5))) > Math.hypot(...Object.values(cheerLaunch(2, 5))));
  const cheer = new SpiritCheer();
  const pose = { ...source, x: 650, y: 320, angle: .25, scale: 1.3 };
  cheer.update(1.7 / 14, 0, pose, source, 2, 1000, 600, true, false);
  assert.equal(cheer.count, 1);
  const p = alive(cheer)[0]; assert(p.age < 1e-10);
  assert(Math.abs(p.x * 1000 - (pose.x + (-8 * Math.cos(.25) + 16 * Math.sin(.25)) * 1.3)) < 1e-8);
  assert(Math.abs(p.y * 600 - (pose.y + (-8 * Math.sin(.25) - 16 * Math.cos(.25)) * 1.3)) < 1e-8);
});

test('cruise emits nothing, detail limits are hard caps, and restart reuses the fixed pool', () => {
  const cheer = new SpiritCheer(), pool = [...cheer.particles];
  cheer.update(30, 0, source, source, 1, 1000, 600, true, false); assert.equal(cheer.count, 0);
  for (let i = 0; i < 600; i++) {
    cheer.update(1 / 60, 1, source, source, 8, 1000, 600, true, false);
    assert(cheer.count <= CHEER_CAP);
  }
  assert(cheer.count > 0);
  cheer.update(.05, 0, source, source, 8, 1000, 600, true, true);
  assert(cheer.count <= CHEER_REDUCED_CAP);
  const paused = JSON.stringify(cheer.particles);
  cheer.update(0, 0, source, source, 8, 1000, 600, true, true);
  assert.equal(JSON.stringify(cheer.particles), paused, 'pause freezes ages and positions');
  cheer.update(0, 0, source, source, 1, 1000, 600, false, true); assert.equal(cheer.count, 0);
  cheer.reset(); assert.equal(cheer.count, 0);
  pool.forEach((p, i) => assert.strictEqual(cheer.particles[i], p));
});

test('cheer is frame-rate independent and forward world scroll leaves it behind', () => {
  const simulate = (fps, scroll = 80) => {
    const cheer = new SpiritCheer(), origin = { ...source, x: 5000, y: 5000 };
    for (let i = 0; i < fps * 3; i++) cheer.update(1 / fps, scroll / fps, origin, origin, 8, 10000, 10000, true, false);
    return cheer;
  };
  const base = simulate(60);
  for (const fps of [30, 120]) {
    const other = simulate(fps); assert.equal(other.count, base.count);
    base.particles.forEach((p, i) => {
      const q = other.particles[i];
      for (const field of ['age', 'x', 'y', 'vx', 'vy']) assert(Math.abs(p[field] - q[field]) < 1e-9, `${fps} FPS ${field}`);
    });
  }
  const faster = simulate(60, 160);
  base.particles.forEach((p, i) => { if (p.age > 0 && p.age < p.lifetime) assert(faster.particles[i].x < p.x); });
  const y = alive(base).map(p => p.y);
  assert(Math.max(...y) > Math.min(...y), 'radial spread and gravity are visible');
});

test('scene uses the real scoring multiplier, pauses safely, and clears spirit on replay', () => {
  const level = { id: 'spirit-integration', title: 'Spirit', bpm: 120, duration: 30, seed: 17,
    notes: Array.from({ length: 6 }, (_, i) => ({ id: `n${i}`, time: 5 + i, pitch: 'G4', beats: 1, lane: 1, kind: 'fly' })) };
  const game = new GameSession(level), scene = new GameScene(level, {});
  scene.resize(1280, 720); Object.assign(scene.flight, { phase: 'airborne', groundBlend: 0, height: .45 });
  for (const note of level.notes.slice(0, 5)) game.advance(note.time, game.melody.height(note));
  assert.equal(game.multiplier, 2);
  scene.update(.3, 9.3, 1, true, game.multiplier);
  assert.equal(scene.santa.getPalette(false).reindeer, spiritPalette(1).reindeer);
  assert(scene.spiritCheer.count > 0);
  const frozen = JSON.stringify(scene.spiritCheer.particles);
  scene.update(1, 9.3, 1, false, game.multiplier);
  assert.equal(JSON.stringify(scene.spiritCheer.particles), frozen);
  scene.resize(390, 844);
  scene.update(.05, 9.35, 2, true, 8);
  assert(scene.spiritCheer.count <= 16);
  assert(alive(scene.spiritCheer).every(p => [p.x, p.y, p.vx, p.vy].every(Number.isFinite)));
  scene.update(.05, 9.4, 1, true, 1); assert.equal(scene.spiritCheer.count, 0);
  scene.reset(); assert.equal(scene.santa.getPalette(false).reindeer, spiritPalette(0).reindeer);
  assert.equal(scene.spiritCheer.count, 0);
});

test('aura caches stay bounded, drawing performs no blur/allocation and clips behind targeting', () => {
  let allocations = 0, blurWrites = 0;
  const rects = [];
  const context = () => new Proxy({}, {
    get: (_, key) => key === 'createLinearGradient' ? () => ({ addColorStop() {} })
      : key === 'rect' ? (...args) => rects.push(args) : () => {},
    set: (_, key) => { if (key === 'shadowBlur') blurWrites++; return true; },
  });
  const effects = new SpiritEffects((width, height) => { allocations++; return { width, height, getContext: () => context() }; });
  effects.prepare(false); assert(effects.cachedSprites <= 28);
  const warm = allocations, blur = blurWrites;
  const emitters = [{ x: 200, y: 200, scale: 1, angle: .2, kind: 'santa' }, { x: 400, y: 200, scale: 1, angle: 0, kind: 'lead' }];
  for (let i = 0; i < 240; i++) effects.drawAura(context(), .25 + i / 240 * 2.75, emitters, 414, 1000, 600, i / 60, false);
  assert.equal(allocations, warm); assert.equal(blurWrites, blur, 'blur is baked during preparation');
  assert(rects.every(([, , width]) => width === 404), 'all aura draws are clipped before the receiver');
  effects.prepare(true); assert(effects.cachedSprites <= 28);
  assert.notEqual(spiritPulse(1.1, 0, 0), spiritPulse(1.1, 0, 1));
  assert.notEqual(spiritPulse(1.1, 0, 1), spiritPulse(1.1, 2, 1));
});
