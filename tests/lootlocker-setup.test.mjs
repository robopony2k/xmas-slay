import test from 'node:test';
import assert from 'node:assert/strict';
import { provision } from '../scripts/setup-lootlocker.mjs';
import { leaderboardItems } from '../src/game/leaderboard-response.ts';
import { readFile } from 'node:fs/promises';

// Captured from the live development Game API after creating the first board.
const emptyLeaderboard = JSON.parse(await readFile(new URL('./fixtures/lootlocker-empty-leaderboard.json', import.meta.url), 'utf8'));

const config = { gameKey: 'game-key', gameVersion: '1.0.0.0', developmentMode: true, boardPrefix: 'test' };
const plan = ['today', 'all-time'].map(period => ({ period,
  request: { name: period, key: `test_song_${period.replaceAll('-', '_')}`, type: 'player', direction_method: 'descending',
    enable_game_api_writes: true, overwrite_score_on_submit: false, has_metadata: false },
  reset: period === 'today' ? { cron: '0 0 * * *' } : null,
}));
function api() {
  const boards = new Map(), schedules = new Map(), writes = [], calls = [];
  let matches = true, breakSchedule = false, pageSize = 100, listError = null;
  const response = (body, status = 200) => new Response(JSON.stringify(body), { status });
  const request = async (url, options) => {
    const parsed = new URL(url), path = parsed.pathname, body = options.body && JSON.parse(options.body);
    calls.push({ path, method: options.method });
    if (path === '/game/v2/session/guest') return response({ session_token: 'guest-token' });
    if (path === '/server/session') {
      assert.equal(options.headers['x-server-key'], 'server-key'); return response({ token: 'server-token' });
    }
    if (path === '/server/player/info/token') return response({ player_info_list: matches ? [{ token: 'guest-token' }] : [], failed_tokens: matches ? [] : ['guest-token'] });
    if (path.startsWith('/server/')) assert.equal(options.headers['x-auth-token'], 'server-token');
    if (path === '/server/leaderboards' && options.method === 'GET') {
      if (listError) return response({ error: listError }, 400);
      const after = Number(parsed.searchParams.get('after') ?? 0);
      const items = [...boards.values()].filter(board => board.id > after).sort((a, b) => a.id - b.id).slice(0, pageSize);
      return response({ items, pagination: { total: boards.size, next_cursor: items.at(-1)?.id ?? 0 } });
    }
    if (path === '/server/leaderboards' && options.method === 'POST') {
      if (!/^[a-z0-9_.]+$/.test(body.key)) return response({ error: 'decode error: invalid character in key name: -, only characters a-z, 0-9, underscores and periods are allowed' }, 400);
      writes.push(path); const board = { ...body, id: boards.size + 1 }; boards.set(body.key, board); return response(board);
    }
    const schedule = /^\/server\/leaderboards\/(\d+)\/schedule$/.exec(path);
    if (schedule) {
      if (options.method === 'POST') {
        writes.push(path);
        if (breakSchedule) { breakSchedule = false; return response({}, 503); }
        schedules.set(schedule[1], body); return response({ next_run: '2026-12-14T00:00:00Z' });
      }
      return schedules.has(schedule[1]) ? response(schedules.get(schedule[1])) : response({}, 404);
    }
    if (path.startsWith('/server/leaderboards/')) {
      const identifier = decodeURIComponent(path.slice('/server/leaderboards/'.length));
      // Reproduce the reported 400 for lookups by key. IDs are the supported
      // path this setup workflow uses after discovery through the list API.
      if (!/^\d+$/.test(identifier)) return response({ error: 'invalid leaderboard identifier' }, 400);
      const board = [...boards.values()].find(board => String(board.id) === identifier);
      return board ? response({ leaderboard: { ...board, schedule: schedules.get(identifier) ?? null } }) : response({}, 404);
    }
    if (path.startsWith('/game/leaderboards/')) {
      assert.equal(options.headers['x-session-token'], 'guest-token'); return response(emptyLeaderboard);
    }
    throw Error(`Unexpected call: ${path}`);
  };
  return { request, boards, schedules, writes, calls,
    mismatch: () => { matches = false; }, interrupt: () => { breakSchedule = true; },
    paginate: () => { pageSize = 1; }, failList: detail => { listError = detail; } };
}

test('setup creates matching boards and reset schedules once, then verifies without duplicate writes', async () => {
  const fake = api();
  const first = await provision(config, plan, 'server-key', { request: fake.request, log() {} });
  assert.deepEqual(first, { created: 2, existing: 0, schedulesCreated: 1, verified: 2 });
  assert.equal(fake.schedules.has('2'), false, 'all-time never resets');
  const writes = fake.writes.length;
  const second = await provision(config, plan, 'server-key', { request: fake.request, log() {} });
  assert.deepEqual(second, { created: 0, existing: 2, schedulesCreated: 0, verified: 2 });
  assert.equal(fake.writes.length, writes);
  assert(fake.calls.filter(call => /^\/server\/leaderboards\//.test(call.path)).every(call => /^\/server\/leaderboards\/\d+(?:\/schedule)?$/.test(call.path)), 'server detail lookups use discovered IDs, never missing keys');
});

test('setup rejects wrong environment before board creation and preserves conflicting boards', async () => {
  const fake = api(); fake.mismatch();
  await assert.rejects(provision(config, plan, 'server-key', { request: fake.request }), /does not match/);
  assert.equal(fake.writes.length, 0);
  const conflict = api(); conflict.boards.set(plan[0].request.key, { ...plan[0].request, id: 1, overwrite_score_on_submit: true });
  await assert.rejects(provision(config, plan, 'server-key', { request: conflict.request }), /settings differ/);
  assert.equal(conflict.writes.length, 0);
});

test('setup resumes an interrupted schedule without recreating the board', async () => {
  const fake = api(); fake.interrupt();
  await assert.rejects(provision(config, plan, 'server-key', { request: fake.request }), /HTTP 503/);
  assert.equal(fake.boards.size, 1);
  const result = await provision(config, plan, 'server-key', { request: fake.request, log() {} });
  assert.equal(result.existing, 1); assert.equal(result.created, 1); assert.equal(result.verified, 2);
});

test('setup scans every list page before deciding a board is missing', async () => {
  const fake = api(); fake.paginate();
  fake.boards.set('unrelated', { key: 'unrelated', id: 1 });
  fake.boards.set(plan[0].request.key, { ...plan[0].request, id: 2 });
  fake.boards.set(plan[1].request.key, { ...plan[1].request, id: 3 });
  const result = await provision(config, plan, 'server-key', { request: fake.request, log() {} });
  assert.equal(result.created, 0); assert.equal(result.existing, 2);
  assert.equal(fake.calls.filter(call => call.path === '/server/leaderboards' && call.method === 'GET').length, 3);
});

test('other 400 responses remain failures and API error details redact credentials', async () => {
  const fake = api(); fake.failList('Invalid count; server-key guest-token server-token game-key');
  await assert.rejects(provision(config, plan, 'server-key', { request: fake.request }), error => {
    assert.match(error.message, /HTTP 400.*Invalid count/);
    assert.doesNotMatch(error.message, /server-key|guest-token|server-token|game-key/);
    return true;
  });
  assert.equal(fake.writes.length, 0);
});

test('invalid hosted keys are rejected locally before authentication or creation', async () => {
  for (const key of ['test-song-today', 'test_Song_today', 'test_song/today', 'test_song today']) {
    const fake = api();
    const invalid = [{ ...plan[0], request: { ...plan[0].request, key } }];
    await assert.rejects(provision(config, invalid, 'server-key', { request: fake.request }), /Invalid LootLocker board key/);
    assert.equal(fake.calls.length, 0);
  }
});

test('empty ranked-board responses match the captured API payload; malformed lists still fail', () => {
  assert.deepEqual(leaderboardItems(emptyLeaderboard), []);
  assert.deepEqual(leaderboardItems({ items: [] }), []);
  const rows = [{ rank: 1, score: 100, player: { name: 'Flyer' } }];
  assert.equal(leaderboardItems({ items: rows, pagination: { total: 1 } }), rows);
  for (const invalid of [null, {}, { items: null }, { items: null, pagination: { total: 1 } },
    { items: null, pagination: { total: '0' } }, { items: 'invalid', pagination: { total: 0 } }]) {
    assert.throws(() => leaderboardItems(invalid), /invalid list/);
  }
});
