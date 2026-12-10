import type { MidiNote, MidiPerformance } from "./rhythm";
import type { NoteVoice } from "./types";

export type OrchestraVoice = Pick<MidiNote, "midi" | "channel" | "program" | "velocity" | "isDrum">;
export interface OrchestraSink {
  start(note: OrchestraVoice, channel: number, cents: number): void;
  stop(channel: number, midi: number): void;
  silence(): void;
  render(left: Float32Array, right: Float32Array, offset: number, length: number): void;
}
type Event = { time: number; on: boolean; note: MidiNote };

/** Sample-boundary scheduling on the same AudioContext clock as flight/scoring.
 * Events stay in song time: rate changes never transpose samples or create a
 * second sequencer clock. No future note-on is sent into an uncancellable queue.
 */
export class OrchestraCore {
  private performance: MidiPerformance | null = null;
  private events: Event[] = [];
  private cursor = 0;
  private position = 0;
  private anchor = 0;
  private rate = 1;
  private active = false;
  private lead = new Map<number, { end: number; midi: number }>();
  private nextChannel = 16;

  constructor(private readonly sink: OrchestraSink, private readonly sampleRate: number) {}

  setSong(performance: MidiPerformance): void {
    this.sink.silence(); this.lead.clear(); this.active = false;
    this.performance = performance;
    const countIn: MidiNote[] = [];
    for (let beat = 0; beat * 60 / performance.bpm < performance.intro - 1e-8; beat++) {
      countIn.push({ id: `count-in/${beat}`, track: -1, channel: 48, program: 0, midi: 37, pitch: "C#2",
        ticks: 0, durationTicks: 0, time: beat * 60 / performance.bpm, duration: .045, velocity: 35, isDrum: true });
    }
    this.events = [...countIn, ...performance.notes].flatMap(note => [
      { time: note.time, on: true, note }, { time: note.time + note.duration, on: false, note },
    ]).sort((a, b) => a.time - b.time || Number(a.on) - Number(b.on));
    this.cursor = 0; this.position = 0; this.nextChannel = 16;
  }

  sync(position: number, contextTime: number, rate: number, active: boolean): void {
    const resume = active && !this.active;
    if (!active) { this.sink.silence(); this.lead.clear(); }
    this.position = position; this.anchor = contextTime; this.rate = rate; this.active = active;
    if (resume && this.performance) {
      // Resume sustained accompaniment, leaving already attacked drums silent.
      this.cursor = this.events.findIndex(event => event.time >= position - 1e-8);
      if (this.cursor < 0) this.cursor = this.events.length;
      for (const note of this.performance.notes) if (!note.isDrum && note.time < position - 1e-8 && note.time + note.duration > position) {
        this.sink.start(note, note.channel, 0);
      }
    }
  }

  playLead(voices: readonly NoteVoice[], cents: number, gain: number, contextTime: number): void {
    if (!this.active) return;
    const time = this.time(contextTime);
    for (const voice of voices) {
      const channel = this.nextChannel;
      this.nextChannel = this.nextChannel === 47 ? 16 : this.nextChannel + 1;
      const previous = this.lead.get(channel);
      if (previous) this.sink.stop(channel, previous.midi);
      const midi = voice.midi!;
      this.sink.start({ midi, channel, program: voice.program ?? 0,
        velocity: Math.max(1, Math.round((voice.velocity ?? 90) * gain)), isDrum: false }, channel, cents);
      this.lead.set(channel, { end: time + voice.duration, midi });
    }
  }

  private time(contextTime: number): number {
    return this.position + (this.active ? Math.max(0, contextTime - this.anchor) * this.rate : 0);
  }

  render(left: Float32Array, right: Float32Array, contextTime: number): void {
    let offset = 0;
    while (offset < left.length) {
      const position = this.time(contextTime + offset / this.sampleRate);
      if (this.active && this.performance && position >= this.performance.duration) {
        this.active = false; this.sink.silence(); this.lead.clear();
      }
      let next = Infinity;
      if (this.active) {
        while (this.cursor < this.events.length && this.events[this.cursor].time <= position + 1e-9) {
          const event = this.events[this.cursor++];
          if (event.on) this.sink.start(event.note, event.note.channel, 0);
          else this.sink.stop(event.note.channel, event.note.midi);
        }
        for (const [channel, voice] of this.lead) {
          if (voice.end <= position + 1e-9) { this.sink.stop(channel, voice.midi); this.lead.delete(channel); }
          else next = Math.min(next, voice.end);
        }
        next = Math.min(next, this.events[this.cursor]?.time ?? Infinity, this.performance?.duration ?? Infinity);
      }
      const count = Number.isFinite(next)
        ? Math.max(1, Math.min(left.length - offset, Math.ceil((next - position) / this.rate * this.sampleRate - 1e-7)))
        : left.length - offset;
      this.sink.render(left, right, offset, count);
      offset += count;
    }
  }
}
