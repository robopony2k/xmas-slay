import { SoundBankLoader, SpessaSynthProcessor, SpessaLog } from "spessasynth_core";
import type { OrchestraSink, OrchestraVoice } from "./orchestra-core";
import { channelGain, normalizeMix, type AudioMix } from "./audio-mix";

const SOURCES = ["player", "accompaniment", "drums", "countIn"] as const;

/** Real GM instruments and the bank's GM drum kits, without guessed key mappings. */
export class SoundFontSink implements OrchestraSink {
  readonly synth: SpessaSynthProcessor;
  private programs = new Map<number, number>();
  private roles: number[] = Array.from({ length: 49 }, (_, channel) => channel === 48 ? 3 : channel >= 16 ? 0 : 1);
  private mix = normalizeMix();
  private gains = SOURCES.map(source => channelGain(this.mix, source));
  private targets = [...this.gains];
  private ramps = SOURCES.map(() => 0);
  private outputs: Float32Array[][] = [];
  private groups: Float32Array[][] = [];
  private discard: Float32Array[] = [];
  private buffers: Float32Array[][] = [];
  private readonly rampSamples: number;
  constructor(sampleRate: number, bank: ArrayBuffer, initialMix?: AudioMix) {
    this.mix = normalizeMix(initialMix); this.gains = SOURCES.map(source => channelGain(this.mix, source));
    this.targets = [...this.gains];
    this.rampSamples = Math.max(1, Math.round(sampleRate * .008));
    SpessaLog.setLogLevel(false, true, false);
    this.synth = new SpessaSynthProcessor(sampleRate, { effectsEnabled: false, eventsEnabled: false });
    this.synth.soundBankManager.addSoundBank(SoundBankLoader.fromArrayBuffer(bank), "generaluser");
    while (this.synth.midiChannels.length < 49) this.synth.createMIDIChannel();
    // Keep headroom for the full ensemble. Master gain/mute is downstream.
    this.synth.setSystemParameter("gain", 1.2);
    this.synth.setSystemParameter("voiceCap", 128);
  }
  start(note: OrchestraVoice, channel: number, cents: number): void {
    this.roles[channel] = channel === 48 ? 3 : channel >= 16 ? 0 : note.isDrum ? 2 : 1;
    const target = this.synth.midiChannels[channel];
    target.setDrums(note.isDrum);
    if (this.programs.get(channel) !== note.program) {
      this.synth.programChange(channel, note.program); this.programs.set(channel, note.program);
    }
    this.synth.pitchWheel(channel, Math.round(8192 + cents / 200 * 8192));
    this.synth.noteOn(channel, note.midi, note.velocity);
  }
  stop(channel: number, midi: number): void { this.synth.noteOff(channel, midi); }
  silence(): void { this.synth.stopAll(true); }
  setMix(value: AudioMix): void {
    this.mix = normalizeMix(value);
    SOURCES.forEach((source, index) => {
      const target = channelGain(this.mix, source);
      if (target !== this.targets[index]) { this.targets[index] = target; this.ramps[index] = this.rampSamples; }
    });
  }
  render(left: Float32Array, right: Float32Array, offset: number, length: number): void {
    if (this.discard[0]?.length !== left.length) {
      const stereo = () => [new Float32Array(left.length), new Float32Array(left.length)];
      this.outputs = Array.from({ length: 49 }, stereo);
      this.groups = SOURCES.map(stereo); this.discard = stereo();
      this.buffers = [...this.outputs, ...this.groups, this.discard];
    }
    const end = offset + length;
    for (const pair of this.buffers) {
      pair[0].fill(0, offset, end); pair[1].fill(0, offset, end);
    }
    // Render once. These dry channel outputs include the synth's gain; adding
    // its full stereo output as well would duplicate the entire ensemble.
    this.synth.process(this.discard[0], this.discard[1], offset, length, this.outputs);
    for (let channel = 0; channel < this.outputs.length; channel++) {
      const output = this.outputs[channel], group = this.groups[this.roles[channel]];
      for (let i = offset; i < end; i++) { group[0][i] += output[0][i]; group[1][i] += output[1][i]; }
    }
    for (let source = 0; source < SOURCES.length; source++) {
      const group = this.groups[source];
      for (let i = offset; i < end; i++) {
        if (this.ramps[source] > 0) {
          this.gains[source] += (this.targets[source] - this.gains[source]) / this.ramps[source];
          if (--this.ramps[source] === 0) this.gains[source] = this.targets[source];
        }
        left[i] += group[0][i] * this.gains[source]; right[i] += group[1][i] * this.gains[source];
      }
    }
  }
}
