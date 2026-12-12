export type Judgment = "perfect" | "good" | "roof" | "miss";
export type NoteKind = "fly" | "accent";
export type NoteVoice = { pitch: string; duration: number; program?: number; velocity?: number;
  midi?: number; channel?: number; track?: number; sourceId?: string };
/** One target per simultaneous attack. Any voice can collect the whole group. */
export type Note = { id: string; time: number; pitch: string; kind: NoteKind; voices?: readonly NoteVoice[]; bpm?: number };

export function notePitches(note: Note): readonly string[] { return note.voices?.map(voice => voice.pitch) ?? [note.pitch]; }
export type LevelDefinition = {
  id: string;
  title: string;
  artist: string;
  /** Bundled reference recording for the authored chart, not automatic playback. */
  audioUrl?: string;
  duration: number;
  bpm: number;
  seed: number;
  notes: readonly Note[];
  /** Multiple chosen parts share a stable staff layout across the whole run. */
  fixedNotation?: boolean;
  journey?: import("./journey").Journey;
};
export type Delivery = {
  difficulty: import("./difficulty").DifficultyId;
  note: Note | null;
  judgment: Judgment;
  time: number;
  error: number;
  heightError: number | null;
  precisionFactor: number;
  approachSpeed: number;
  streakMultiplier: number;
  multiplierChange: "up" | "down" | null;
  points: number;
};
export const TUNING = {
  good: 0.15,
  roof: 0.24,
  flightTime: 0.65,
  minRate: 0.8,
  maxRate: 2,
  basePoints: 100,
  goldBonus: 2,
  precisionLossPerAxis: 0.5,
  speedScoreWindow: 0.5,
  streakTierHits: [5, 10, 15],
  speedBonusBase: 4,
  resultsTallyDuration: 1200,
  perfectHeight: 0.018,
  goodHeight: 0.035,
  roofHeight: 0.06,
  flightTop: 0.27,
  flightBottom: 0.60,
  verticalSpeed: 1.6,
  verticalResponse: 0.035,
  takeoffDuration: 3,
} as const;

/** Diatonic position keeps adjacent staff lines/spaces equally spaced. */
export function pitchStep(pitch: string): number {
  const match = /^([A-G])([b#]?)([0-8])$/.exec(pitch);
  if (!match) throw new Error(`Invalid melody pitch: ${pitch}`);
  return Number(match[3]) * 7 + ({ C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 }[match[1]]!);
}

export function validateLevel(level: LevelDefinition): void {
  if (!Number.isFinite(level.duration) || level.duration <= 0 || !level.notes.length) {
    throw new Error("This carol has no playable notes.");
  }
  const ids = new Set<string>();
  let last = -1;
  for (const note of level.notes) {
    if (!note.id || ids.has(note.id) || !Number.isFinite(note.time) ||
      note.time <= last || note.time < 0 || note.time >= level.duration ||
      (note.kind !== "fly" && note.kind !== "accent")) {
      throw new Error("This carol's note chart is invalid.");
    }
    pitchStep(note.pitch);
    if (note.voices) {
      if (!note.voices.length || !note.voices.some(voice => voice.pitch === note.pitch)) {
        throw new Error("A musical group must include its lead note.");
      }
      const pitches = new Set<string>();
      for (const voice of note.voices) {
        pitchStep(voice.pitch);
        const key = `${voice.pitch}/${voice.program ?? "bell"}/${voice.track ?? ""}`;
        if (pitches.has(key) || !Number.isFinite(voice.duration) || voice.duration < 0.01 ||
          note.time + voice.duration > level.duration + 1e-8) throw new Error("This carol's grouped notes are invalid.");
        if ((voice.program !== undefined && (!Number.isInteger(voice.program) || voice.program < 0 || voice.program > 127)) ||
          (voice.velocity !== undefined && (!Number.isInteger(voice.velocity) || voice.velocity < 1 || voice.velocity > 127))) {
          throw new Error("This carol's instrument data is invalid.");
        }
        pitches.add(key);
      }
    }
    ids.add(note.id);
    last = note.time;
  }
}
