import type { PlayableCarol } from "./arrangement";
import { normalizeMix, type AudioMix } from "./audio-mix";
import { MidiOrchestra } from "./orchestra";
import type { MidiPerformance } from "./rhythm";

/** Audition the exact playable voices, on the player bus, with no backing or count-in. */
export function reviewPerformance(level: PlayableCarol): MidiPerformance {
  const notes = level.notes.flatMap(note => (note.voices ?? []).map(voice => ({
    id: voice.sourceId!, track: voice.track!, channel: 16 + voice.channel!, program: voice.program!,
    midi: voice.midi!, pitch: voice.pitch, time: note.time, duration: voice.duration,
    velocity: voice.velocity!, isDrum: false,
    ticks: Math.round((note.time - level.score.intro) * level.bpm / 60 * level.score.ppq!),
    durationTicks: Math.round(voice.duration * level.bpm / 60 * level.score.ppq!),
  })));
  const tracks = new Set(notes.map(note => note.track));
  return { duration: level.duration, intro: 0, bpm: level.bpm, notes,
    tracks: level.backing.performance!.tracks.filter(track => tracks.has(track.id))
      .map(track => ({ ...track, channel: 16 + track.channel })) };
}

/** Independent audio clock: auditioning never starts a game or judges a note. */
export class ReviewAudio extends EventTarget {
  private context: AudioContext | null = null;
  private orchestra: MidiOrchestra | null = null;
  private performance: MidiPerformance | null = null;
  private position = 0;
  private anchor = 0;
  private active = false;
  private generation = 0;
  private speed = 1;
  private lastMix = "";
  starting = false;
  message = "";

  constructor(private readonly getMix: () => AudioMix = () => normalizeMix()) { super(); }
  get playing(): boolean { return this.active; }
  get time(): number {
    return Math.min(this.performance?.duration ?? 0, this.position + (this.active && this.context
      ? Math.max(0, this.context.currentTime - this.anchor) * this.speed : 0));
  }

  setLevel(level: PlayableCarol | null, reset = false): void {
    const position = reset ? 0 : this.time;
    if (reset || !level) this.pause();
    this.performance = level ? reviewPerformance(level) : null;
    this.position = Math.min(this.performance?.duration ?? 0, position);
    this.anchor = this.context?.currentTime ?? 0;
    if (this.performance) this.orchestra?.setSong(this.performance);
    this.orchestra?.sync(this.position, this.speed, this.active);
    this.message = ""; this.changed();
  }

  async play(): Promise<void> {
    if (!this.performance || this.active || this.starting) return;
    const generation = ++this.generation;
    this.starting = true; this.message = ""; this.changed();
    try {
      if (!this.context) {
        this.context = new AudioContext({ latencyHint: "interactive" });
        this.context.addEventListener("statechange", () => {
          if (this.active && this.context!.state !== "running") {
            this.pause(); this.message = "Audio paused. Press Play selected parts to continue."; this.changed();
          }
        });
      }
      // Resume immediately within the user's click, before loading the sound bank.
      await this.context.resume();
      if (generation !== this.generation) return;
      if (this.context.state !== "running") throw new Error("Audio is suspended. Please try again.");
      if (!this.orchestra) {
        this.orchestra = new MidiOrchestra(this.context, this.performance, message => {
          this.pause(); this.message = message; this.orchestra?.dispose(); this.orchestra = null; this.changed();
        }, this.previewMix());
      }
      await this.orchestra.ready;
      if (generation !== this.generation) return;
      if (this.position >= this.performance.duration) this.position = 0;
      this.orchestra.setSong(this.performance);
      this.lastMix = ""; this.updateMix();
      this.anchor = this.context.currentTime; this.active = true;
      this.orchestra.sync(this.position, this.speed, true);
    } catch (error) {
      if (generation !== this.generation) return;
      this.orchestra?.dispose(); this.orchestra = null;
      this.message = error instanceof Error ? error.message : "Preview audio could not start. Please retry.";
    } finally {
      if (generation === this.generation) { this.starting = false; this.changed(); }
    }
  }

  pause(): void {
    ++this.generation;
    this.position = this.time; this.active = false; this.starting = false;
    this.orchestra?.sync(this.position, this.speed, false);
    this.changed();
  }
  close(): void {
    this.pause();
    if (this.context?.state === "running") void this.context.suspend().catch(() => {});
  }
  seek(time: number): void {
    if (!Number.isFinite(time)) return;
    this.position = Math.max(0, Math.min(this.performance?.duration ?? 0, time));
    this.anchor = this.context?.currentTime ?? 0;
    // A stopped sync clears old voices and resets the source event cursor.
    this.orchestra?.sync(this.position, this.speed, false);
    this.orchestra?.sync(this.position, this.speed, this.active);
    this.update(); this.changed();
  }
  setRate(rate: number): void {
    if (!Number.isFinite(rate) || rate <= 0) return;
    this.position = this.time; this.anchor = this.context?.currentTime ?? 0;
    this.speed = rate;
    this.orchestra?.sync(this.position, this.speed, this.active);
  }
  update(): void {
    if (!this.active) return;
    this.updateMix();
    if (this.time >= (this.performance?.duration ?? 0)) this.pause();
  }
  private previewMix(): AudioMix {
    const mix = normalizeMix(this.getMix());
    for (const channel of ["accompaniment", "drums", "countIn"] as const) mix[channel] = { volume: 0, muted: true };
    return mix;
  }
  private updateMix(): void {
    const mix = this.previewMix(), key = JSON.stringify(mix);
    if (key === this.lastMix) return;
    this.lastMix = key;
    this.orchestra?.setMix(mix); this.orchestra?.setVolume(mix.master.muted ? 0 : mix.master.volume);
  }
  private changed(): void { this.dispatchEvent(new Event("change")); }
}
