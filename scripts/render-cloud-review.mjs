// Optional pixel regression and visual review. Run npm.cmd test first.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { CloudsLayer, MoonLayer } from '../.artifacts/unit/src/render/layers.mjs';
import { GameScene } from '../.artifacts/unit/src/game/scene.mjs';
import { GameSession } from '../.artifacts/unit/src/game/session.mjs';
import { jingleBells } from '../.artifacts/unit/src/game/levels.mjs';
import { chapterDefinitions } from '../.artifacts/unit/src/game/campaign.mjs';
import { mixSkyColor, nightSkyColor } from '../.artifacts/unit/src/render/sky.mjs';

const { createCanvas } = createRequire(import.meta.url)('../.tools/notation-preview/node_modules/@napi-rs/canvas');
await mkdir('.artifacts', { recursive: true });
const save = (name, canvas) => writeFile(`.artifacts/cloud-opacity-${name}.png`, canvas.toBuffer('image/png'));
const layer = new CloudsLayer(640, 360), source = layer.clouds.at(-1);
const front = { ...source, x: 160, y: 130 }, back = { ...source, x: 120, y: 134 };
const x = Math.round(front.x + front.width * .5), y = Math.round(front.y - front.height * .25);
const moon = new MoonLayer(640, 360, { center: { x: x / 640, y: y / 360 }, radius: 35 });
const pixelPatch = canvas => canvas.getContext('2d').getImageData(x - 2, y - 2, 5, 5).data;
for (const { scenery } of chapterDefinitions) {
  const top = nightSkyColor(scenery.sky), bottom = nightSkyColor(scenery.horizon);
  const skyColorAt = fraction => mixSkyColor(top, bottom, fraction);
  const render = (clouds, showMoon = false, backdrop = '#ff0080') => {
    const canvas = createCanvas(640, 360), ctx = canvas.getContext('2d');
    ctx.fillStyle = backdrop; ctx.fillRect(0, 0, 640, 360);
    if (showMoon) moon.draw(ctx, { x: 0, y: 0 });
    layer.clouds = clouds; layer.draw(ctx, { x: 0, y: 0 }, skyColorAt);
    assert.equal(ctx.globalAlpha, 1);
    return canvas;
  };
  const alone = pixelPatch(render([front]));
  assert.deepEqual(pixelPatch(render([back, front])), alone, 'overlapping clouds do not brighten the front bank');
  assert.deepEqual(pixelPatch(render([front], true)), alone, 'moon cannot bleed through the cloud body');
  assert.deepEqual(pixelPatch(render([front], false, '#00ff00')), alone, 'cloud body is independent of underlying colors');
  assert.notDeepEqual(pixelPatch(render([], true)), pixelPatch(render([])), 'fixture really intersects the moon');
}

for (const [w, h] of [[1280, 720], [390, 844], [568, 320]]) {
  const scene = new GameScene(jingleBells, {}), session = new GameSession(jingleBells);
  scene.resize(w, h); scene.setRegion(chapterDefinitions[1].scenery);
  scene.flight.begin(); scene.update(0, 12, 1, false);
  const canvas = createCanvas(w, h), ctx = canvas.getContext('2d');
  scene.draw(ctx, session, 12, false); await save(`regional-${w}`, canvas);
  // Deliberate contacts reproduce the three reported cases at each viewport.
  const cloud = scene.clouds.clouds.at(-1), offset = scene.scroll * scene.clouds.parallax * (.35 + cloud.depth * .45);
  scene.clouds.clouds = [
    { ...cloud, x: w * .14 - cloud.width * .5 + offset, y: h * .14 + cloud.height * .25 },
    { ...cloud, x: w * .55 + offset, y: h * .25 },
    { ...cloud, x: w * .55 + cloud.width * .3 + offset, y: h * .25 + cloud.height * .1 },
    { ...cloud, x: w * .48 + offset, y: h * .56 },
  ];
  scene.draw(ctx, session, 12, false); await save(`contacts-${w}`, canvas);
}
console.log('Cloud overlap, moon occlusion and opaque bodies verified in all 12 palettes; rendered desktop and phone contact cases.');
