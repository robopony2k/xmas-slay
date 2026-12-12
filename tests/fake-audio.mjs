import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { OrchestraCore } from '../.artifacts/unit/src/game/orchestra-core.mjs';

class Param {
  value = 1;
  events = [];
  record(kind, value, time) {
    assert(Number.isFinite(value) && Number.isFinite(time));
    this.events.push({ kind, value, time });
    return this;
  }
  setValueAtTime(value, time) { return this.record('set', value, time); }
  linearRampToValueAtTime(value, time) { return this.record('linear', value, time); }
  exponentialRampToValueAtTime(value, time) { assert(value > 0); return this.record('exponential', value, time); }
  setTargetAtTime(value, time) { return this.record('target', value, time); }
  cancelScheduledValues(time) { this.events = this.events.filter(e => e.time < time); }
}

class Node {
  connections = [];
  connect(node) { this.connections.push(node); return node; }
  disconnect() { this.disconnected = true; }
}

class Source extends Node {
  frequency = new Param(); detune = new Param();
  starts = []; stops = [];
  start(time) { assert.equal(this.starts.length, 0); this.starts.push(time); }
  stop(time) { assert(time >= 0); this.stops.push(time); }
}

export class FakeAudioContext extends EventTarget {
  static instances = [];
  currentTime = 0; sampleRate = 48000; state = 'suspended'; destination = new Node();
  oscillators = []; buffers = []; gains = [];
  leadNotes = []; backingNotes = []; worklets = [];
  audioWorklet = { addModule: async () => {} };
  constructor() { super(); FakeAudioContext.instances.push(this); }
  resume() { this.state = 'running'; this.dispatchEvent(new Event('statechange')); return Promise.resolve(); }
  suspend() { this.state = 'suspended'; this.dispatchEvent(new Event('statechange')); return Promise.resolve(); }
  createGain() { const node = new Node(); node.gain = new Param(); this.gains.push(node); return node; }
  createOscillator() { const node = new Source(); this.oscillators.push(node); return node; }
  createBufferSource() { const node = new Source(); this.buffers.push(node); return node; }
  createBuffer(channels, length, sampleRate = this.sampleRate) {
    const samples = new Float32Array(length);
    return { numberOfChannels: channels, length, sampleRate, duration: length / sampleRate, getChannelData: () => samples };
  }
  advance(seconds) {
    if (this.state !== 'running') return;
    this.currentTime += seconds;
    for (const worklet of this.worklets) worklet.core?.render(new Float32Array(128),new Float32Array(128),this.currentTime);
    for (const node of [...this.oscillators, ...this.buffers]) {
      if (!node.ended && node.stops.at(-1) <= this.currentTime) {
        node.ended = true; node.onended?.();
      }
    }
  }
}

class FakeWorkletNode extends Node {
  constructor(context) {
    super(); context.worklets.push(this);
    this.port = { close() {}, postMessage: data => {
      if (data.type === 'init') {
        this.initialMix = data.mix;
        this.core = new OrchestraCore({
          start: (note,channel,cents) => (channel >= 16 && channel < 48 ? context.leadNotes : context.backingNotes).push({...note,channel,cents}),
          stop() {}, silence() {}, render() {},
        }, context.sampleRate);
        queueMicrotask(() => this.port.onmessage?.({data:{type:'ready'}}));
      } else if (data.type === 'song') this.core.setSong(data.performance);
      else if (data.type === 'sync') this.core.sync(data.position,data.contextTime,data.rate,data.active);
      else if (data.type === 'lead') this.core.playLead(data.voices,data.cents,data.gain,context.currentTime);
      else if (data.type === 'mix') this.mix = data.mix;
    } };
  }
}

export function installAudio(t) {
  const previous = globalThis.AudioContext;
  const previousWorklet = globalThis.AudioWorkletNode;
  globalThis.AudioContext = FakeAudioContext;
  globalThis.AudioWorkletNode = FakeWorkletNode;
  t.mock.method(globalThis,'fetch',async url => {
    assert.match(String(url), /audio\/GeneralUser-GS\.sf2$/);
    return {ok:true,arrayBuffer:async () => new Uint8Array(readFileSync(new URL('../public/audio/GeneralUser-GS.sf2', import.meta.url))).buffer};
  });
  const intervals = new Map(); let id = 0;
  t.mock.method(globalThis, 'setInterval', callback => { intervals.set(++id, callback); return id; });
  t.mock.method(globalThis, 'clearInterval', key => intervals.delete(key));
  t.after(() => { globalThis.AudioContext = previous; globalThis.AudioWorkletNode = previousWorklet; });
  return { tick: () => { for (const callback of intervals.values()) callback(); }, intervals };
}
