import { type Delivery } from "./types";
import { DIFFICULTIES } from "./difficulty";
import type { DrumHit, DrumSound } from "./rhythm";
import { DRUMS, percussionBuffer } from "./percussion";
import { channelGain, normalizeMix, type AudioMix } from "./audio-mix";

/** Provisional listening defaults, separate from scoring and collection rules. */
export const MUSIC = {
  legacyTranspose: -12,
  attack: 0.004,
  decay: 0.35,
  bellGain: 0.17,
  goodMaxCents: 40,
  roofCents: 65,
  roofGain: 0.5,
  maxVoices: 24,
  release: 0.008,
  contactMaxAge: 0.1,
  lookahead: 0.1,
  schedulerMs: 25,
} as const;

export function bellTone(result: Delivery, pitch = result.note?.pitch): { frequency: number; cents: number; gain: number } | null {
  if (!result.note || result.judgment === "miss") return null;
  const match = /^([A-G])([b#]?)([0-8])$/.exec(pitch ?? "");
  if (!match) return null;
  const semitone = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[match[1]]!;
  const midi = (Number(match[3]) + 1) * 12 + semitone + (match[2] === "#" ? 1 : match[2] === "b" ? -1 : 0);
  const imprecision = Math.max(0, Math.min(1, (1 - result.precisionFactor) / 0.75));
  const difficulty = DIFFICULTIES[result.difficulty ?? "normal"];
  const roofError = Math.max(0, Math.min(1, ((result.heightError ?? difficulty.roofHeight) - difficulty.goodHeight) /
    (difficulty.roofHeight - difficulty.goodHeight)));
  // Judgment labels never flatten the accuracy curve: even a slightly off-center
  // Perfect sounds slightly flat. Roof near-passes vary with closest altitude.
  const cents = -(result.judgment === "roof"
    ? MUSIC.goodMaxCents + (MUSIC.roofCents - MUSIC.goodMaxCents) * roofError
    : MUSIC.goodMaxCents * imprecision);
  // Authored score voices use their actual written octaves. Legacy spectral
  // charts retain the earlier octave-lowered timbre until they are reimported.
  const transpose = result.note.voices ? 0 : MUSIC.legacyTranspose;
  return { frequency: 440 * 2 ** ((midi + transpose - 69) / 12), cents: cents || 0,
    gain: MUSIC.bellGain * (result.judgment === "roof" ? MUSIC.roofGain : 1) };
}

type Source = { node: AudioScheduledSourceNode; gain?: GainNode };

// Lightweight additive approximations; source programs remain attached to voices.
// Mallets stay pitched. They never enter the automatic percussion scheduler.
const TIMBRES: Record<number, readonly (readonly [number, number])[]> = {
  0: [[1, 1], [2, .3], [3, .12], [4, .05]],
  9: [[1, 1], [2.76, .18], [5.4, .04], [8.93, .01]],
  45: [[1, 1], [2, .45], [3, .22], [4, .1]],
  60: [[1, 1], [2, .5], [3, .25], [4, .08]],
  73: [[1, 1], [2, .08], [3, .03], [4, .01]],
};
const BELLS: readonly (readonly [number, number])[] = [[1, 1], [2, .22], [2.76, .06], [4, .025]];

/** A voice envelope advances in song seconds; oscillator pitch never changes with rate. */
class Voice {
  private age = 0;
  private last: number;
  private rate: number;
  private stopped = false;
  private remainingSources: number;

  constructor(private readonly context: AudioContext, private readonly sources: Source[],
    private readonly envelope: GainNode, readonly at: number, private readonly duration: number,
    private readonly peak: number, rate: number, private readonly done: () => void) {
    this.last = at;
    this.rate = rate;
    this.remainingSources = sources.length;
    for (const source of sources) {
      source.node.onended = () => {
        source.node.disconnect(); source.gain?.disconnect();
        if (--this.remainingSources === 0) { envelope.disconnect(); this.done(); }
      };
      source.node.start(at);
    }
    this.schedule(at);
  }

  setRate(rate: number): void {
    if (this.stopped) return;
    const now = this.context.currentTime;
    this.age += Math.max(0, now - this.last) * this.rate;
    this.last = now;
    this.rate = rate;
    if (this.age >= this.duration) return;
    this.schedule(now);
  }

  stop(fade: number = MUSIC.release): void {
    if (this.stopped) return;
    this.stopped = true;
    const now = this.context.currentTime;
    this.age += Math.max(0, now - this.last) * this.rate;
    const gain = this.envelope.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(this.at > now ? 0 : this.amplitude(), now);
    gain.linearRampToValueAtTime(0, now + fade);
    for (const source of this.sources) source.node.stop(now + fade);
  }

  private amplitude(): number {
    if (this.age < MUSIC.attack) return this.peak * this.age / MUSIC.attack;
    return this.peak * (0.0001 / this.peak) ** Math.min(1, (this.age - MUSIC.attack) / (this.duration - MUSIC.attack));
  }

  private schedule(now: number): void {
    const gain = this.envelope.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(this.amplitude(), now);
    if (this.age < MUSIC.attack) gain.linearRampToValueAtTime(this.peak, now + (MUSIC.attack - this.age) / this.rate);
    const end = now + (this.duration - this.age) / this.rate;
    gain.exponentialRampToValueAtTime(0.0001, end);
    for (const source of this.sources) source.node.stop(end);
  }
}

export class BellInstrument {
  private readonly master: GainNode;
  private readonly buses: Record<"player" | "drums" | "countIn", GainNode>;
  private volumeInitialized = false;
  private mixInitialized = false;
  private readonly percussion: Record<DrumSound, AudioBuffer>;
  private readonly voices = new Set<Voice>();
  private readonly pulses = new Set<Voice>();
  private readonly heard = new Set<string>();

  constructor(private readonly context: AudioContext) {
    this.master = context.createGain();
    this.master.connect(context.destination);
    this.buses = Object.fromEntries((["player", "drums", "countIn"] as const).map(channel => {
      const bus = context.createGain(); bus.gain.value = channelGain(normalizeMix(), channel);
      bus.connect(this.master); return [channel, bus];
    })) as typeof this.buses;
    this.percussion = Object.fromEntries((Object.keys(DRUMS) as DrumSound[])
      .map(sound => [sound, percussionBuffer(context, sound)])) as Record<DrumSound, AudioBuffer>;
  }

  setVolume(volume: number): void {
    const now = this.context.currentTime;
    if (!this.volumeInitialized) {
      this.master.gain.setValueAtTime(volume, now); this.volumeInitialized = true; return;
    }
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(volume, now, 0.008);
    if (volume === 0) this.master.gain.setValueAtTime(0, now + .064);
  }

  setMix(mix: AudioMix): void {
    for (const channel of ["player", "drums", "countIn"] as const) {
      const gain = this.buses[channel].gain, now = this.context.currentTime, volume = channelGain(mix, channel);
      if (!this.mixInitialized) { gain.setValueAtTime(volume, now); continue; }
      gain.cancelScheduledValues(now); gain.setTargetAtTime(volume, now, .008);
      if (volume === 0) gain.setValueAtTime(0, now + .064);
    }
    this.mixInitialized = true;
  }

  playDelivery(result: Delivery, rate: number, audible = true): void {
    if (!result.note || result.judgment === "miss" || this.heard.has(result.note.id)) return;
    this.heard.add(result.note.id);
    if (!audible) return;
    const notes = result.note.voices ?? [{ pitch: result.note.pitch, duration: MUSIC.decay }];
    // Reserve the full chord before sounding it; never steal a member of this attack.
    while (this.voices.size && this.voices.size + notes.length > MUSIC.maxVoices) {
      const oldest = this.voices.values().next().value!;
      oldest.stop(); this.voices.delete(oldest);
    }
    for (const note of notes) {
      const tone = bellTone(result, note.pitch);
      if (!tone) continue;
      const envelope = this.context.createGain(); envelope.connect(this.buses.player);
      const sources = (note.program === undefined ? BELLS : TIMBRES[note.program] ?? BELLS).map(([ratio, level]) => {
        const node = this.context.createOscillator(), gain = this.context.createGain();
        node.type = "sine";
        node.frequency.value = tone.frequency * ratio;
        node.detune.value = tone.cents;
        gain.gain.value = level;
        node.connect(gain); gain.connect(envelope);
        return { node, gain };
      });
      const voice = new Voice(this.context, sources, envelope, this.context.currentTime, note.duration,
        tone.gain * (note.velocity === undefined ? 1 : note.velocity / 127) / Math.sqrt(notes.length),
        rate, () => this.voices.delete(voice));
      this.voices.add(voice);
    }
  }

  playBacking(at: number, rate: number, hits: readonly DrumHit[], channel: "drums" | "countIn" = "drums"): () => void {
    const group: Voice[] = [];
    for (const hit of hits) {
      const node = this.context.createBufferSource(); node.buffer = this.percussion[hit.sound];
      const envelope = this.context.createGain(); node.connect(envelope); envelope.connect(this.buses[channel]);
      const voice = new Voice(this.context, [{ node }], envelope, at, DRUMS[hit.sound].duration,
        DRUMS[hit.sound].gain * hit.strength, rate, () => this.pulses.delete(voice));
      group.push(voice); this.pulses.add(voice);
    }
    return () => { for (const voice of group) { voice.stop(0); this.pulses.delete(voice); } };
  }

  setRate(rate: number): void {
    for (const voice of [...this.voices, ...this.pulses]) if (voice.at <= this.context.currentTime) voice.setRate(rate);
  }

  silence(): void {
    const fade = this.context.state === "running" ? MUSIC.release : 0;
    for (const voice of [...this.voices, ...this.pulses]) voice.stop(fade);
    this.voices.clear(); this.pulses.clear();
  }

  reset(): void { this.silence(); this.heard.clear(); }
}
