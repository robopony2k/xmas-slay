import { DIFFICULTIES, difficultyIds } from "./difficulty";
const minimumRate = Math.min(...difficultyIds.map(id => DIFFICULTIES[id].minRate));
import type { DrumSound } from "./rhythm";

/** Provisional mix defaults, to be tuned by listening alongside the playable bells. */
export const DRUMS: Record<DrumSound, { duration: number; gain: number }> = {
  tick: { duration: .065, gain: .035 },
  kick: { duration: .24, gain: .14 },
  clap: { duration: .16, gain: .12 },
  crash: { duration: 1.2, gain: .09 },
  tambourine: { duration: .16, gain: .065 },
};

/** Short original procedural one-shots: no downloaded samples or pitched accompaniment. */
export function percussionBuffer(context: AudioContext, sound: DrumSound): AudioBuffer {
  const length = Math.ceil(context.sampleRate * (DRUMS[sound].duration / minimumRate + .02));
  const buffer = context.createBuffer(1, length, context.sampleRate), samples = buffer.getChannelData(0);
  let seed = { tick: 1337, kick: 2897, clap: 4133, crash: 6551, tambourine: 5741 }[sound], previous = 0;
  const metal = (time: number, frequencies: readonly number[]) => frequencies.reduce((sum, frequency, index) =>
    frequency < context.sampleRate * .45 ? sum + Math.sin(2 * Math.PI * frequency * time + index * .7) / frequencies.length : sum, 0);
  for (let i = 0; i < samples.length; i++) {
    const time = i / context.sampleRate;
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    const noise = (seed >>> 0) / 2147483648 - 1;
    const high = (noise - previous) * .5; previous = noise;
    let sample: number;
    if (sound === "kick") {
      const phase = 2 * Math.PI * (48 * time + 62 * (1 - Math.exp(-time * 35)) / 35);
      sample = .9 * Math.sin(phase) * Math.exp(-time * 13) + .08 * high * Math.exp(-time * 100);
    } else if (sound === "clap") {
      sample = .3 * high * Math.exp(-time * 20);
      for (const onset of [0, .012, .025]) if (time >= onset) {
        sample += .65 * high * Math.exp(-(time - onset) * 180);
      }
    } else if (sound === "crash") {
      sample = (.45 * high + .5 * metal(time, [413, 867, 1399, 2351, 3719, 6121, 9173])) * Math.exp(-time * 4.8);
    } else if (sound === "tambourine") {
      sample = .58 * metal(time, [2100, 4763, 7199, 10317]) * Math.exp(-time * 24)
        + .3 * high * Math.exp(-time * 20);
    } else {
      sample = high * Math.exp(-time * 60);
    }
    samples[i] = Math.max(-.95, Math.min(.95, sample));
  }
  return buffer;
}
