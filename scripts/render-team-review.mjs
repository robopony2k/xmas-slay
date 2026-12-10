// Run npm.cmd test first to compile the actual game renderer.
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { SantaSleighLayer } from '../.artifacts/unit/src/render/layers/santa.mjs';
import { drawSleighArt, drawDeerArt, deerGait } from '../.artifacts/unit/src/render/layers/team-art.mjs';
const { createCanvas } = createRequire(import.meta.url)('../.tools/notation-preview/node_modules/@napi-rs/canvas');
await mkdir('.artifacts', { recursive: true });
const santa = new SantaSleighLayer(1280, 720), palette = santa.getPalette(false);
const canvas = createCanvas(1500, 1020), ctx = canvas.getContext('2d');
ctx.fillStyle = '#90b1bb'; ctx.fillRect(0, 0, canvas.width, canvas.height);
const label = (text, x, y) => { ctx.fillStyle = '#162c35'; ctx.font = '18px sans-serif'; ctx.fillText(text, x, y); };
// Inspect the full shared team in motion, including the near and far legs.
let time = 0;
for (const [row, end] of [0, .6, 1.3].entries()) {
  while (time < end - 1e-9) {
    time = Math.min(time + 1 / 60, end);
    const y = time < 1 ? 400 - 60 * (1 - Math.cos(time * Math.PI)) : 280;
    santa.setPlayerPose(300, y, 1, { x: 400, y: time < 1 ? -60 * Math.PI * Math.sin(time * Math.PI) : 0 }, time);
  }
  if (!time) santa.setPlayerPose(300, 400, 1, { x: 0, y: 0 }, 0, 1);
  label(`${end.toFixed(1)}s: ${row ? 'climb / settling' : 'standing'} (3x)`, 20, row * 230 + 28);
  ctx.save(); ctx.translate(150, row * 230 + 170); ctx.scale(3, 3);
  ctx.translate(-santa.pose.x, -santa.pose.y); santa.draw(ctx, { x: 0, y: 0 }); ctx.restore();
}
// All cloth extremes and a complete near/far gait cycle at a legible scale.
for (const [i, flutter] of [-.7, 0, .7].entries()) {
  const x = 130 + i * 330;
  label(`Hat tip ${flutter.toFixed(1)} (4x)`, x - 100, 722);
  ctx.save(); ctx.translate(x, 925); ctx.scale(4, 4); drawSleighArt(ctx, palette, 0, flutter); ctx.restore();
}
for (const [i, time] of [0, .25, .5, .75].entries()) {
  const x = 1090 + i % 2 * 220, y = 805 + Math.floor(i / 2) * 155;
  ctx.save(); ctx.translate(x, y); ctx.scale(4, 4); drawDeerArt(ctx, palette, deerGait(time, 0, 1), true); ctx.restore();
}
await writeFile('.artifacts/team-hat-legs.png', canvas.toBuffer('image/png'));
console.log('Rendered .artifacts/team-hat-legs.png');
