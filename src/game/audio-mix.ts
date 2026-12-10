export const AUDIO_CHANNELS = ["master", "player", "accompaniment", "drums", "countIn"] as const;
export type AudioChannel = typeof AUDIO_CHANNELS[number];
export type AudioLevel = { volume: number; muted: boolean };
export type AudioMix = Record<AudioChannel, AudioLevel>;
export const AUDIO_LABELS: Record<AudioChannel, string> = {
  master: "Master", player: "Player notes", accompaniment: "Accompaniment", drums: "Drums", countIn: "Count-in",
};
export const AUDIO_STORAGE_KEY = "xmas-slay:audio:v1";
const defaults: Record<AudioChannel, number> = { master: .75, player: 1, accompaniment: .45, drums: .35, countIn: .5 };

export function normalizeMix(value?: unknown): AudioMix {
  const candidate = value as Partial<AudioMix> | null;
  return Object.fromEntries(AUDIO_CHANNELS.map(channel => {
    const level = candidate?.[channel];
    return [channel, { volume: typeof level?.volume === "number" && Number.isFinite(level.volume)
      ? Math.max(0, Math.min(1, level.volume)) : defaults[channel], muted: level?.muted === true }];
  })) as AudioMix;
}

export const channelGain = (mix: AudioMix, channel: AudioChannel): number => mix[channel].muted ? 0 : mix[channel].volume;

export class AudioPreferences {
  constructor(private readonly storage: Storage | null) {}
  load(): AudioMix {
    try { return normalizeMix(JSON.parse(this.storage?.getItem(AUDIO_STORAGE_KEY) ?? "null")); }
    catch { return normalizeMix(); }
  }
  save(mix: AudioMix): void {
    try { this.storage?.setItem(AUDIO_STORAGE_KEY, JSON.stringify(mix)); }
    catch { /* Audio controls remain usable when storage is unavailable. */ }
  }
}
