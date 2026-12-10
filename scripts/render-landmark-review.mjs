// Optional local Canvas review using the actual game modules. Run npm.cmd test first.
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { GameScene } from '../.artifacts/unit/src/game/scene.mjs';
import { GameSession } from '../.artifacts/unit/src/game/session.mjs';
import { jingleBells } from '../.artifacts/unit/src/game/levels.mjs';
import { chapterDefinitions, compileWorld } from '../.artifacts/unit/src/game/campaign.mjs';
import { stageWorld } from '../.artifacts/unit/src/game/journey.mjs';
import { drawLandmarks, drawLandmark, landmarkPalette, LANDMARK_NAMES,
  LANDMARK_SPAN, LANDMARK_PARALLAX } from '../.artifacts/unit/src/game/landmarks.mjs';
const { createCanvas } = createRequire(import.meta.url)('../.tools/notation-preview/node_modules/@napi-rs/canvas');
await mkdir('.artifacts', { recursive: true });
const save = (name, canvas) => writeFile(`.artifacts/landmarks-${name}.png`, canvas.toBuffer('image/png'));
function background(ctx, w, h, region) {
  const sky = ctx.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, region.sky); sky.addColorStop(1, region.horizon);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
}
const specimens = createCanvas(1120, 1080), specimenCtx = specimens.getContext('2d');
for (const [i, chapter] of chapterDefinitions.entries()) for (const [j, kind] of chapter.scenery.landmarks.groups.entries()) {
  const index = i * 2 + j, x = index % 4 * 280, y = Math.floor(index / 4) * 180, c = specimenCtx;
  c.save(); c.translate(x, y); background(c, 280, 180, chapter.scenery);
  c.translate(140, 131); c.scale(.4, .4); drawLandmark(c, kind, landmarkPalette(chapter.scenery.sky, chapter.scenery.horizon)); c.restore();
  c.fillStyle = '#d6dedb'; c.font = '12px sans-serif'; c.textAlign = 'center'; c.fillText(LANDMARK_NAMES[kind], x + 140, y + 168);
}
await save('specimens', specimens);
for (const [w, h, name, columns, ratio] of [[1280, 720, 'desktop', 3, .5], [390, 844, 'phone', 4, .65], [568, 320, 'landscape', 3, 1]]) {
  const pw = Math.round(w * ratio), ph = Math.round(h * ratio), label = 29;
  const sheet = createCanvas(pw * columns, (ph + label) * Math.ceil(12 / columns)), out = sheet.getContext('2d');
  for (const [i, chapter] of chapterDefinitions.entries()) {
    const scene = new GameScene(jingleBells, {}), session = new GameSession(jingleBells);
    scene.resize(w, h); scene.setRegion(chapter.scenery); scene.flight.begin(); scene.flight.update(0, 12, 0, 0, true);
    scene.update(0, 12, 1, false);
    const canvas = createCanvas(w, h), ctx = canvas.getContext('2d'); scene.draw(ctx, session, 12, true);
    const still = canvas.toBuffer('image/png'); scene.update(.5, 12, 2, false); scene.draw(ctx, session, 12, true);
    assert.deepEqual(canvas.toBuffer('image/png'), still, 'paused full scenery keeps identical pixels');
    const x = i % columns * pw, y = Math.floor(i / columns) * (ph + label);
    out.drawImage(canvas, x, y, pw, ph); out.fillStyle = '#101f2b'; out.fillRect(x, y + ph, pw, label);
    out.fillStyle = '#e6d8b8'; out.font = '14px sans-serif'; out.fillText(chapter.name, x + 9, y + ph + 20);
    if (['oceania', 'western-europe', 'eastern-south-america'].includes(chapter.id)) await save(`${chapter.id}-${name}`, canvas);
    // Repeating the strip by one period must preserve pixels (within antialias rounding).
    const repeat = createCanvas(w, h), repeatCtx = repeat.getContext('2d');
    const panorama = scroll => { background(repeatCtx, w, h, chapter.scenery);
      drawLandmarks(repeatCtx, chapter.scenery.landmarks, w, h, scroll, chapter.scenery.sky, chapter.scenery.horizon);
      return repeatCtx.getImageData(0, 0, w, h).data; };
    const a = panorama(1000), b = panorama(1000 + LANDMARK_SPAN * Math.min(w / 1100, h / 600) / LANDMARK_PARALLAX);
    let difference = 0; for (let k = 0; k < a.length; k++) difference += Math.abs(a[k] - b[k]);
    assert(difference / a.length < .01, 'repeating panorama has no visible seam');
  }
  await save(`all-${name}`, sheet);
}
const world = stageWorld(compileWorld()), worldScene = new GameScene(world.level, {}), session = new GameSession(world.level);
worldScene.resize(1280, 720);
const border = world.level.journey.legs.find(leg => leg.kind === 'border');
const film = createCanvas(1920, 778), out = film.getContext('2d');
for (const [i, t] of [0, 1.4, 2.2, 3.6, 4.8, 5.9].entries()) {
  const time = border.start + t; worldScene.update(0, time, 1, false);
  const canvas = createCanvas(1280, 720); worldScene.draw(canvas.getContext('2d'), session, time, false);
  const x = i % 3 * 640, y = Math.floor(i / 3) * 389;
  out.drawImage(canvas, x, y, 640, 360); out.fillStyle = '#101f2b'; out.fillRect(x, y + 360, 640, 29);
  out.fillStyle = '#e6d8b8'; out.font = '14px sans-serif'; out.fillText(`First world border +${t}s`, x + 9, y + 380);
}
await save('travel-border', film);
console.log('Rendered all 24 motifs, all 12 regions at desktop/portrait/landscape sizes, and a real travel border. Pause pixels and strip seams verified.');
