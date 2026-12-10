/** Source-authored, unpitched percussion. Staff position never identifies a drum. */
export type DrumSound = "tick" | "kick" | "clap" | "crash" | "tambourine";
export type DrumHit = { sound: DrumSound; strength: number };
export type PercussionEvent = {
  time: number; duration: number; sound: DrumSound; velocity: number;
  countIn?: boolean;
  /** Original zero-based GM key and source track, absent only for the count-in. */
  midi?: number; track?: number | string;
};
export type MidiTrack = { id: number; name: string; channel: number; program: number;
  role: string; instrument: string; isDrum: boolean };
export type MidiNote = { id: string; track: number; channel: number; program: number; midi: number;
  pitch: string; ticks: number; durationTicks: number; time: number; duration: number; velocity: number; isDrum: boolean };
export type MidiPerformance = { duration: number; intro: number; bpm: number; tracks: readonly MidiTrack[]; notes: readonly MidiNote[] };
export type BackingArrangement = { label: string; events: readonly PercussionEvent[]; countInEnd?: number;
  performance?: MidiPerformance };

/** No song-length groove is invented for a score without a percussion part. */
export function pianoBacking(intro: number): BackingArrangement {
  return { label: "Piano score — no percussion part", events: [], countInEnd: intro };
}

export function backingEvents(backing: BackingArrangement, bpm: number): readonly PercussionEvent[] {
  const events: PercussionEvent[] = [];
  for (let beat = 0; beat * 60 / bpm < (backing.countInEnd ?? 0) - 1e-8; beat++) {
    events.push({ time: beat * 60 / bpm, duration: .065, sound: "tick", velocity: 35, countIn: true });
  }
  events.push(...backing.events);
  return events.sort((a, b) => a.time - b.time);
}

export const NO_BACKING: BackingArrangement = { label: "No percussion part", events: [] };
