// Run without --apply for an offline preview. Server credentials stay in memory.
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { emitKeypressEvents } from 'node:readline';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { leaderboardItems } from '../src/game/leaderboard-response.ts';

class HttpError extends Error {
  constructor(status, path, detail = '') { super(`LootLocker returned HTTP ${status} for ${path}.${detail ? ` ${detail}` : ''}`); this.status = status; }
}

export function validatePlan(config, plan) {
  if (!plan.length || new Set(plan.map(item => item.request.key)).size !== plan.length) throw Error('Invalid or duplicate board definitions.');
  const prefix = config.boardPrefix.replaceAll('-', '_') + '_';
  const crons = { today: '0 0 * * *', week: '0 0 * * 1', month: '0 0 1 * *', year: '0 0 1 1 *', 'all-time': null };
  for (const item of plan) {
    const board = item.request;
    if (!/^[a-z0-9_.]+$/.test(board.key)) throw Error('Invalid LootLocker board key: only a-z, 0-9, underscores and periods are allowed. Regenerate the plan.');
    if (!board.key.startsWith(prefix) || board.type !== 'player' || board.direction_method !== 'descending'
      || board.enable_game_api_writes !== true || board.overwrite_score_on_submit !== false || board.has_metadata !== false
      || !Object.hasOwn(crons, item.period) || (item.reset?.cron ?? null) !== crons[item.period]) throw Error('Unexpected board definition. Regenerate the plan.');
  }
}

export async function provision(config, plan, serverKey, { request = fetch, log = console.log } = {}) {
  if (!config.gameKey || !serverKey?.trim()) throw Error('Both a configured Game API key and a Server API key are required.');
  validatePlan(config, plan);
  const secrets = [serverKey.trim(), config.gameKey];
  const json = async (path, method, body, headers = {}, missingOK = false) => {
    let response;
    try {
      response = await request(`https://api.lootlocker.io${path}`, {
        method, headers: { 'Content-Type': 'application/json', 'LL-Version': '2021-03-01', ...headers },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(20000),
      });
    } catch { throw Error(`Network request failed for ${path}. Rerun the command to resume.`); }
    if (response.status === 404 && missingOK) return null;
    let data;
    try { data = await response.json(); } catch {
      if (!response.ok) throw new HttpError(response.status, path);
      throw Error(`Invalid JSON returned for ${path}.`);
    }
    if (!response.ok) {
      let detail = [data.error, data.message, data.error?.message].find(value => typeof value === 'string') ?? '';
      for (const secret of secrets) if (secret) detail = detail.replaceAll(secret, '[redacted]');
      detail = detail.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 300);
      throw new HttpError(response.status, path, detail);
    }
    if (data.success === false) throw Error(`LootLocker rejected ${path}. Check the key and game configuration.`);
    return data;
  };
  const guest = await json('/game/v2/session/guest', 'POST', {
    game_key: config.gameKey, game_version: config.gameVersion, development_mode: config.developmentMode,
  });
  if (!guest.session_token) throw Error('Guest login returned no session. Enable Guest Login in LootLocker.');
  secrets.push(guest.session_token);
  const session = await json('/server/session', 'POST', {
    game_version: config.gameVersion, is_development: config.developmentMode,
  }, { 'x-server-key': serverKey.trim() });
  if (!session.token) throw Error('Server login returned no session.');
  secrets.push(session.token);
  const serverHeaders = { 'x-auth-token': session.token };
  const gameHeaders = { 'x-session-token': guest.session_token };
  // Prove the Server key can resolve this Game key's guest before creating boards.
  const lookup = await json('/server/player/info/token', 'POST', { tokens: [guest.session_token] }, serverHeaders);
  if (!lookup.player_info_list?.some(player => player.token === guest.session_token)
    || lookup.failed_tokens?.includes(guest.session_token)) throw Error('The Server API key does not match the configured game/environment. Nothing was created.');

  // Discover IDs through the paginated list. A missing key lookup can return
  // HTTP 400, so it cannot be used as an existence check before creation.
  const knownBoards = new Map(), cursors = new Set();
  let cursor = null;
  do {
    const page = await json(`/server/leaderboards?count=100${cursor === null ? '' : `&after=${encodeURIComponent(cursor)}`}`, 'GET', undefined, serverHeaders);
    const items = leaderboardItems(page);
    for (const board of items) {
      if (typeof board.key !== 'string' || !board.id) throw Error('LootLocker returned a board without a key or ID. Nothing was created.');
      knownBoards.set(board.key, board.id);
    }
    const next = page.pagination?.next_cursor;
    if (!items.length || (Number.isInteger(page.pagination?.total) && knownBoards.size >= page.pagination.total)
      || next === null || next === undefined || next === 0 || next === '0' || next === '') break;
    if (cursors.has(String(next))) throw Error('LootLocker repeated a board-list cursor. Nothing was created.');
    cursors.add(String(next)); cursor = next;
  } while (true);

  const counts = { created: 0, existing: 0, schedulesCreated: 0, verified: 0 };
  for (const item of plan) {
    let id = knownBoards.get(item.request.key);
    if (id) counts.existing++;
    else {
      const created = await json('/server/leaderboards', 'POST', item.request, serverHeaders);
      id = (created.leaderboard ?? created).id; counts.created++;
      if (!id) throw Error(`Board creation returned no ID for ${item.request.key}. Rerun setup to check its status.`);
      knownBoards.set(item.request.key, id);
    }
    const details = await json(`/server/leaderboards/${encodeURIComponent(id)}`, 'GET', undefined, serverHeaders);
    const board = details.leaderboard ?? details;
    if (!board.id || Object.entries(item.request).some(([key, value]) => key !== 'name' && board[key] !== value)) {
      throw Error(`Board settings differ for ${item.request.key}. Existing boards are never overwritten; review it in the console.`);
    }
    const schedulePath = `/server/leaderboards/${encodeURIComponent(board.id)}/schedule`;
    const schedule = Object.hasOwn(board, 'schedule') ? board.schedule
      : await json(schedulePath, 'GET', undefined, serverHeaders, true);
    if (item.reset) {
      if (schedule?.cron_expression && schedule.cron_expression !== item.reset.cron) {
        throw Error(`Reset schedule differs for ${item.request.key}. Review it in the console; no existing schedule was changed.`);
      }
      if (!schedule?.cron_expression) {
        await json(schedulePath, 'POST', { cron_expression: item.reset.cron }, serverHeaders);
        counts.schedulesCreated++;
        const verified = await json(schedulePath, 'GET', undefined, serverHeaders);
        if (verified.cron_expression !== item.reset.cron) throw Error(`Reset verification failed for ${item.request.key}.`);
      }
    } else if (schedule?.cron_expression) throw Error(`All-time board ${item.request.key} has a reset schedule. Review it in the console.`);
    const visible = await json(`/game/leaderboards/${encodeURIComponent(item.request.key)}/list?count=10`, 'GET', undefined, gameHeaders);
    leaderboardItems(visible);
    counts.verified++;
    if (counts.verified % 10 === 0 || counts.verified === plan.length) log(`Verified ${counts.verified}/${plan.length} boards.`);
  }
  return counts;
}

async function hiddenServerKey() {
  if (process.env.LOOTLOCKER_SERVER_KEY) return process.env.LOOTLOCKER_SERVER_KEY;
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw Error('Run in an interactive terminal to enter the Server API key privately.');
  process.stdout.write('Paste the matching development Server API key (hidden), then press Enter: ');
  emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true); process.stdin.resume();
  return new Promise((accept, reject) => {
    let value = '';
    const end = () => { process.stdin.off('keypress', onKey); process.stdin.setRawMode(false); process.stdin.pause(); process.stdout.write('\n'); };
    const onKey = (text, key = {}) => {
      if (key.ctrl && key.name === 'c') { end(); reject(Error('Setup cancelled.')); }
      else if (key.name === 'return' || key.name === 'enter') { end(); accept(value.trim()); }
      else if (key.name === 'backspace') value = value.slice(0, -1);
      else if (text && !key.ctrl && !key.meta && /^[\w-]+$/.test(text)) value += text;
    };
    process.stdin.on('keypress', onKey);
  });
}

async function main() {
  const args = process.argv.slice(2);
  if (args.some(arg => arg !== '--apply')) throw Error('Usage: node scripts/setup-lootlocker.mjs [--apply]');
  const generated = spawnSync(process.execPath, ['scripts/leaderboard-plan.mjs'], { stdio: 'inherit' });
  if (generated.error || generated.status !== 0) throw Error('Could not regenerate the current board definitions.');
  const config = JSON.parse(await readFile('src/config/leaderboards.json', 'utf8'));
  const plan = JSON.parse(await readFile('.artifacts/leaderboard-plan.json', 'utf8'));
  validatePlan(config, plan);
  console.log(`${plan.length} boards; ${plan.filter(item => item.reset).length} UTC reset schedules; developmentMode=${config.developmentMode}.`);
  if (!args.includes('--apply')) { console.log('Preview only. Run with --apply to create missing boards and schedules.'); return; }
  const counts = await provision(config, plan, await hiddenServerKey());
  console.log(`Finished: ${counts.created} created, ${counts.existing} already present, ${counts.schedulesCreated} schedules added, ${counts.verified} verified through the Game API.`);
  console.log('No scores were submitted. You can revoke the temporary Server API key in the LootLocker console.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
