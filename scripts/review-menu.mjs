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
const pending = new Map(), errors = [], leaderboardRequests = [];
ws.addEventListener('message', event => {
  const message = JSON.parse(event.data);
  if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails);
  if (message.method === 'Network.requestWillBeSent' && message.params.request.url.includes('api.lootlocker.io')) leaderboardRequests.push(message.params.request.url);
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
async function waitFor(expression, attempts) {
  for (let i = 0; i < attempts; i++) {
    if (await evaluate(expression)) return true;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  return false;
}
async function navigate(query = '') {
  await call('Page.navigate', { url: origin + query });
  for (let i = 0; i < 150; i++) {
    if (await evaluate('document.body.dataset.state === "ready"')) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw Error('App did not become ready');
}
await mkdir('.artifacts/menu-review', { recursive: true });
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
  if (['1366x768', '844x390', '568x320', '740x250'].includes(`${result.width}x${result.height}`)) {
    const image = await call('Page.captureScreenshot', { format: 'png' });
    await writeFile(`.artifacts/menu-review/${label}-${result.width}x${result.height}.png`, Buffer.from(image.data, 'base64'));
  }
}
try {
  await call('Page.enable'); await call('Page.bringToFront'); await call('Runtime.enable'); await call('Network.enable');
  await navigate();
  assert.equal(await evaluate('document.getElementById("instruments-dialog") === null'), true);
  for (const [width, height] of [[1366,768],[1024,600],[390,844],[768,1024],[844,390],[568,320],[280,320],[240,240]]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); await settle();
    assert.equal(await evaluate('document.getElementById("rotate-device").open'), height >= width);
    if (height >= width) {
      await inspect('rotate', 'rotate-device');
      assert.equal(await evaluate('document.querySelector("#rotate-device").contains(document.activeElement)'), true);
      continue;
    }
    await inspect('home', 'home-card');
    await click('single-open'); await inspect('song', 'intro'); await click('song-back');
    await click('home-scores');
    for (const difficulty of ['easy', 'normal', 'hard', 'expert']) {
      await click(`scores-difficulty-${difficulty}`);
      const state = await evaluate(`(() => ({
        rows: document.querySelectorAll('#personal-rows tr').length,
        selected: document.getElementById('scores-difficulty-${difficulty}').getAttribute('aria-selected'),
        best: document.getElementById('world-personal-best').textContent,
        inView: document.getElementById('scores-difficulty').getBoundingClientRect().bottom <= innerHeight,
      }))()`);
      assert.equal(state.rows, 9, 'one list of songs for the selected difficulty');
      assert.equal(state.selected, 'true'); assert(state.inView, `${width}x${height}: difficulty tabs remain in view`);
      assert(state.best.includes(difficulty[0].toUpperCase() + difficulty.slice(1)));
    }
    if (['1366x768', '844x390', '568x320'].includes(`${width}x${height}`)) {
      const image = await call('Page.captureScreenshot', { format: 'png' });
      await writeFile(`.artifacts/menu-review/scores-${width}x${height}.png`, Buffer.from(image.data, 'base64'));
    }
    await click('close-scores');
    await click('help-open');
    for (let page = 0; page < 4; page++) { await inspect(`help-${page + 1}`, 'help-card'); if (page < 3) await click('help-next'); }
    await click('help-back'); await click('menu-credits');
    for (const page of ['music', 'software', 'art']) { await click(`credits-${page}`); await inspect(`credits-${page}`, 'credits'); }
    await click('close-credits');
  }
  await call('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'landscapePrimary', angle: 90 } });
  await call('Emulation.setTouchEmulationEnabled', { enabled: true });
  await settle();
  await click('single-open'); await click('song-difficulty-normal');
  assert.equal(await evaluate('document.getElementById("song-fullscreen").hidden'), false);
  await evaluate('document.documentElement.requestFullscreen = async () => { throw Error("Test rejection"); }');
  await click('song-fullscreen');
  assert.match(await evaluate('document.getElementById("fullscreen-message").textContent'), /Couldn’t switch fullscreen/);
  await evaluate('delete document.documentElement.requestFullscreen');
  await click('song-fullscreen');
  assert(await waitFor('document.fullscreenElement === document.documentElement', 20));
  assert.equal(await evaluate('document.getElementById("song-fullscreen").textContent'), 'Exit fullscreen');
  await click('start');
  for (let i = 0; i < 50 && await evaluate('document.body.dataset.state') === 'starting'; i++) {
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.match(await evaluate('document.body.dataset.state'), /^(takeoff|travelling|playing)$/);
  assert(await waitFor('document.body.dataset.state === "playing"', 140));
  await evaluate('document.exitFullscreen()'); await settle();
  assert(await waitFor('document.body.dataset.state === "paused"', 20), 'exiting fullscreen pauses the flight');
  const fullscreenElapsed = await evaluate('document.getElementById("elapsed").textContent');
  await click('pause-audio');
  assert.equal(await evaluate('document.getElementById("audio-panel").hidden'), false);
  await click('audio-mute-player');
  assert.equal(await evaluate('document.getElementById("audio-mute-player").getAttribute("aria-pressed")'), 'true');
  await click('audio-mute-player'); await click('audio-close');
  assert.equal(await evaluate('document.activeElement.id'), 'pause-audio');
  assert.equal(await evaluate('document.getElementById("elapsed").textContent'), fullscreenElapsed);
  await click('pause-fullscreen');
  assert(await waitFor('document.getElementById("pause-fullscreen").textContent === "Exit fullscreen"', 20));
  await click('pause-fullscreen');
  assert(await waitFor('!document.fullscreenElement', 20));
  assert.equal(await evaluate('document.body.dataset.state'), 'paused');
  await click('resume');
  // Reach the first Jingle Bells phrase so screenshots include approaching notes.
  assert(await waitFor('Number(document.getElementById("elapsed").textContent.split(":")[1]) >= 19', 120));
  assert.equal(await evaluate('document.body.dataset.state'), 'playing');
  const inspectTouch = () => evaluate(`(() => {
    const pad = document.getElementById('touch-steering').getBoundingClientRect();
    const player = document.getElementById('song-player').getBoundingClientRect();
    const bar = document.querySelector('.song-progress').getBoundingClientRect();
    const hud = document.getElementById('hud').getBoundingClientRect();
    const field = document.getElementById('flight-field').getBoundingClientRect();
    const pause = document.getElementById('touch-pause').getBoundingClientRect();
    const visible = id => document.getElementById(id).getClientRects().length > 0;
    return { x: Math.round(pad.x + pad.width / 2), y: Math.round(pad.y + pad.height / 2),
      besideNotes: pad.right < field.left, abovePlayer: pad.bottom < player.top,
      fieldHeight: field.height, hudHeight: hud.height, playerHeight: player.height,
      padWidth: pad.width, barWidth: bar.width, pauseWidth: pause.width, pauseHeight: pause.height,
      quiet: ['elapsed', 'duration', 'mute', 'volume', 'audio-button', 'credits-button', 'deliveries', 'speed-bonus', 'scores-button'].every(id => !visible(id)) };
  })()`);
  for (const [width, height] of [[740,250],[568,320],[1024,768],[844,390]]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'landscapePrimary', angle: 90 } });
    await settle();
    const layout = await inspectTouch();
    assert(layout.besideNotes && layout.abovePlayer && layout.padWidth === 68 && layout.fieldHeight >= height * .4, JSON.stringify(layout));
    assert(layout.hudHeight <= 44 && layout.playerHeight <= 24 && layout.barWidth > 100 && layout.quiet, JSON.stringify(layout));
    assert(layout.pauseWidth >= 44 && layout.pauseHeight >= 44, JSON.stringify(layout));
    const image = await call('Page.captureScreenshot', { format: 'png' });
    await writeFile(`.artifacts/menu-review/touch-${width}x${height}.png`, Buffer.from(image.data, 'base64'));
  }
  const { x, y } = await inspectTouch();
  await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  assert.equal(await evaluate('document.getElementById("touch-steering").dataset.active'), 'true');
  await call('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + 9, y: y - 20 }] });
  await evaluate('new Promise(resolve => setTimeout(resolve, 220))');
  assert.equal(await evaluate('parseFloat(document.getElementById("speed").textContent)'), 1);
  assert.equal(await evaluate('getComputedStyle(document.getElementById("touch-hint")).opacity'), '0');
  await call('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + 68, y: y - 20 }] });
  await evaluate('new Promise(resolve => setTimeout(resolve, 650))');
  assert(await evaluate('parseFloat(document.getElementById("speed").textContent) > 1.5'));
  await call('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  assert.equal(await evaluate('document.getElementById("touch-steering").hasAttribute("data-active")'), false);
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'portraitPrimary', angle: 0 } });
  await settle();
  assert.equal(await evaluate('document.body.dataset.state'), 'paused');
  assert.equal(await evaluate('document.getElementById("rotate-device").open'), true);
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  assert.equal(await evaluate('document.getElementById("rotate-device").open'), true);
  const elapsed = await evaluate('document.getElementById("elapsed").textContent');
  await click('resume'); assert.equal(await evaluate('document.body.dataset.state'), 'paused');
  await call('Emulation.setDeviceMetricsOverride', { width: 740, height: 250, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'landscapePrimary', angle: 90 } });
  await settle();
  assert.equal(await evaluate('document.body.dataset.state'), 'paused');
  assert.equal(await evaluate('document.getElementById("elapsed").textContent'), elapsed);
  await inspect('paused-touch', 'pause-card');
  await click('home-paused'); await click('world-open');
  assert.equal(await evaluate('document.getElementById("world-fullscreen").hidden'), false);
  await inspect('world-touch', 'world-map-card');
  await click('world-start');
  for (let i = 0; i < 50 && await evaluate('document.body.dataset.state') === 'starting'; i++) {
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.match(await evaluate('document.body.dataset.state'), /^(takeoff|travelling)$/);
  assert(await evaluate('document.getElementById("world-flight").getBoundingClientRect().height > 0'));
  await click('touch-pause'); await click('home-paused');
  await call('Emulation.setTouchEmulationEnabled', { enabled: false });
  await call('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
  await settle();
  assert.equal(await evaluate('document.body.dataset.page'), 'home');
  await click('home-scores');
  assert.match(await evaluate('document.getElementById("world-personal-best").textContent'), /Christmas Eve/);
  await click('close-scores');
  await click('single-open'); await click('song-difficulty-hard');
  assert.equal(await evaluate('document.getElementById("song-difficulty-hard").getAttribute("aria-pressed")'), 'true');
  await inspect('song-hard', 'intro'); await click('song-back');
  await click('world-open'); await inspect('world', 'world-map-card'); await click('world-back');
  await click('help-open'); await click('help-sound');
  await evaluate('new Promise(resolve => setTimeout(resolve, 1200))');
  assert.match(await evaluate('document.getElementById("help-audio-status").textContent'), /Sound on/);
  await click('help-next');
  assert.equal(await evaluate('document.getElementById("help-sound").getAttribute("aria-pressed")'), 'false');
  await click('help-back');
  const links = await evaluate('[...document.querySelectorAll("#credits a[href]")].map(a => a.href).filter(url => url.startsWith(location.origin))');
  for (const link of links) assert.equal((await fetch(link)).status, 200, link);
  await navigate('?dev=1');
  assert.equal(await evaluate('document.getElementById("instruments-dialog") !== null'), true);
  await click('developer-open');
  assert.equal(await evaluate('document.getElementById("instruments-dialog").open'), true);
  assert.deepEqual(errors, []);
  assert.deepEqual(leaderboardRequests, [], 'The offline release must not contact the leaderboard service');
  await writeFile('.artifacts/menu-review/report.json', JSON.stringify(report, null, 2));
  console.log(`${report.length} layout checks passed. Touch steering, rotation, audio, credits, world navigation and developer tools verified.`);
} finally { await call('Page.close'); ws.close(); }
