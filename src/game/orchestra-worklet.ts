import { OrchestraCore } from "./orchestra-core";
import { SoundFontSink } from "./soundfont-sink";
import type { MidiPerformance } from "./rhythm";
import type { NoteVoice } from "./types";

declare const sampleRate: number;
declare const currentTime: number;
declare class AudioWorkletProcessor { readonly port: MessagePort; }
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void;

class OrchestraProcessor extends AudioWorkletProcessor {
  private core: OrchestraCore | null = null;
  private sink: SoundFontSink | null = null;
  private alive = true;
  constructor() {
    super();
    this.port.onmessage = ({ data }) => {
      try {
        if (data.type === "destroy") { this.core = null; this.sink = null; this.alive = false; }
        else if (data.type === "init") {
          this.sink = new SoundFontSink(sampleRate, data.bank, data.mix);
          this.core = new OrchestraCore(this.sink, sampleRate);
          this.port.postMessage({ type: "ready" });
        } else if (data.type === "song") this.core?.setSong(data.performance as MidiPerformance);
        else if (data.type === "sync") this.core?.sync(data.position, data.contextTime, data.rate, data.active);
        else if (data.type === "lead") this.core?.playLead(data.voices as NoteVoice[], data.cents, data.gain, currentTime);
        else if (data.type === "mix") this.sink?.setMix(data.mix);
      } catch (error) { this.port.postMessage({ type: "error", message: String(error) }); }
    };
  }
  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const [left, right] = outputs[0];
    if (this.core && left && right) this.core.render(left, right, currentTime);
    return this.alive;
  }
}
registerProcessor("xmas-orchestra", OrchestraProcessor);
