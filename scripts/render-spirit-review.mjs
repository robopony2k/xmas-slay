// npm.cmd test, then node scripts/render-spirit-review.mjs
// Uses real scoring, scene, team and sprite cache. No synthetic multiplier overrides.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { GameScene } from '../.artifacts/unit/src/game/scene.mjs';
import { GameSession } from '../.artifacts/unit/src/game/session.mjs';
import { jingleBells } from '../.artifacts/unit/src/game/levels.mjs';
const { createCanvas } = createRequire(import.meta.url)('../.tools/notation-preview/node_modules/@napi-rs/canvas');
globalThis.document = { createElement: type => { assert.equal(type, 'canvas'); return createCanvas(1, 1); } };
await mkdir('.artifacts/spirit-review', { recursive: true });
const report = [];
for (const [width, height, label] of [[1280, 720, 'desktop'], [390, 844, 'phone'], [844, 390, 'landscape']]) {
  for (const [multiplier, deliveries] of [[1, 4], [2, 10], [4, 20], [8, 35]]) {
    const scene = new GameScene(jingleBells, {}), game = new GameSession(jingleBells);
    scene.resize(width, height);
    Object.assign(scene.flight, { phase: 'airborne', groundBlend: 0, horizontal: 0 });
    let time = 0;
    const rate = multiplier === 8 ? 2 : 1;
    while (game.delivered < deliveries && time < jingleBells.duration) {
      time += rate / 60;
      const next = jingleBells.notes.find(n => !game.resolved.has(n.id));
      scene.flight.height = next ? game.melody.height(next) : scene.flight.height;
      // Alternate rapid climbs/descents in the artwork through the real delayed poses.
      scene.flight.velocity = Math.cos(time * 2) * .08;
      const events = game.advance(time, scene.flight.height, rate, scene.encounterTime(time));
      scene.update(1 / 60, time, rate, true, game.multiplier, false, game.tierProgress);
      for (const event of events) if (event.judgment !== 'miss') scene.addDrop(event);
    }
    assert.equal(game.multiplier, multiplier);
    const canvas = createCanvas(width, height), ctx = canvas.getContext('2d');
    scene.draw(ctx, game, time, true);
    const filename = `.artifacts/spirit-review/${label}-${multiplier}x.png`;
    const frozen = canvas.toBuffer('image/png'); await writeFile(filename, frozen);
    scene.update(1, time, rate, false, game.multiplier, false, game.tierProgress); scene.draw(ctx, game, time, true);
    assert.deepEqual(canvas.toBuffer('image/png'), frozen, 'paused full scene must be pixel-identical');
    assert(scene.spiritCheer.count <= (label === 'desktop' ? 48 : 16));
    if (multiplier === 1) assert.equal(scene.spiritCheer.count, 0);
    const timings = [];
    for (let i = 0; i < 20; i++) {
      const before = performance.now(); scene.draw(ctx, game, time, true); timings.push(performance.now() - before);
    }
    timings.sort((a, b) => a - b);
    report.push({ label, width, height, multiplier, deliveries: game.delivered, missed: game.misses,
      cheer: scene.spiritCheer.count, lowDetail: scene.spiritLowDetail, progress: game.tierProgress, charge: scene.santa.spiritCharge,
      spriteCache: scene.santa.spiritEffects.cachedSprites,
      nativeCanvasMedianDrawMs: Number(timings[10].toFixed(3)), screenshot: filename });
    scene.reset(); assert.equal(scene.spiritCheer.count, 0);
  }
}
await writeFile('.artifacts/spirit-review/report.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
