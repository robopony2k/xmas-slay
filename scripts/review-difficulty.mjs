// Production UI regression: start vite preview on 4173 and a disposable headless
// Chrome with --remote-debugging-port=9334, then run this script.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
const origin = 'http://127.0.0.1:4173/xmas-slay/';
const debugOrigin = process.env.REVIEW_DEBUG_ORIGIN ?? 'http://127.0.0.1:9334';
const target = await (await fetch(`${debugOrigin}/json/new?about:blank`, { method: 'PUT' })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }));
let sequence = 0;
const pending = new Map(), errors = [];
ws.addEventListener('message', event => {
  const message = JSON.parse(event.data);
  if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails);
  if (!message.id) return;
  const { resolve, reject } = pending.get(message.id); pending.delete(message.id);
  message.error ? reject(message.error) : resolve(message.result);
});
const call = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++sequence; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async expression => {
  const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
};
const settle = () => evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
const click = async id => { await evaluate(`document.getElementById(${JSON.stringify(id)}).click()`); await settle(); };
async function navigate(query = '') {
  await call('Page.navigate', { url: origin + query });
  for (let i = 0; i < 150; i++) {
    if (await evaluate('document.body.dataset.state === "ready"')) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw Error('App did not become ready');
}
await mkdir('.artifacts/difficulty-review', { recursive: true });
const report = [];
async function inspect(label, id) {
  const result = await evaluate(`(() => {
    const card = document.getElementById(${JSON.stringify(id)}), r = card.getBoundingClientRect();
    const visible = el => el.getClientRects().length > 0;
    const outside = [...card.querySelectorAll('*')].filter(visible).filter(el => {
      const b = el.getBoundingClientRect();
      return b.width && b.height && (b.left < r.left - 1 || b.right > r.right + 1 || b.top < r.top - 1 || b.bottom > r.bottom + 1);
    }).map(el => el.id || el.tagName);
    const blocked = [...card.querySelectorAll('button:not(:disabled), select')].filter(visible).filter(el => {
      const b = el.getBoundingClientRect(), hit = document.elementFromPoint(b.x+b.width/2, b.y+b.height/2);
      return hit !== el && !el.contains(hit);
    }).map(el => el.id);
    return { label: ${JSON.stringify(label)}, width: innerWidth, height: innerHeight,
      fits: r.left >= -1 && r.top >= -1 && r.right <= innerWidth+1 && r.bottom <= innerHeight+1,
      outside, blocked, scroll: document.getElementById('overlay').scrollTop, scale: card.style.transform };
  })()`);
  report.push(result);
  assert(result.fits, JSON.stringify(result)); assert.deepEqual(result.outside, [], JSON.stringify(result));
  assert.deepEqual(result.blocked, [], JSON.stringify(result)); assert.equal(result.scroll, 0);
  if (['1366x768', '390x844', '568x320'].includes(`${result.width}x${result.height}`)) {
    const image = await call('Page.captureScreenshot', { format: 'png' });
    await writeFile(`.artifacts/difficulty-review/${label}-${result.width}x${result.height}.png`, Buffer.from(image.data, 'base64'));
  }
}

async function waitState(state) {
  for (let i = 0; i < 100; i++) {
    if (await evaluate(`document.body.dataset.state === ${JSON.stringify(state)}`)) return;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw Error(`App did not enter ${state}`);
}
async function choose(id) {
  await click(`song-difficulty-${id}`);
  await waitState('ready'); await settle();
}
try {
  await call('Page.enable'); await call('Runtime.enable');
  await navigate();
  const rates = { easy: .8, normal: 1, hard: 1.25, expert: 1.5 };
  for (const [width, height] of [[1366,768],[390,844],[568,320],[320,480]]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await click('single-open');
    for (const id of ['easy','normal','hard','expert']) {
      await choose(id);
      await inspect(`song-${id}`, 'intro');
      assert.equal(await evaluate('localStorage.getItem("xmas-slay:difficulty:v1")'), id);
      await click('start'); await waitState('takeoff'); await settle();
      assert.equal(await evaluate('document.getElementById("song-difficulty-" + localStorage.getItem("xmas-slay:difficulty:v1")).disabled'), true);
      assert.equal(await evaluate('document.getElementById("speed").textContent'), rates[id].toFixed(2) + '\u00d7');
      await click('pause'); await click('home-paused'); await click('world-open'); await waitState('ready');
      assert.equal(await evaluate(`document.getElementById('world-difficulty-${id}').getAttribute('aria-pressed')`), 'true');
      await inspect(`world-${id}`, 'world-map-card');
      await click('world-start'); await waitState('takeoff'); await settle();
      assert.equal(await evaluate('document.getElementById("world-difficulty-" + localStorage.getItem("xmas-slay:difficulty:v1")).disabled'), true);
      assert.equal(await evaluate('document.getElementById("speed").textContent'), rates[id].toFixed(2) + '\u00d7');
      await click('pause'); await click('home-paused'); await click('single-open');
    }
    await click('song-back');
  }
  await navigate();
  assert.equal(await evaluate('document.getElementById("song-difficulty-expert").getAttribute("aria-pressed")'), 'true');
  assert.equal(await evaluate('document.getElementById("world-difficulty-expert").getAttribute("aria-pressed")'), 'true');
  await click('home-scores'); await click('online-tab');
  assert.equal(await evaluate('document.getElementById("scores-difficulty-expert").getAttribute("aria-selected")'), 'true');
  assert.deepEqual(errors, []);
  await writeFile('.artifacts/difficulty-review/report.json', JSON.stringify(report, null, 2));
  console.log(`${report.length} difficulty layout checks passed; all modes start at cruise in carols and World, remain locked during runs, and survive reload.`);
} finally { await call('Page.close'); ws.close(); }
