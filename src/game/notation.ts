import { notePitches, pitchStep, type Note } from "./types";

export type Staff = { clef: "treble" | "bass"; bottom: number; top: number; octave: number };

/** Staff steps are sounding diatonic pitches, shared with the flight projection.
 * Ordinary treble is E4–F5, bass G2–A3. An octave clef is explicit, never hidden.
 */
export function notationStaves(notes: readonly Note[]): readonly Staff[] {
  const steps = notes.flatMap(note => notePitches(note).map(pitchStep));
  const min = Math.min(...steps), max = Math.max(...steps);
  const lead = notes.map(note => pitchStep(note.pitch));
  const leadMin = Math.min(...lead);
  let octave = 0;
  if (leadMin >= pitchStep("E5")) {
    const trebleSteps = steps.filter(step => step >= pitchStep("C4"));
    const cost = (shift: number) => trebleSteps.reduce((sum, step) =>
      sum + Math.max(30 + shift * 7 - step, 0, step - (38 + shift * 7)), 0);
    octave = [1, 2, 3, 4].reduce((best, shift) => cost(shift) < cost(best) ? shift : best, 1);
  }
  const treble: Staff = { clef: "treble", bottom: 30 + octave * 7, top: 38 + octave * 7, octave };
  if (min < pitchStep("C4")) {
    const bass: Staff = { clef: "bass", bottom: pitchStep("G2"), top: pitchStep("A3"), octave: 0 };
    return max <= pitchStep("C4") ? [bass] : [bass, treble];
  }
  // Normal-register melodies always use ordinary treble. Only an entirely high
  // melody uses an explicitly labelled octave clef to avoid a forest of ledgers.
  return [treble];
}

/** Instrument handoffs can change clef, while pitch/height and targets stay fixed. */
const staffTimelines = new WeakMap<readonly Note[], readonly (readonly Staff[])[]>();
export function currentStaves(notes: readonly Note[], time: number): readonly Staff[] {
  if (!notes.length) return [];
  let timeline = staffTimelines.get(notes);
  if (!timeline) {
    const entries: (readonly Staff[])[] = [];
    for (let first = 0; first < notes.length;) {
      let last = first + 1;
      const program = notes[first].voices?.[0]?.program;
      while (last < notes.length && notes[last].voices?.[0]?.program === program) last++;
      // Cache whole instrument segments, preserving stable clefs through rests.
      const staves = notationStaves(notes.slice(first, last));
      while (first < last) entries[first++] = staves;
    }
    timeline = entries; staffTimelines.set(notes, timeline);
  }
  let low = 0, high = notes.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (notes[middle].time < time - .05) low = middle + 1; else high = middle;
  }
  return timeline[Math.min(low, notes.length - 1)];
}

/** Reserve room for every clef used by the source's lead instruments. */
export function registerStaves(notes: readonly Note[]): readonly Staff[] {
  const groups = new Map<number | undefined, Note[]>();
  for (const note of notes) {
    const program = note.voices?.[0]?.program;
    if (!groups.has(program)) groups.set(program, []);
    groups.get(program)!.push(note);
  }
  return [...groups.values()].flatMap(notationStaves);
}

export function staffLines(staff: Staff): readonly number[] {
  return Array.from({ length: 5 }, (_, index) => staff.bottom + index * 2);
}

/** Use the nearest staff; a note in the space outside it needs no ledger yet. */
export function ledgerLines(step: number, staves: readonly Staff[]): readonly number[] {
  const distance = (staff: Staff) => Math.max(staff.bottom - step, 0, step - staff.top);
  const staff = staves.reduce((nearest, candidate) => distance(candidate) < distance(nearest) ? candidate : nearest);
  const result: number[] = [];
  for (let line = staff.bottom - 2; line >= step; line -= 2) result.push(line);
  for (let line = staff.top + 2; line <= step; line += 2) result.push(line);
  return result;
}
