import workletUrl from "./orchestra-worklet?worker&url";
import { MUSIC, bellTone } from "./instrument";
import type { MidiPerformance } from "./rhythm";
import type { Delivery } from "./types";
import { normalizeMix, type AudioMix } from "./audio-mix";

let bankPromise: Promise<ArrayBuffer> | null = null;
export function preloadOrchestra(): Promise<ArrayBuffer> {
  if (!bankPromise) bankPromise = fetch(`${import.meta.env.BASE_URL}audio/GeneralUser-GS.sf2`).then(async response => {
    if (!response.ok) throw new Error("The instrument bank could not be loaded. Please retry.");
    return response.arrayBuffer();
  }).catch(error => { bankPromise = null; throw error; });
  return bankPromise;
}

/** One worklet/GM bank per AudioContext; song switches reuse both. */
export class MidiOrchestra {
  readonly ready: Promise<void>;
  private node: AudioWorkletNode | null = null;
  private readonly master: GainNode;
  private heard = new Set<string>();
  private performance: MidiPerformance;
  private disposed = false;
  private volumeInitialized = false;

  constructor(private readonly context: AudioContext, performance: MidiPerformance,
    private readonly onError: (message: string) => void, private initialMix: AudioMix = normalizeMix()) {
    this.performance = performance;
    this.master = context.createGain(); this.master.connect(context.destination);
    this.ready = this.init();
  }
  private async init(): Promise<void> {
    if (!this.context.audioWorklet) throw new Error("This browser needs AudioWorklet support for the orchestra.");
    const [bank] = await Promise.all([preloadOrchestra(), this.context.audioWorklet.addModule(workletUrl)]);
    const node = new AudioWorkletNode(this.context, "xmas-orchestra", { numberOfInputs: 0,
      numberOfOutputs: 1, outputChannelCount: [2] });
    this.node = node; node.connect(this.master);
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("The orchestra took too long to start. Please retry.")), 30000);
      node.port.onmessage = ({ data }) => {
        if (data.type === "ready") { clearTimeout(timeout); resolve(); }
        if (data.type === "error") { clearTimeout(timeout); reject(new Error(data.message)); this.onError(data.message); }
      };
      node.onprocessorerror = () => { clearTimeout(timeout); reject(new Error("The orchestra stopped. Please restart the song.")); this.onError("The orchestra stopped."); };
      const copy = bank.slice(0);
      node.port.postMessage({ type: "init", bank: copy, mix: this.initialMix }, [copy]);
    });
    this.setSong(this.performance);
  }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.node?.port.postMessage({ type: "destroy" });
    this.node?.disconnect(); this.node?.port.close(); this.master.disconnect();
  }
  setSong(performance: MidiPerformance): void {
    this.performance = performance; this.heard.clear();
    this.node?.port.postMessage({ type: "song", performance });
  }
  sync(position: number, rate: number, active: boolean): void {
    this.node?.port.postMessage({ type: "sync", position, rate, active, contextTime: this.context.currentTime });
  }
  setVolume(volume: number): void {
    if (!this.volumeInitialized) {
      this.master.gain.setValueAtTime(volume, this.context.currentTime); this.volumeInitialized = true; return;
    }
    this.master.gain.cancelScheduledValues(this.context.currentTime);
    this.master.gain.setTargetAtTime(volume, this.context.currentTime, .008);
    if (volume === 0) this.master.gain.setValueAtTime(0, this.context.currentTime + .064);
  }
  setMix(mix: AudioMix): void { this.initialMix = mix; this.node?.port.postMessage({ type: "mix", mix }); }
  playDelivery(result: Delivery, audible: boolean): void {
    if (!result.note || result.judgment === "miss" || this.heard.has(result.note.id)) return;
    this.heard.add(result.note.id);
    const tone = bellTone(result);
    if (!tone || !audible) return;
    this.node?.port.postMessage({ type: "lead", voices: result.note.voices, cents: tone.cents,
      gain: result.judgment === "roof" ? MUSIC.roofGain : 1 });
  }
}
