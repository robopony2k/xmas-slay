import { BellInstrument, MUSIC } from "./instrument";
import { type Delivery } from "./types";
import { backingEvents, NO_BACKING, type BackingArrangement, type PercussionEvent } from "./rhythm";
import { MidiOrchestra, preloadOrchestra } from "./orchestra";
import { channelGain, normalizeMix, type AudioChannel, type AudioMix } from "./audio-mix";
import { DIFFICULTIES, type DifficultyProfile } from "./difficulty";

/** One audio-context clock owns the route, scoring, and accompaniment. */
export class MusicTransport extends EventTarget {
  rate = 1;
  private context: AudioContext | null = null;
  private instrument: BellInstrument | null = null;
  private orchestra: MidiOrchestra | null = null;
  private position = 0;
  private anchor = 0;
  private active = false;
  private ended = false;
  private audioMix = normalizeMix();
  private lastStep = -Infinity;
  private events: readonly PercussionEvent[];
  private pending = new Map<number, { at: number; cancel: () => void }>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private generation = 0;

  constructor(public duration: number, public bpm = 120, public beatsPerBar = 4, public beatOrigin = 0,
    public backing: BackingArrangement = NO_BACKING,
    private profile: DifficultyProfile = DIFFICULTIES.normal) {
    super(); this.rate = profile.cruiseRate; this.events = backingEvents(backing, bpm);
  }

  get difficulty(): DifficultyProfile { return this.profile; }

  /** Apply only when preparing a fresh flight. */
  setDifficulty(profile: DifficultyProfile): void {
    this.reset(); this.profile = profile; this.rate = profile.cruiseRate;
    this.instrument?.setRate(this.rate);
  }

  /** Reuse the audio context and master settings when choosing another song. */
  setSong(duration: number, bpm: number, beatsPerBar = 4, beatOrigin = 0,
    backing: BackingArrangement = NO_BACKING): void {
    this.reset();
    this.duration = duration; this.bpm = bpm;
    this.beatsPerBar = beatsPerBar; this.beatOrigin = beatOrigin;
    this.backing = backing;
    this.events = backingEvents(backing, bpm);
    if (backing.performance) this.orchestra?.setSong(backing.performance);
  }

  get time(): number {
    return Math.min(this.duration, this.position + (this.active && this.context
      ? Math.max(0, this.context.currentTime - this.anchor) * this.rate : 0));
  }
  get paused(): boolean { return !this.active; }
  get volume(): number { return this.audioMix.master.volume; }
  set volume(value: number) { this.setChannelVolume("master", value); }
  get muted(): boolean { return this.audioMix.master.muted; }
  set muted(value: boolean) { this.setChannelMuted("master", value); }
  get mix(): AudioMix { return normalizeMix(this.audioMix); }
  setMix(mix: AudioMix): void {
    this.audioMix = normalizeMix(mix); this.updateVolume(); this.dispatchEvent(new Event("mixchange"));
  }
  setChannelVolume(channel: AudioChannel, value: number): void {
    const mix = this.mix; mix[channel].volume = value; this.setMix(mix);
  }
  setChannelMuted(channel: AudioChannel, muted: boolean): void {
    const mix = this.mix; mix[channel].muted = muted; this.setMix(mix);
  }

  async load(): Promise<void> {
    if (typeof AudioContext === "undefined") throw new Error("This browser doesn't support playable audio. Try a current browser.");
    if (this.backing.performance) await preloadOrchestra();
  }

  async play(): Promise<void> {
    if (this.active) return;
    const generation = ++this.generation;
    if (!this.context) {
      // Construct/resume synchronously from the Start or Continue user gesture.
      this.context = new AudioContext({ latencyHint: "interactive" });
      if (!this.backing.performance) this.instrument = new BellInstrument(this.context);
      this.updateVolume();
      this.context.addEventListener("statechange", () => {
        if (this.active && this.context!.state !== "running") {
          this.pause();
          this.dispatchEvent(new Event("interrupted"));
        }
      });
    }
    await this.context.resume();
    if (generation !== this.generation) return;
    if (this.context.state !== "running") throw new Error("Audio is suspended.");
    if (this.backing.performance && !this.orchestra) {
      this.orchestra = new MidiOrchestra(this.context, this.backing.performance, () => {
        this.pause(); this.orchestra?.dispose(); this.orchestra = null;
        this.dispatchEvent(new Event("interrupted"));
      }, this.audioMix);
      try { await this.orchestra.ready; }
      catch (error) { this.orchestra?.dispose(); this.orchestra = null; throw error; }
      this.updateVolume();
    }
    if (generation !== this.generation) return;
    this.anchor = this.context.currentTime;
    this.active = true;
    this.orchestra?.sync(this.position, this.rate, true);
    this.scheduleRhythm();
    this.timer = setInterval(() => this.scheduleRhythm(), MUSIC.schedulerMs);
  }

  pause(): void {
    ++this.generation;
    this.sync();
    this.active = false;
    this.orchestra?.sync(this.position, this.rate, false);
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.cancelPending();
    this.instrument?.silence();
  }

  reset(): void {
    this.pause();
    this.position = 0;
    this.rate = this.profile.cruiseRate;
    this.lastStep = -Infinity;
    this.ended = false;
    this.instrument?.reset();
    if (this.backing.performance) this.orchestra?.setSong(this.backing.performance);
  }

  /** Called before judging the frame, so final cleanup never sounds old notes. */
  update(): void {
    if (this.active && this.time >= this.duration && !this.ended) {
      this.ended = true;
      this.pause();
      this.dispatchEvent(new Event("ended"));
    }
  }

  playDelivery(result: Delivery): void {
    if (!this.active || this.time >= this.duration) return;
    // A stalled frame must not dump historical contacts into one musical chord.
    const audible = (this.time - result.time) / this.rate <= MUSIC.contactMaxAge;
    if (this.backing.performance) this.orchestra?.playDelivery(result, audible);
    else this.instrument?.playDelivery(result, this.rate, audible);
  }

  updateRate(axis: number, dt: number): void {
    this.sync(); // Elapsed audio used the previous rate; apply the next rate below.
    axis = Math.max(-1, Math.min(1, axis));
    const { minRate, cruiseRate, maxRate } = this.profile;
    const target = cruiseRate + axis * (axis < 0 ? cruiseRate - minRate : maxRate - cruiseRate);
    let next = this.rate + (target - this.rate) * (1 - Math.exp(-dt * 5));
    if (Math.abs(next - target) < 0.001) next = target;
    if (next === this.rate) return;
    this.cancelPending();
    this.rate = next;
    this.instrument?.setRate(next);
    if (this.active) this.orchestra?.sync(this.position, next, true);
    if (this.active) this.scheduleRhythm();
  }

  private sync(): void {
    this.position = this.time;
    if (this.context) this.anchor = this.context.currentTime;
  }

  private updateVolume(): void {
    const volume = channelGain(this.audioMix, "master");
    this.instrument?.setVolume(volume); this.instrument?.setMix(this.audioMix);
    this.orchestra?.setVolume(volume); this.orchestra?.setMix(this.audioMix);
  }

  private cancelPending(): void {
    const now = this.context?.currentTime ?? 0;
    for (const [step, pulse] of this.pending) {
      if (pulse.at <= now) this.lastStep = Math.max(this.lastStep, step);
      else pulse.cancel();
    }
    this.pending.clear();
  }

  private scheduleRhythm(): void {
    if (this.backing.performance) return; // The worklet owns source accompaniment.
    if (!this.active || !this.context || !this.instrument) return;
    const now = this.context.currentTime, time = this.time;
    for (const [step, pulse] of this.pending) if (pulse.at <= now) {
      this.lastStep = Math.max(this.lastStep, step);
      this.pending.delete(step);
    }
    // Binary search skips elapsed source events after a stall, without catch-up.
    let low = 0, high = this.events.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (this.events[mid].time < time - 1e-8) low = mid + 1; else high = mid;
    }
    for (let step = Math.max(this.lastStep + 1, low); step < this.events.length; step++) {
      const event = this.events[step];
      if (event.time >= this.duration) break;
      const at = now + Math.max(0, event.time - time) / this.rate;
      if (at > now + MUSIC.lookahead) break;
      if (!this.pending.has(step)) this.pending.set(step, { at,
        cancel: this.instrument.playBacking(at, this.rate, [{ sound: event.sound, strength: event.velocity / 127 }], event.countIn ? "countIn" : "drums") });
    }
  }
}
