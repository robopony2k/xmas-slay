import type { PlayableCarol } from "./game/arrangement";
import { reviewSong, reviewTime, reviewWindow } from "./game/song-review";
import { MelodyMap } from "./game/melody";
import { pitchStep } from "./game/types";
import { ReviewAudio } from "./game/review-audio";
import { normalizeMix, type AudioMix } from "./game/audio-mix";

export function songReviewMarkup(): string {
  return `<section class="song-review" aria-label="Full song difficulty review">
    <div class="review-heading"><h3>Whole-song review</h3><span class="small-note">No flight required</span></div>
    <div class="review-controls">
      <label>Flight speed <select id="review-speed"><option value="0.8">0.8×</option><option value="1" selected>1×</option><option value="1.5">1.5×</option><option value="2">2×</option></select></label>
      <label>Detail <select id="review-span"><option value="6">6 seconds</option><option value="12" selected>12 seconds</option><option value="24">24 seconds</option><option value="0">Full song</option></select></label>
      <label>Flag waits <select id="review-gap"><option value="1">1s+</option><option value="2">2s+</option><option value="3" selected>3s+</option><option value="5">5s+</option></select></label>
    </div>
    <div class="review-playback"><button id="review-play" class="quiet-button">Play selected parts</button><button id="review-stop" class="quiet-button">Stop</button><span id="review-audio-status" class="small-note" role="status" aria-live="polite">Only checked parts play. Accompaniment and drums are silent.</span></div>
    <p id="review-stats" class="review-stats" role="status" aria-live="polite"></p>
    <p class="small-note">Target density across the entire song. Click to inspect; shaded bands mark waits.</p>
    <div id="review-overview" class="review-overview"></div>
    <label class="review-position" for="review-position">Inspect song time <output id="review-position-label"></output></label>
    <input id="review-position" class="review-scrubber" type="range" min="0" max="1" step="0.1" value="0" />
    <div id="review-detail" class="review-detail"></div>
    <p class="small-note">Pitch height follows the flight chart. Each dot is a playable pitch; a vertical line groups simultaneous pitches into one target. Gold = double-point target. Tails show note length.</p>
    <div class="review-gap-heading"><strong id="review-gaps-label">Long waits</strong><button id="review-busiest" class="quiet-button">Inspect busiest section</button></div>
    <div id="review-gaps" class="review-gaps" aria-labelledby="review-gaps-label"></div>
    <p class="small-note">Waits measure time between target attacks, including the song intro and ending; they can include sustained notes. Speed changes the real-time statistics. Timeline labels use song time and exclude takeoff and return.</p>
  </section>`;
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const n = (value: number) => Number(value.toFixed(2));

export class SongReview {
  private level: PlayableCarol | null = null;
  private cursor = 0;
  private peakStart = 0;
  private readonly audio: ReviewAudio;
  private framePending = false;
  private lastFrame = -Infinity;

  constructor(getMix: () => AudioMix = () => normalizeMix()) {
    this.audio = new ReviewAudio(getMix);
    this.audio.addEventListener("change", () => {
      this.cursor = this.audio.time;
      this.refreshPlayback();
      if (this.audio.playing) this.animate();
    });
    $("review-play").addEventListener("click", () => {
      if (!this.level) return;
      if (this.audio.playing || this.audio.starting) { this.audio.pause(); this.render(); }
      else void this.audio.play();
    });
    $("review-stop").addEventListener("click", () => { this.audio.pause(); this.seek(0); });
    $("instruments-dialog").addEventListener("close", () => this.close());
    $("instruments-dialog").addEventListener("cancel", () => this.close());
    document.addEventListener("visibilitychange", () => { if (document.hidden) { this.audio.pause(); this.render(); } });
    window.addEventListener("blur", () => { this.audio.pause(); this.render(); });
    window.addEventListener("resize", () => { if ($<HTMLDialogElement>("instruments-dialog").open) this.render(); });
    for (const id of ["review-speed", "review-span", "review-gap"]) $(id).addEventListener("change", () => {
      this.audio.setRate(this.rate); this.cursor = this.audio.time; this.render();
    });
    $("review-position").addEventListener("input", () => this.seek(Number($<HTMLInputElement>("review-position").value)));
    $("review-overview").addEventListener("click", event => {
      if (!this.level) return;
      const rect = $("review-overview").getBoundingClientRect();
      this.seek((event.clientX - rect.left) / rect.width * this.level.duration);
    });
    $("review-gaps").addEventListener("click", event => {
      const button = (event.target as HTMLElement).closest<HTMLElement>("button[data-review-time]");
      if (button) this.seek(Number(button.dataset.reviewTime));
    });
    $("review-busiest").addEventListener("click", () => this.seek(this.peakStart + Math.min(5 * this.rate, this.level?.duration ?? 0) / 2));
    $("review-speed").setAttribute("aria-label", "Review flight speed");
    $<HTMLSelectElement>("review-speed").value = "1";
    $<HTMLSelectElement>("review-span").value = "12";
    $<HTMLSelectElement>("review-gap").value = "3";
  }

  private get rate(): number { return Number($<HTMLSelectElement>("review-speed").value); }

  setLevel(level: PlayableCarol | null, reset = false): void {
    const changed = this.level?.challenge.key !== level?.challenge.key;
    this.level = level;
    if (changed || reset) this.audio.setLevel(level, reset);
    this.cursor = this.audio.time;
    this.render();
  }

  close(): void { this.audio.close(); this.refreshPlayback(); }

  private seek(time: number): void {
    this.audio.seek(time); this.cursor = this.audio.time;
    this.render();
  }

  private refreshPlayback(): void {
    $<HTMLButtonElement>("review-play").disabled = !this.level;
    $("review-play").textContent = this.audio.starting ? "Cancel loading" : this.audio.playing ? "Pause preview" : "Play selected parts";
    $("review-play").setAttribute("aria-pressed", String(this.audio.playing));
    $<HTMLButtonElement>("review-stop").disabled = !this.level;
    const message = this.audio.message || (this.audio.starting ? "Loading selected instruments…" : "Only checked parts play. Accompaniment and drums are silent. Uses Master and Player notes volume.");
    if ($("review-audio-status").textContent !== message) $("review-audio-status").textContent = message;
  }

  private animate(): void {
    if (this.framePending) return;
    this.framePending = true;
    requestAnimationFrame(time => {
      this.framePending = false;
      this.audio.update();
      if (time - this.lastFrame >= 100 || !this.audio.playing) {
        this.lastFrame = time; this.cursor = this.audio.time; this.render();
      }
      if (this.audio.playing) this.animate();
    });
  }

  private render(): void {
    const level = this.level;
    this.refreshPlayback();
    for (const id of ["review-position", "review-speed", "review-span", "review-gap", "review-busiest"]) $<HTMLInputElement>(id).disabled = !level;
    if (!level) {
      $("review-stats").textContent = "Choose at least one playable part to review the song.";
      for (const id of ["review-overview", "review-detail", "review-gaps"]) $(id).innerHTML = "";
      $("review-position-label").textContent = "—";
      return;
    }
    const rate = this.rate, review = reviewSong(level.notes, level.duration, rate, Number($<HTMLSelectElement>("review-gap").value));
    this.peakStart = review.peakStart;
    this.cursor = Math.min(this.cursor, level.duration);
    const span = Number($<HTMLSelectElement>("review-span").value) || level.duration;
    const view = reviewWindow(level.duration, this.cursor, span);
    const stats = `${level.notes.length} targets · ${review.averageRate.toFixed(1)} targets/s average · ${review.peakRate.toFixed(1)}/s busiest 5s · ${review.minInterval.toFixed(2)}s closest targets · ${review.longestGap.toFixed(1)}s longest wait at ${rate}×`;
    if ($("review-stats").textContent !== stats) $("review-stats").textContent = stats;
    $<HTMLInputElement>("review-position").max = String(level.duration);
    $<HTMLInputElement>("review-position").value = String(this.cursor);
    $("review-position-label").textContent = `${reviewTime(this.cursor)} / ${reviewTime(level.duration)}`;
    $("review-position").setAttribute("aria-valuetext", `${reviewTime(this.cursor)} of ${reviewTime(level.duration)} song time`);
    const width = Math.max(280, $("review-overview").clientWidth || 900), height = 90, max = Math.max(1, ...review.density.map(bin => bin.count));
    const x = (time: number) => n(time / level.duration * width);
    const bands = review.gaps.map(gap => `<rect x="${x(gap.start)}" width="${x(gap.end - gap.start)}" y="0" height="${height}" class="review-wait"><title>${gap.kind}: ${gap.duration.toFixed(1)}s wait</title></rect>`).join("");
    $("review-overview").innerHTML = `<svg viewBox="0 0 ${width} 118" role="img" aria-label="Full song target density with long waits shaded">
      ${bands}${review.density.map(bin => `<rect x="${x(bin.start)}" y="${n(height - bin.count / max * 74)}" width="${Math.max(.5, x(bin.end - bin.start) - 1)}" height="${n(bin.count / max * 74)}" class="review-density"><title>${reviewTime(bin.start)}: ${bin.count} targets</title></rect>`).join("")}
      <rect x="${x(view.start)}" y="1" width="${x(view.end - view.start)}" height="88" class="review-window" />
      <path d="M${x(this.cursor)},0 V90" class="review-cursor" />
      ${[0, .25, .5, .75, 1].map(f => `<text x="${n(f * width)}" y="110" text-anchor="${f === 0 ? "start" : f === 1 ? "end" : "middle"}">${reviewTime(f * level.duration)}</text>`).join("")}</svg>`;
    this.renderDetail(level, view.start, view.end, review.gaps);
    $("review-gaps-label").textContent = `${review.gaps.length} waits ≥ ${Number($<HTMLSelectElement>("review-gap").value)}s at ${rate}×`;
    const gapMarkup = review.gaps.length ? [...review.gaps].sort((a, b) => b.duration - a.duration).map(gap =>
      `<button class="quiet-button review-gap-button" data-review-time="${(gap.start + gap.end) / 2}">${reviewTime(gap.start)}–${reviewTime(gap.end)} <b>${gap.duration.toFixed(1)}s</b> ${gap.kind === "intro" ? "intro" : gap.kind === "outro" ? "ending" : ""}</button>`).join("") : `<span class="small-note">No waits meet this threshold.</span>`;
    if ($("review-gaps").innerHTML !== gapMarkup) $("review-gaps").innerHTML = gapMarkup;
  }

  private renderDetail(level: PlayableCarol, start: number, end: number, gaps: ReturnType<typeof reviewSong>["gaps"]): void {
    const map = new MelodyMap(level.notes), width = Math.max(280, $("review-detail").clientWidth || 900), height = 240, left = 42, right = width - 12;
    const x = (time: number) => n(left + (time - start) / (end - start) * (right - left));
    const y = (pitch: string) => n(12 + map.heightForStep(pitchStep(pitch)) * (height - 35));
    const pitches = [...new Set(level.notes.flatMap(note => note.voices?.map(voice => voice.pitch) ?? [note.pitch]))].sort((a, b) => pitchStep(a) - pitchStep(b));
    const every = Math.max(1, Math.ceil(pitches.length / 9));
    const grid = pitches.filter((_, i) => i % every === 0).map(pitch => `<path d="M${left},${y(pitch)} H${right}" class="review-pitch-line" /><text x="35" y="${y(pitch) + 4}" text-anchor="end">${pitch}</text>`).join("");
    const targets = level.notes.filter(note => note.time <= end && note.time + Math.max(0, ...note.voices?.map(voice => voice.duration) ?? [0]) >= start).map(note => {
      const voices = note.voices ?? [{ pitch: note.pitch, duration: 0 }];
      const ys = voices.map(voice => y(voice.pitch));
      const inView = note.time >= start && note.time <= end;
      return `<g class="${note.kind === "accent" ? "review-gold" : "review-target"}"><title>${reviewTime(note.time)} · ${voices.map(voice => voice.pitch).join(", ")}</title>
        ${inView ? `<path d="M${x(note.time)},${Math.min(...ys)} V${Math.max(...ys)}" class="review-group" />` : ""}
        ${voices.map(voice => `<path d="M${x(Math.max(start, note.time))},${y(voice.pitch)} H${x(Math.min(end, note.time + voice.duration))}" class="review-tail" />${inView ? `<circle cx="${x(note.time)}" cy="${y(voice.pitch)}" r="3.2" />` : ""}`).join("")}</g>`;
    }).join("");
    const waits = gaps.filter(gap => gap.end > start && gap.start < end).map(gap => `<rect x="${x(Math.max(start, gap.start))}" y="0" width="${n(x(Math.min(end, gap.end)) - x(Math.max(start, gap.start)))}" height="216" class="review-wait" />`).join("");
    $("review-detail").innerHTML = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Playable pitch chart from ${reviewTime(start)} to ${reviewTime(end)}"><defs><clipPath id="review-chart-clip"><rect x="${left}" y="0" width="${right - left}" height="216" /></clipPath></defs>${grid}<g clip-path="url(#review-chart-clip)">${waits}${targets}${this.cursor >= start && this.cursor <= end ? `<path d="M${x(this.cursor)},0 V216" class="review-cursor" />` : ""}</g>${[0, .25, .5, .75, 1].map(f => `<text x="${x(start + f * (end - start))}" y="234" text-anchor="${f === 0 ? "start" : f === 1 ? "end" : "middle"}">${reviewTime(start + f * (end - start))}</text>`).join("")}</svg>`;
  }
}
