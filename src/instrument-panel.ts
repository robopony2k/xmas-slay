import { arrangeSong, sourceNotes, trackLabel, DEFAULT_SELECTION, InstrumentPreferences, type InstrumentSelection } from "./game/arrangement";
import type { Carol } from "./game/levels";
import { browserStorage } from "./game/personal-scores";
import { SongReview, songReviewMarkup } from "./song-review";
import { AudioPreferences, type AudioMix } from "./game/audio-mix";

export function instrumentsMarkup(songs: readonly Carol[]): string {
  const count = Math.max(...songs.map(song => song.backing.performance!.tracks.length));
  return `<dialog id="instruments-dialog" class="instruments-dialog" aria-labelledby="instruments-title">
    <span class="eyebrow">YOUR PART IN THE BAND</span><h2 id="instruments-title">Review song & choose instruments</h2>
    <label class="review-song-choice" for="instrument-song-select">Song <select id="instrument-song-select">${songs.map(song => `<option value="${song.id}">${song.title.replaceAll("&", "&amp;").replaceAll("<", "&lt;")}</option>`).join("")}</select></label>
    <p id="instrument-song"></p><p id="instrument-details" class="small-note"></p>
    <div class="instrument-workspace"><div class="instrument-sidebar">
    <fieldset class="instrument-options"><legend>You play</legend>
      <label class="instrument-option melody-option"><input id="instrument-lead" type="checkbox" /><span><strong>Arranged melody</strong><small>Follows the tune as it passes between instruments.</small></span></label>
      ${Array.from({ length: count }, (_, index) => `<label id="instrument-row-${index}" class="instrument-option"><input id="instrument-track-${index}" type="checkbox" /><span><strong id="instrument-name-${index}"></strong><small id="instrument-info-${index}"></small></span></label>`).join("")}
    </fieldset>
    <p class="small-note">Unchecked parts accompany you automatically. Simultaneous selected notes form one target; hit any member to play the group. Drums stay automatic.</p>
    <p id="instrument-preview" role="status" aria-live="polite"></p>
    </div>${songReviewMarkup()}</div>
    <div class="instrument-defaults"><button id="instruments-load-default" class="quiet-button">Load song default</button><button id="instruments-save-default" class="quiet-button">Save as song default</button><button id="instruments-export" class="quiet-button">Export all defaults</button></div>
    <p id="instrument-default-status" class="small-note" role="status" aria-live="polite">Defaults are saved in this browser. Export them to include in the game.</p>
    <div id="instrument-export-panel" hidden><label for="instrument-export-json" class="small-note">All song defaults — copy into src/config/instrument-defaults.json to ship these setups.</label><textarea id="instrument-export-json" readonly rows="5" spellcheck="false"></textarea></div>
    <p class="small-note">Developer setups keep local personal bests. Only the released default setup can submit online scores.</p>
    <div class="instrument-actions"><button id="instruments-default" class="text-button">Melody preset</button><button id="instruments-cancel" class="quiet-button">Cancel</button><button id="instruments-apply" class="primary-button">Use these parts</button></div>
  </dialog>`;
}

export class InstrumentPanel {
  private draft: InstrumentSelection = DEFAULT_SELECTION;
  private song!: Carol;
  private applying = false;
  private readonly count: number;
  private readonly preferences = new InstrumentPreferences(browserStorage());
  private readonly review: SongReview;
  private readonly drafts = new Map<string, InstrumentSelection>();
  private $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

  constructor(private readonly songs: readonly Carol[], private readonly current: () => { song: Carol; selection: InstrumentSelection },
    private readonly apply: (selection: InstrumentSelection, song: Carol) => Promise<void>,
    getMix: () => AudioMix = () => new AudioPreferences(browserStorage()).load()) {
    this.count = Math.max(...songs.map(song => song.backing.performance!.tracks.length));
    this.review = new SongReview(getMix);
    this.$("instruments-button").addEventListener("click", () => this.open());
    this.$("instruments-cancel").addEventListener("click", () => { this.review.close(); this.$<HTMLDialogElement>("instruments-dialog").close(); });
    this.$("instruments-default").addEventListener("click", () => { this.draft = DEFAULT_SELECTION; this.fill(); });
    this.$("instrument-song-select").addEventListener("change", () => {
      this.drafts.set(this.song.id, this.draft);
      this.song = this.songs.find(song => song.id === this.$<HTMLSelectElement>("instrument-song-select").value)!;
      this.draft = this.drafts.get(this.song.id) ?? this.preferences.load(this.song);
      this.fill(true);
    });
    this.$("instruments-load-default").addEventListener("click", () => { this.draft = this.preferences.loadDefault(this.song); this.fill(); });
    this.$("instruments-save-default").addEventListener("click", () => {
      if (this.$<HTMLButtonElement>("instruments-save-default").disabled) return;
      const saved = this.preferences.saveDefault(this.song, this.draft);
      this.$("instrument-default-status").textContent = saved ? `${this.song.title}: default saved in this browser. Export all defaults to include it in the game.` : "Browser saving is unavailable. Use these parts for this visit; saved defaults were not changed.";
      if (!this.$("instrument-export-panel").hidden) this.exportDefaults();
    });
    this.$("instruments-export").addEventListener("click", () => this.exportDefaults());
    this.$("instrument-lead").addEventListener("change", () => this.read());
    for (let index = 0; index < this.count; index++) this.$(`instrument-track-${index}`).addEventListener("change", () => this.read());
    this.$("instruments-apply").addEventListener("click", () => void this.commit());
  }

  private open(): void {
    if (this.$<HTMLButtonElement>("instruments-button").disabled) return;
    const current = this.current(); this.song = current.song;
    this.draft = { lead: current.selection.lead, tracks: [...current.selection.tracks] };
    this.drafts.clear();
    this.$("instrument-export-panel").hidden = true;
    this.$("instrument-default-status").textContent = "Defaults are saved in this browser. Export them to include in the game.";
    this.fill(true); this.$<HTMLDialogElement>("instruments-dialog").showModal(); this.preview(true);
  }

  private fill(reset = false): void {
    this.$<HTMLSelectElement>("instrument-song-select").value = this.song.id;
    this.$("instrument-song").textContent = this.song.title;
    this.$("instrument-details").textContent = `${Math.round(this.song.bpm)} BPM · ${this.song.score.meterBeats}/${this.song.score.beatType} time · ${Math.round(this.song.duration)} seconds · ${this.song.score.sourceNotes} source notes`;
    const all = sourceNotes(this.song), tracks = this.song.backing.performance!.tracks;
    this.$<HTMLInputElement>("instrument-lead").checked = this.draft.lead;
    for (let index = 0; index < this.count; index++) {
      const track = tracks[index], row = this.$(`instrument-row-${index}`), input = this.$<HTMLInputElement>(`instrument-track-${index}`);
      row.hidden = !track; input.checked = !!track && this.draft.tracks.includes(track.id); input.disabled = !track || track.isDrum;
      if (!track) continue;
      this.$(`instrument-name-${index}`).textContent = trackLabel(track);
      const part = all.filter(note => note.track === track.id).sort((a, b) => a.midi - b.midi);
      const role = track.role === "chords" ? "Chord accompaniment" : track.role === "bass" ? "Bass" : track.role === "percussion" ? "Percussion" : "Melody / additional";
      this.$(`instrument-info-${index}`).textContent = `${part.length} notes · ${track.isDrum ? "Automatic rhythm" : `${part.length ? `${part[0].pitch}–${part[part.length - 1].pitch}` : "No notes"} · ${role}`}`;
    }
    this.preview(reset);
  }

  private read(): void {
    this.draft = { lead: this.$<HTMLInputElement>("instrument-lead").checked,
      tracks: this.song.backing.performance!.tracks.filter((_track, index) => {
        const input = this.$<HTMLInputElement>(`instrument-track-${index}`); return !input.disabled && input.checked;
      }).map(track => track.id) };
    this.preview();
  }

  private preview(reset = false): void {
    this.$<HTMLSelectElement>("instrument-song-select").disabled = this.applying;
    try {
      const level = arrangeSong(this.song, this.draft);
      this.$("instrument-preview").textContent = `${level.notes.length} targets · ${level.score.importedVoices} playable notes · ${level.score.automaticNotes} automatic`;
      this.$<HTMLButtonElement>("instruments-apply").disabled = this.applying;
      this.$<HTMLButtonElement>("instruments-save-default").disabled = this.applying;
      this.review.setLevel(level, reset);
    } catch (error) {
      this.$("instrument-preview").textContent = error instanceof Error ? error.message : "Choose playable parts.";
      this.$<HTMLButtonElement>("instruments-apply").disabled = true;
      this.$<HTMLButtonElement>("instruments-save-default").disabled = true;
      this.review.setLevel(null, reset);
    }
  }

  private exportDefaults(): void {
    this.$("instrument-export-panel").hidden = false;
    this.$<HTMLTextAreaElement>("instrument-export-json").value = JSON.stringify(this.preferences.exportDefaults(this.songs), null, 2) + "\n";
  }

  private async commit(): Promise<void> {
    if (this.applying || this.$<HTMLButtonElement>("instruments-apply").disabled) return;
    this.review.close();
    this.applying = true; this.preview();
    try { await this.apply(this.draft, this.song); this.$<HTMLDialogElement>("instruments-dialog").close(); }
    catch { this.$("instrument-preview").textContent = "The parts could not be applied. Please try again."; }
    finally { this.applying = false; this.$<HTMLButtonElement>("instruments-apply").disabled = false; }
  }
}
