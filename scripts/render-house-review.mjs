// Optional local Canvas renderer; uses the same preview dependency as other visual studies.
// Run npm.cmd test first to refresh the real compiled game modules.
import { createRequire } from 'node:module';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
const { createCanvas } = createRequire(import.meta.url)('../.tools/notation-preview/node_modules/@napi-rs/canvas');
await mkdir('.artifacts', { recursive: true });
const elements = new Map(['study', 'game', 'sheet'].map(id => [id,
  createCanvas(id === 'study' ? 960 : id === 'game' ? 1280 : 1200, id === 'study' ? 260 : id === 'game' ? 720 : 1680)]));
for (const [id, value] of [['region', ''], ['size', '1280,720'], ['state', 'normal'], ['pause', ''], ['restart', '']])
  elements.set(id, { value, setAttribute() {} });
globalThis.document = { getElementById: id => elements.get(id) };
let frame;
globalThis.requestAnimationFrame = callback => { frame = callback; };
const html = await readFile('docs/house-preview.html', 'utf8');
const source = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
  .replaceAll("'../src/", "'./unit/src/").replaceAll(".ts'", ".mjs'");
await writeFile('.artifacts/house-preview-module.mjs', source);
await import('../.artifacts/house-preview-module.mjs');
let now = performance.now();
const advance = (count = 1) => { for (let i = 0; i < count; i++) { now += 1000 / 60; frame(now); } };
const capture = async name => writeFile(`.artifacts/houses-${name}.png`, elements.get('game').toBuffer('image/png'));
advance();
await writeFile('.artifacts/houses-contact-sheet.png', elements.get('sheet').toBuffer('image/png'));
await writeFile('.artifacts/houses-closeup.png', elements.get('study').toBuffer('image/png'));
await capture('winter-desktop');
const feedback = [];
for (const state of ['normal', 'active', 'delivered']) {
  elements.get('state').value = state; elements.get('state').onchange();
  feedback.push(elements.get('study').toBuffer('image/png'));
}
assert.notDeepEqual(feedback[0], feedback[1], 'active receiver changes visible pixels');
assert.notDeepEqual(feedback[0], feedback[2], 'delivered windows and trim change visible pixels');
for (const [region, size, state, name] of [
  ['oceania', '1280,720', 'normal', 'oceania-desktop'], ['east-asia', '390,844', 'active', 'asia-phone'],
  ['south-west-asia', '1280,720', 'delivered', 'parapet-delivered'], ['west-central-africa', '568,320', 'normal', 'africa-landscape'],
  ['central-north-europe', '1280,720', 'delivered', 'europe-delivered'], ['central-america-caribbean', '390,844', 'normal', 'caribbean-phone'],
]) {
  elements.get('region').value = region; elements.get('size').value = size; elements.get('state').value = state;
  elements.get('region').onchange(); advance(); await capture(name);
}
elements.get('pause').onclick(); advance();
const frozen = elements.get('game').toBuffer('image/png'); advance(10);
assert.deepEqual(elements.get('game').toBuffer('image/png'), frozen, 'paused study remains still');
elements.get('restart').onclick(); advance();
console.log('House review rendered: 24 styles, desktop/phone/landscape, receiver feedback, pause and restart.');
