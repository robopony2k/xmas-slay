import { arrangeSong, defaultSelection, type PlayableCarol } from "./arrangement";
import type { Carol } from "./levels";
import { TUNING } from "./types";

export const helpPages = [
  { title: "Follow the melody", caption: "Move your mouse or drag to lead the reindeer through notes. Touch any note in a joined group to play it all. Gold notes collect automatically for double points.", keys: "Move / drag · W / S or ↑ / ↓ to hold a lane" },
  { title: "Find your pace", caption: "Move forward to speed up; move back to slow down. Faster flight increases your final score bonus. Return to the middle to cruise.", keys: "← / A slower · D / → faster" },
  { title: "Build Christmas Spirit", caption: "Keep hitting notes to charge Spirit: 1× → 2× → 4× → 8×. A mistake breaks the streak and drops one Spirit tier.", keys: "Watch the meter fill and the team light up" },
  { title: "Come back for a miss", caption: "Missed notes stay in the world. Move back through one to play it late while the music continues. Centered hits ring true; less accurate hits sound off-key.", keys: "No tapping required — fly through the note" },
] as const;

/** Short authored examples borrow the released song's voices, never its saved setup. */
export function helpLevel(song: Carol, page: number): PlayableCarol {
  const original = arrangeSong(song, defaultSelection(song));
  const group = original.notes.find(note => (note.voices?.length ?? 0) > 1) ?? original.notes[0];
  const count = page === 2 ? TUNING.streakTierHits.reduce((sum, hits) => sum + hits, 0) + 1 : page === 3 ? 1 : 6;
  const notes = Array.from({ length: count }, (_, index) => {
    const source = page === 0 && index === 1 ? group : original.notes[index % Math.min(8, original.notes.length)];
    return { ...source, id: `help-${page}-${index}`, time: page === 2 ? 1 + index * .3 : page === 3 ? 2.7 : 1.8 + index * 1.3,
      kind: index === 4 ? "accent" as const : "fly" as const,
      voices: source.voices?.map(voice => ({ ...voice, duration: Math.min(.3, voice.duration) })) };
  });
  const duration = page === 2 ? 12 : 11;
  return { ...original, duration, notes, fixedNotation: true, journey: { legs: [] },
    backing: { ...original.backing, performance: { ...original.backing.performance!, intro: 0, duration, notes: [] } } };
}

export function helpHorizontal(page: number, time: number): number {
  if (page === 1) return time < 3.5 ? -.85 : time < 7 ? 0 : .85;
  if (page === 3 && time > 3.12 && time < 3.7) return -Math.sin((time - 3.12) / .58 * Math.PI);
  return 0;
}
