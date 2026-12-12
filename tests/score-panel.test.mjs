import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../.artifacts/unit/src/config/leaderboards.mjs';
import { ScorePanel, scoresMarkup } from '../.artifacts/unit/src/score-panel.mjs';
import { carols } from '../.artifacts/unit/src/game/levels.mjs';
import { challengeFor, defaultSelection } from '../.artifacts/unit/src/game/arrangement.mjs';
import { Leaderboards } from '../.artifacts/unit/src/game/leaderboards.mjs';

test('score difficulty tabs filter songs, totals and World bests, retain view selection and discard stale rankings', async t => {
  class Element extends EventTarget {
    attributes = new Map(); hidden = false; open = false; innerHTML = ''; textContent = ''; value = ''; style = {};
    getAttribute(name) { return this.attributes.get(name); }
    setAttribute(name, value) { this.attributes.set(name, value); }
    showModal() { this.open = true; }
    close() { this.open = false; }
    focus() { document.activeElement = this; }
  }
  const elements = new Map();
  for (const match of scoresMarkup.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)) {
    const element = new Element();
    for (const attribute of match[0].matchAll(/([\w-]+)="([^"]*)"/g)) element.setAttribute(attribute[1], attribute[2]);
    elements.set(match[1], element);
  }
  for (const id of ['personal-summary', 'result-personal']) elements.set(id, new Element());
  const saved = new Map();
  const previous = { document: globalThis.document, window: globalThis.window, key: config.gameKey };
  globalThis.document = { getElementById: id => elements.get(id) };
  globalThis.window = { localStorage: { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) } };
  config.gameKey = 'test';
  t.after(() => { config.gameKey = previous.key; Object.assign(globalThis, { document: previous.document, window: previous.window }); });
  const requests = [];
  t.mock.method(Leaderboards.prototype, 'top', key => new Promise(resolve => requests.push({ key, resolve })));
  const world = { easy: 1000, normal: 300, hard: 2000, expert: 4000 };
  const panel = new ScorePanel(carols, () => {}, false, difficulty => ({ best: world[difficulty], persistent: true }));
  const song = carols[0], normal = challengeFor(song, defaultSelection(song), 'normal');
  for (const [difficulty, score] of [['normal', 100], ['easy', 200], ['expert', 400]]) {
    panel.personal.record(challengeFor(song, defaultSelection(song), difficulty).key, score);
  }
  panel.personal.record(challengeFor(song, { lead: false, tracks: [3] }, 'easy').key, 9999);
  panel.refresh(song.id, normal); panel.open();
  const click = id => elements.get(id).dispatchEvent(new Event('click'));
  const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
  const rowCount = () => (elements.get('personal-rows').innerHTML.match(/<tr>/g) ?? []).length;
  assert.equal(rowCount(), carols.length);
  assert.match(elements.get('personal-total').textContent, /^Normal · 100 combined magic · 1 songs/);
  const gameSummary = elements.get('personal-summary').textContent;
  click('scores-difficulty-easy');
  assert.equal(elements.get('scores-difficulty-easy').getAttribute('aria-selected'), 'true');
  assert.equal(elements.get('scores-difficulty-normal').tabIndex, -1);
  assert.equal(rowCount(), carols.length);
  assert.match(elements.get('personal-total').textContent, /^Easy · 200 combined magic/);
  assert.match(elements.get('world-personal-best').textContent, /Easy: 1,000 magic/);
  assert.match(elements.get('personal-rows').innerHTML, /<td>200<\/td>/);
  assert.doesNotMatch(elements.get('personal-rows').innerHTML, /<td>100<\/td>|9,999/);
  assert.equal(elements.get('personal-summary').textContent, gameSummary, 'browsing scores does not change the game summary');
  click('online-tab');
  assert.equal(requests[0].key, challengeFor(song, defaultSelection(song), 'easy').key);
  click('scores-difficulty-expert');
  assert.equal(requests[1].key, challengeFor(song, defaultSelection(song), 'expert').key);
  requests[1].resolve([{ rank: 1, name: 'Expert flyer', score: 444 }]); await flush();
  requests[0].resolve([{ rank: 1, name: 'Easy flyer', score: 222 }]); await flush();
  assert.match(elements.get('leaderboard-rows').innerHTML, /Expert flyer/);
  assert.doesNotMatch(elements.get('leaderboard-rows').innerHTML, /Easy flyer/);
  click('personal-tab');
  assert.match(elements.get('personal-total').textContent, /^Expert · 400 combined magic/);
  assert.match(elements.get('world-personal-best').textContent, /Expert: 4,000 magic/);
  const key = new Event('keydown', { cancelable: true }); Object.assign(key, { key: 'ArrowRight' });
  elements.get('scores-difficulty-expert').dispatchEvent(key);
  assert.equal(document.activeElement, elements.get('scores-difficulty-easy'));
  assert.equal(elements.get('scores-difficulty-easy').getAttribute('aria-selected'), 'true');
  assert(key.defaultPrevented);
  assert.equal(elements.get('difficulty-scores').getAttribute('aria-labelledby'), 'scores-difficulty-easy');
  assert.equal(saved.get('xmas-slay:difficulty:v1'), undefined, 'score tabs do not change the saved play difficulty');
});
