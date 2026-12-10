import { notePitches, pitchStep, TUNING, type Note } from "./types";
import { notationStaves, registerStaves, type Staff } from "./notation";

/** The single pitch-to-height projection used by the rules and renderer. */
export class MelodyMap {
  readonly minStep: number;
  readonly maxStep: number;
  readonly lanes: readonly number[];
  readonly staves: readonly Staff[];
  private readonly lowerStep: number;
  private readonly upperStep: number;
  constructor(readonly notes: readonly Note[]) {
    const steps = notes.flatMap((note) => notePitches(note).map(pitchStep));
    this.minStep = Math.min(...steps);
    this.maxStep = Math.max(...steps);
    this.staves = notationStaves(notes);
    const registers = [...this.staves, ...registerStaves(notes)];
    // Fit the complete staff and note range together, with one space of margin.
    // This also keeps a narrow or single-pitch melody's staff out of the HUD.
    this.lowerStep = Math.min(this.minStep, ...registers.map(staff => staff.bottom)) - 1;
    this.upperStep = Math.max(this.maxStep, ...registers.map(staff => staff.top)) + 1;
    this.lanes = [...new Set(steps)].map(step => this.heightForStep(step)).sort((a, b) => a - b);
  }
  forNote(_note: Note): MelodyMap { return this; }
  notationNotes(): readonly Note[] { return this.notes; }
  heightForStep(step: number): number {
    return TUNING.flightBottom - (step - this.lowerStep) / (this.upperStep - this.lowerStep) *
      (TUNING.flightBottom - TUNING.flightTop);
  }
  height(note: Note): number { return this.heightForStep(pitchStep(note.pitch)); }
  heights(note: Note): readonly number[] { return notePitches(note).map(pitch => this.heightForStep(pitchStep(pitch))); }
  error(note: Note, height: number): number { return Math.min(...this.heights(note).map(target => Math.abs(height - target))); }
  nearestLane(height: number): number {
    return this.lanes.reduce((nearest, lane) => Math.abs(lane - height) < Math.abs(nearest - height) ? lane : nearest);
  }
}
