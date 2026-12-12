// Run npm.cmd test first to compile the renderer used by the game.
import { createRequire } from 'node:module';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { drawWorkshop } from '../.artifacts/unit/src/game/workshop.mjs';
import { drawNorthPole } from '../.artifacts/unit/src/game/departure.mjs';
import { drawFestiveLight, twinkleLevel } from '../.artifacts/unit/src/render/ambient.mjs';
const { createCanvas } = createRequire(import.meta.url)('../.tools/notation-preview/node_modules/@napi-rs/canvas');
await mkdir('.artifacts', { recursive: true });
const closeup = createCanvas(1120, 720), ctx = closeup.getContext('2d');
drawNorthPole(ctx, 1120, 720, 10000, 1);
ctx.save(); ctx.translate(510, 570); ctx.scale(2.7, 2.7); drawWorkshop(ctx); ctx.restore();
await writeFile('.artifacts/workshop-closeup.png', closeup.toBuffer('image/png'));
for (const [w, h, name] of [[1280, 720, 'desktop'], [390, 844, 'phone'], [568, 320, 'landscape']]) {
  const canvas = createCanvas(w, h), context = canvas.getContext('2d');
  drawNorthPole(context, w, h, 0, 1);
  await writeFile(`.artifacts/workshop-${name}.png`, canvas.toBuffer('image/png'));
}
console.log('Rendered workshop close-up and desktop, portrait and landscape departure views.');

// Exercise the live preview, including its real clock, pause and resize controls.
const elements = new Map(['study', 'houses', 'game'].map(id => [id,
  createCanvas(id === 'game' ? 1280 : 1120, id === 'study' ? 650 : id === 'houses' ? 250 : 720)]));
for (const [id, value] of [['size','1280,720'],['pause',''],['restart','']])
  elements.set(id, { value, setAttribute() {} });
globalThis.document = { getElementById: id => elements.get(id) };
let frame;
globalThis.requestAnimationFrame = callback => { frame = callback; };
const html = await readFile('docs/workshop-preview.html','utf8');
const source = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
  .replaceAll("'../src/", "'./unit/src/").replaceAll(".ts'", ".mjs'");
await writeFile('.artifacts/workshop-preview-module.mjs',source);
await import('../.artifacts/workshop-preview-module.mjs');
let now = performance.now();
const advance = (count=1) => { for(let i=0;i<count;i++) { now+=50; frame(now); } };
const film = createCanvas(1120,900), out = film.getContext('2d');
const samples = [];
for(let i=0;i<4;i++) {
  advance(i === 0 ? 1 : 17);
  const canvas = elements.get('study'); samples.push(canvas.toBuffer('image/png'));
  const x=i%2*560,y=Math.floor(i/2)*450;
  out.drawImage(canvas,x,y,560,325);
  out.drawImage(elements.get('houses'),x,y+325,560,125);
}
assert(new Set(samples.map(bytes=>bytes.toString('base64'))).size===4,'animation produces distinct frames');
await writeFile('.artifacts/workshop-motion.png',film.toBuffer('image/png'));
elements.get('pause').onclick(); advance();
const frozen = ['study','houses','game'].map(id=>elements.get(id).toBuffer('image/png'));
advance(20);
for(const [i,id] of ['study','houses','game'].entries())
  assert.deepEqual(elements.get(id).toBuffer('image/png'),frozen[i],`${id} freezes when paused`);
for(const size of ['390,844','568,320']) {
  elements.get('size').value=size; elements.get('size').onchange(); advance();
  assert.equal(elements.get('game').width,Number(size.split(',')[0]));
}
elements.get('restart').onclick(); advance();
assert.notDeepEqual(elements.get('study').toBuffer('image/png'),frozen[0],'restart resets effects');
console.log('Verified animated preview: distinct frames, all canvases pause, resize, restart.');

// Pixel evidence for emitted light: a hot core and spill beyond the bulb,
// including when the source artwork supplies a muted paint colour.
const times = Array.from({length:240},(_,i)=>i/20);
const bright = times.reduce((a,b)=>twinkleLevel(a,300)>twinkleLevel(b,300)?a:b);
const dim = times.reduce((a,b)=>twinkleLevel(a,300)<twinkleLevel(b,300)?a:b);
const lamp = createCanvas(96,96), lightCtx = lamp.getContext('2d');
const pixel = (x,y)=>[...lightCtx.getImageData(x,y,1,1).data].slice(0,3);
const luminance = rgb=>rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
for(const color of ['#9cc7b2','#de7268','#e7bb75']) {
  const render = time=> {
    lightCtx.fillStyle='#33434f'; lightCtx.fillRect(0,0,96,96);
    drawFestiveLight(lightCtx,48,48,3,color,time,300);
    return {core:pixel(48,48),spill:pixel(54,54),far:pixel(10,10)};
  };
  const lit=render(bright), low=render(dim);
  assert(luminance(lit.core)>220,'lit bulbs have a near-white hot core');
  assert(luminance(lit.spill)>luminance([51,67,79])+12,'light brightens the surrounding surface');
  assert(luminance(lit.spill)>luminance(low.spill)+10,'bloom follows the twinkle');
  assert.deepEqual(lit.far,[51,67,79],'spill stays local');
}
console.log('Verified bulb pixels: bright cores, surface illumination and animated bloom for muted source colours.');
