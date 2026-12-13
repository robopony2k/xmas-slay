import { browserStorage, validScore } from "./personal-scores";
import { defaultChallenge } from "./arrangement";
import { carols } from "./levels";
import { leaderboardItems } from "./leaderboard-response";

export const periods = ["today", "week", "month", "year", "all-time"] as const;
export type Period = typeof periods[number];
export const periodLabels: Record<Period, string> = { today: "Today", week: "This week", month: "This month", year: "This year", "all-time": "All time" };
export type LeaderboardConfig = { gameKey: string; gameVersion: string; developmentMode: boolean; boardPrefix: string };
export type LeaderboardEntry = { rank: number; score: number; name: string };
export type CompletedRun = { readonly levelId: string; readonly score: number; readonly completedAt: number; readonly submitted: Set<Period> };

/** Calendar periods match the setup script's UTC resets, with Monday-start weeks. */
export function periodStamp(period: Period, time: number): string {
  const date = new Date(time);
  if (period === "all-time") return "all-time";
  if (period === "year") return String(date.getUTCFullYear());
  if (period === "month") return date.toISOString().slice(0, 7);
  if (period === "week") date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  return date.toISOString().slice(0, 10);
}

export function boardKey(config: LeaderboardConfig, levelId: string, period: Period): string {
  // LootLocker accepts only a-z, digits, underscores and periods. Keep the
  // existing local challenge IDs intact; encode only the hosted board key.
  const key = `${config.boardPrefix}-${levelId}-${period}`.replaceAll("-", "_");
  if (!/^[a-z0-9_.]+$/.test(key)) throw new Error("Leaderboard keys require lowercase letters, digits, underscores or periods.");
  return key;
}

class ApiError extends Error {
  constructor(readonly status: number) { super(status === 429 ? "The leaderboard is busy. Please try again shortly."
    : status === 404 ? "This setup's online leaderboard hasn't been created yet." : "Could not reach the leaderboard. Please try again."); }
}

export class Leaderboards {
  private session: Promise<string> | null = null;
  private guestId: string | null = null;
  private readonly identityKey: string;
  constructor(readonly config: LeaderboardConfig, private readonly request: typeof fetch = fetch,
    private readonly storage = browserStorage(), private readonly now = Date.now) {
    // Native browser fetch requires the Window receiver. Calling an unbound
    // copy as this.request otherwise binds it to Leaderboards and throws
    // "Illegal invocation" before any network request leaves the browser.
    this.request = request.bind(globalThis);
    this.identityKey = `xmas-slay:guest:${config.gameKey}:${config.developmentMode}`;
    try { this.guestId = storage?.getItem(this.identityKey) ?? null; } catch { /* Session-only identity. */ }
  }
  get configured(): boolean { return this.config.gameKey.trim().length > 0; }

  private async json(path: string, method: string, body?: unknown, token?: string): Promise<any> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await this.request(`https://api.lootlocker.io/game${path}`, {
        method, signal: controller.signal,
        headers: { "Content-Type": "application/json", "LL-Version": "2021-03-01", ...(token ? { "x-session-token": token } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      if (!response.ok) throw new ApiError(response.status);
      const result = await response.json();
      if (result.success === false) throw new ApiError(400);
      return result;
    } finally { clearTimeout(timeout); }
  }

  private login(): Promise<string> {
    if (!this.configured) return Promise.reject(new Error("Online scores aren't connected yet. Your personal bests still save on this device."));
    if (!this.session) this.session = this.json("/v2/session/guest", "POST", {
      game_key: this.config.gameKey, game_version: this.config.gameVersion,
      development_mode: this.config.developmentMode,
      ...(this.guestId ? { player_identifier: this.guestId } : {}),
    }).then(result => {
      if (typeof result.session_token !== "string" || typeof result.player_identifier !== "string") throw new Error("The leaderboard returned an invalid session.");
      this.guestId = result.player_identifier;
      try { this.storage?.setItem(this.identityKey, this.guestId!); } catch { /* Retain it in memory. */ }
      return result.session_token as string;
    }).catch(error => { this.session = null; throw error; });
    return this.session;
  }

  private async authenticated(path: string, method: string, body?: unknown): Promise<any> {
    const token = await this.login();
    try { return await this.json(path, method, body, token); }
    catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) throw error;
      this.session = null;
      return this.json(path, method, body, await this.login());
    }
  }

  async top(levelId: string, period: Period): Promise<LeaderboardEntry[]> {
    const result = await this.authenticated(`/leaderboards/${encodeURIComponent(boardKey(this.config, levelId, period))}/list?count=10`, "GET");
    return leaderboardItems(result).slice(0, 10).filter((item: any) => validScore(item.score) && Number.isSafeInteger(item.rank) && item.rank > 0)
      .map((item: any) => ({ rank: item.rank, score: item.score, name: typeof item.player?.name === "string" && item.player.name.trim() ? item.player.name.slice(0, 100) : "Guest flyer" }));
  }

  async submit(run: CompletedRun, name: string): Promise<{ failed: number; expired: number }> {
    const { levelId, score, completedAt } = run; // Lock the completed challenge before any asynchronous work.
    if (!defaultChallenge(carols, levelId)) throw new Error("Developer setup — local score only. Play the released default to submit.");
    name = name.trim();
    if (!name || name.length > 24 || /[\u0000-\u001f\u007f]/.test(name)) throw new Error("Choose a display name of 1–24 characters.");
    if (!validScore(score)) throw new Error("This run has no valid score to submit.");
    await this.authenticated("/player/name", "PATCH", { name });
    let failed = 0, expired = 0;
    // Only the completed run is submitted, never a stored personal best. Retrying
    // writes only missing boards; max-score boards make ambiguous network retries safe.
    for (const period of periods) {
      if (run.submitted.has(period)) continue;
      if (periodStamp(period, completedAt) !== periodStamp(period, this.now())) { expired++; continue; }
      try {
        await this.authenticated(`/leaderboards/${encodeURIComponent(boardKey(this.config, levelId, period))}/submit`, "POST", { score });
        run.submitted.add(period);
      } catch { failed++; }
    }
    return { failed, expired };
  }
}
