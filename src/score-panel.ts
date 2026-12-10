import config from "./config/leaderboards.json";
import { PersonalScores, browserStorage } from "./game/personal-scores";
import { Leaderboards, periodLabels, periods, type CompletedRun, type Period } from "./game/leaderboards";
import { challengeFor, challengeFromKey, defaultSelection, type Challenge } from "./game/arrangement";
import type { Carol } from "./game/levels";

const escape = (value: string) => value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]!));
export const scoresMarkup = `
  <dialog id="scores-dialog" class="scores-dialog" aria-labelledby="scores-title">
    <button id="close-scores" class="quiet-button dialog-close" aria-label="Close scores">×</button>
    <span class="eyebrow">A LITTLE CHRISTMAS COMPETITION</span><h2 id="scores-title">Your Christmas magic</h2>
    <div class="score-tabs" aria-label="Score views"><button id="personal-tab" class="quiet-button" aria-pressed="true">Your scores</button><button id="online-tab" class="quiet-button" aria-pressed="false">Online top 10</button></div>
    <section id="personal-scores"><p id="personal-total" class="personal-total"></p><p id="save-status" class="small-note"></p>
      <table class="scores-table"><caption class="sr-only">Your best score for each song and instrument setup</caption><thead><tr><th scope="col">Carol / playable parts</th><th scope="col">Personal best</th></tr></thead><tbody id="personal-rows"></tbody></table>
    </section>
    <section id="online-scores" hidden>
      <div class="leaderboard-filters"><label>Carol<select id="leaderboard-song"></select></label><label>Period<select id="leaderboard-period"></select></label></div>
      <label class="setup-filter">Playable parts<select id="leaderboard-setup" aria-label="Leaderboard instrument setup"></select></label>
      <p class="small-note">Each instrument setup has separate rankings. Saved setups and your current selection appear here.</p>
      <p class="small-note">UTC calendar periods · Weeks begin Monday · One best score per player</p>
      <p id="leaderboard-message" role="status" aria-live="polite"></p>
      <table id="leaderboard-table" class="scores-table" hidden><caption class="sr-only">Top 10 scores for the selected carol and period</caption><thead><tr><th scope="col">Rank</th><th scope="col">Flyer</th><th scope="col">Score</th></tr></thead><tbody id="leaderboard-rows"></tbody></table>
      <button id="refresh-leaderboard" class="text-button">Refresh rankings</button>
      <div id="submit-run" class="submit-run" hidden><p id="submit-description"></p><label for="player-name">Public display name</label><input id="player-name" type="text" maxlength="24" autocomplete="nickname" placeholder="Santa's little helper" />
        <p class="small-note">Your name and score will be public on LootLocker. Guest identity stays in this browser; clearing site data loses access.</p>
        <button id="submit-score" class="primary-button">Submit this score</button><p id="submit-message" role="status" aria-live="polite"></p>
      </div>
      <p class="small-note">Community scores are submitted by players and are not verified.</p>
    </section>
  </dialog>`;

export class ScorePanel {
  readonly personal: PersonalScores;
  private readonly online = new Leaderboards(config);
  private run: CompletedRun | null = null;
  private selectedId: string;
  private query = 0;
  private submitting = false;
  private readonly challenges = new Map<string, Challenge>();
  private $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

  constructor(private readonly songs: readonly Carol[], private readonly onOpen: () => void) {
    for (const song of songs) this.challenges.set(song.id, challengeFor(song, defaultSelection(song)));
    this.personal = new PersonalScores([], browserStorage(), key => challengeFromKey(songs, key) !== null);
    this.selectedId = songs[0].id;
    this.$("leaderboard-song").innerHTML = songs.map(song => `<option value="${escape(song.id)}">${escape(song.title)}</option>`).join("");
    this.$("leaderboard-period").innerHTML = periods.map(period => `<option value="${period}">${periodLabels[period]}</option>`).join("");
    this.$<HTMLSelectElement>("leaderboard-period").value = "all-time";
    try { this.$<HTMLInputElement>("player-name").value = browserStorage()?.getItem("xmas-slay:display-name") ?? ""; } catch { /* Optional preference. */ }
    this.$("close-scores").addEventListener("click", () => this.$<HTMLDialogElement>("scores-dialog").close());
    this.$("scores-dialog").addEventListener("close", () => { ++this.query; });
    this.$("personal-tab").addEventListener("click", () => this.showTab(false));
    this.$("online-tab").addEventListener("click", () => this.showTab(true));
    this.$("leaderboard-song").addEventListener("change", () => { this.fillSetups(); void this.loadBoard(); });
    for (const id of ["leaderboard-setup", "leaderboard-period"]) this.$(id).addEventListener("change", () => void this.loadBoard());
    this.$("refresh-leaderboard").addEventListener("click", () => void this.loadBoard());
    this.$("submit-score").addEventListener("click", () => void this.submit());
  }

  open(online = false): void {
    this.onOpen();
    this.$<HTMLSelectElement>("leaderboard-song").value = this.selectedId;
    this.fillSetups();
    if (!this.$<HTMLDialogElement>("scores-dialog").open) this.$<HTMLDialogElement>("scores-dialog").showModal();
    this.showTab(online);
  }

  refresh(id = this.selectedId, challenge?: Challenge): void {
    this.selectedId = id;
    if (challenge) this.challenges.set(id, challenge);
    const current = this.challenges.get(id)!;
    const best = this.personal.best(current.key);
    this.$("personal-summary").textContent = `This setup's best: ${best === null ? "—" : best.toLocaleString()} · Total: ${this.personal.total.toLocaleString()}`;
    this.$("personal-total").textContent = `${this.personal.total.toLocaleString()} combined magic · ${this.personal.completed} instrument setups completed`;
    this.$("save-status").textContent = this.personal.persistent
      ? "Sum of your best scores across separate instrument setups. Saved in this browser."
      : "Browser saving is unavailable. Your scores will last for this visit only.";
    const rows = new Map([...this.challenges.values()].map(item => [item.key, item]));
    for (const [key] of this.personal.entries) { const item = challengeFromKey(this.songs, key); if (item) rows.set(key, item); }
    this.$("personal-rows").innerHTML = [...rows.values()].map(item => `<tr><th scope="row">${escape(this.songs.find(song => song.id === item.songId)!.title)}<small>${escape(item.label)}</small></th><td>${this.personal.best(item.key)?.toLocaleString() ?? "—"}</td></tr>`).join("");
  }

  complete(levelId: string, score: number): void {
    const challenge = challengeFromKey(this.songs, levelId);
    if (!challenge) throw new Error("This run has no valid instrument setup.");
    const improved = this.personal.record(levelId, score);
    this.run = { levelId, score, completedAt: Date.now(), submitted: new Set() };
    this.refresh(challenge.songId, challenge);
    this.$("result-personal").textContent = `${improved ? "New personal best! " : "Personal best: "}${this.personal.best(levelId)!.toLocaleString()} · Combined total: ${this.personal.total.toLocaleString()}${this.personal.persistent ? "" : " (this visit only)"}`;
    this.$("submit-message").textContent = "";
  }

  clearRun(): void { this.run = null; this.$("submit-run").hidden = true; }

  private showTab(online: boolean): void {
    ++this.query;
    this.$("personal-scores").hidden = online; this.$("online-scores").hidden = !online;
    this.$("personal-tab").setAttribute("aria-pressed", String(!online));
    this.$("online-tab").setAttribute("aria-pressed", String(online));
    this.$("submit-run").hidden = !this.run || !this.online.configured;
    if (this.run) {
      const challenge = challengeFromKey(this.songs, this.run.levelId)!;
      this.$("submit-description").textContent = `Share ${this.run.score.toLocaleString()} magic for ${this.songs.find(song => song.id === challenge.songId)!.title} · ${challenge.label}.`;
    }
    this.$<HTMLButtonElement>("submit-score").disabled = this.submitting || this.run?.submitted.size === periods.length;
    if (online) void this.loadBoard(); else this.refresh();
  }

  private async loadBoard(): Promise<void> {
    const query = ++this.query;
    this.$("leaderboard-table").hidden = true;
    this.$("leaderboard-rows").innerHTML = "";
    const refresh = this.$<HTMLButtonElement>("refresh-leaderboard");
    refresh.hidden = !this.online.configured;
    if (!this.online.configured) {
      this.$("leaderboard-message").textContent = "Online scores aren't connected yet. Your personal bests are available under Your scores."; return;
    }
    const key = this.$<HTMLSelectElement>("leaderboard-setup").value;
    const period = this.$<HTMLSelectElement>("leaderboard-period").value as Period;
    this.$("leaderboard-message").textContent = "Fetching the Christmas champions…";
    try {
      const challenge = challengeFromKey(this.songs, key);
      if (!challenge || challenge.songId !== this.$<HTMLSelectElement>("leaderboard-song").value) throw new Error("Choose an instrument setup.");
      const entries = await this.online.top(key, period);
      if (query !== this.query) return;
      this.$("leaderboard-message").textContent = entries.length ? "" : "No scores yet. Yours could be the first!";
      this.$("leaderboard-rows").innerHTML = entries.map(entry => `<tr><td>${entry.rank}</td><th scope="row">${escape(entry.name)}</th><td>${entry.score.toLocaleString()}</td></tr>`).join("");
      this.$("leaderboard-table").hidden = !entries.length;
    } catch (error) {
      if (query === this.query) this.$("leaderboard-message").textContent = error instanceof Error && /hasn't been created/.test(error.message)
        ? error.message : "Rankings couldn't load. Check your connection and try Refresh rankings. Your personal scores are safe.";
    }
  }

  private fillSetups(): void {
    const id = this.$<HTMLSelectElement>("leaderboard-song").value;
    const song = this.songs.find(song => song.id === id);
    if (!song) return;
    const items = new Map<string, Challenge>();
    const standard = challengeFor(song, defaultSelection(song)), current = this.challenges.get(id)!;
    items.set(standard.key, standard); items.set(current.key, current);
    for (const [key] of this.personal.entries) {
      const item = challengeFromKey(this.songs, key);
      if (item?.songId === id) items.set(key, item);
    }
    this.$("leaderboard-setup").innerHTML = [...items.values()].map(item => `<option value="${escape(item.key)}">${escape(item.label)}</option>`).join("");
    this.$<HTMLSelectElement>("leaderboard-setup").value = current.key;
  }

  private async submit(): Promise<void> {
    if (!this.run || this.submitting) return;
    const run = this.run;
    const button = this.$<HTMLButtonElement>("submit-score");
    const name = this.$<HTMLInputElement>("player-name").value.trim();
    this.submitting = true; button.disabled = true;
    this.$("submit-message").textContent = "Submitting your flight…";
    try {
      const result = await this.online.submit(run, name);
      try { browserStorage()?.setItem("xmas-slay:display-name", name); } catch { /* Optional preference. */ }
      if (this.run !== run) return;
      this.$("submit-message").textContent = result.failed ? `Saved to ${run.submitted.size} of 5 boards. Some submissions failed; retry to send the rest.`
        : result.expired ? "Score shared! Periods that ended since this flight were skipped."
        : "Score shared! Each board keeps your highest score for that period.";
      if (!this.$("online-scores").hidden) await this.loadBoard();
    } catch (error) {
      if (this.run === run) this.$("submit-message").textContent = error instanceof Error && !/fetch|network|abort/i.test(error.message)
        ? error.message : "Submission couldn't finish. Check your connection and try again.";
    } finally {
      this.submitting = false;
      button.disabled = this.run?.submitted.size === periods.length;
      button.textContent = run.submitted.size === periods.length ? "Score submitted" : "Submit this score";
    }
  }
}
