import type { PlayableCarol } from "./arrangement";
import type { WorldCampaign } from "./campaign";
import type { MidiNote } from "./rhythm";
import type { Scenery } from "./campaign";
import { MelodyMap } from "./melody";

export const DEPARTURE_DURATION = 9;
export const TRAVEL_DURATION = 6;
export const RETURN_DURATION = 8;
const APPROACH_START = 4.5;
export type JourneyLeg = { kind: "departure" | "border" | "return"; start: number; end: number;
  from: Scenery | null; to: Scenery | null; arrivalHeight: number; label: string };
export type Journey = { legs: readonly JourneyLeg[] };
export type JourneyCarol = PlayableCarol & { journey: Journey };
const clamp = (n: number) => Math.max(0, Math.min(1, n));
export const easeJourney = (n: number) => { const t = clamp(n); return t * t * (3 - 2 * t); };

export function journeyAt(journey: Journey | undefined, time: number): JourneyLeg | null {
  return journey?.legs.find(leg => time >= leg.start && time < leg.end) ?? null;
}

/** All source onsets, releases and count-ins survive; silence surrounds the music. */
export function stageCarol(song: PlayableCarol): JourneyCarol {
  const shift = DEPARTURE_DURATION, performance = song.backing.performance!;
  const duration = song.duration + shift + RETURN_DURATION;
  const countIn: MidiNote[] = [];
  for (let beat = 0; beat * 60 / song.bpm < performance.intro - 1e-8; beat++) {
    countIn.push({ id: `journey-count-in/${beat}`, track: -1, channel: 48, program: 0, midi: 37,
      pitch: "C#2", ticks: 0, durationTicks: 0, time: shift + beat * 60 / song.bpm,
      duration: .045, velocity: 35, isDrum: true });
  }
  return { ...song, duration, notes: song.notes.map(note => ({ ...note, time: note.time + shift })),
    backing: { ...song.backing, performance: { ...performance, duration, intro: 0,
      notes: [...countIn, ...performance.notes.map(note => ({ ...note, time: note.time + shift }))].sort((a, b) => a.time - b.time) } },
    journey: { legs: [
      { kind: "departure", start: 0, end: shift, from: null, to: null,
        arrivalHeight: new MelodyMap(song.notes).height(song.notes[0]), label: song.title },
      { kind: "return", start: shift + song.duration, end: duration, from: null, to: null,
        arrivalHeight: .88, label: "North Pole" },
    ] } };
}

/** The world keeps one session and one continuous sample clock, including travel. */
export function stageWorld(world: WorldCampaign): WorldCampaign & { level: JourneyCarol } {
  const legs: JourneyLeg[] = [];
  const chapters = world.chapters.map((chapter, index) => {
    const shift = DEPARTURE_DURATION + index * TRAVEL_DURATION;
    const start = chapter.start + shift;
    const notes = chapter.notes.map(note => ({ ...note, time: note.time + shift }));
    const travel = index === 0 ? DEPARTURE_DURATION : TRAVEL_DURATION;
    legs.push({ kind: index === 0 ? "departure" : "border", start: start - travel, end: start,
      from: index === 0 ? null : world.chapters[index - 1].scenery, to: chapter.scenery,
      arrivalHeight: chapter.melody.height(chapter.notes[0]), label: chapter.name });
    // A chapter starts with its approach; its source soundtrack starts at start.
    return { ...chapter, start: start - travel, end: chapter.end + shift, notes, melody: new MelodyMap(notes) };
  });
  const returnStart = chapters.at(-1)!.end, duration = returnStart + RETURN_DURATION;
  legs.push({ kind: "return", start: returnStart, end: duration, from: chapters.at(-1)!.scenery,
    to: null, arrivalHeight: .88, label: "North Pole" });
  const performance = world.level.backing.performance!;
  const automatic = performance.notes.map(note => {
    const index = world.chapters.findIndex(chapter => note.time < chapter.end);
    return { ...note, time: note.time + DEPARTURE_DURATION + Math.max(0, index) * TRAVEL_DURATION };
  });
  return { ...world, chapters, level: { ...world.level, duration, notes: chapters.flatMap(chapter => chapter.notes),
    backing: { ...world.level.backing, performance: { ...performance, duration, notes: automatic } }, journey: { legs } } };
}

export function journeyFrame(leg: JourneyLeg, time: number) {
  const local = Math.max(0, time - leg.start), run = leg.kind === "departure" ? 3 : 0;
  const t = local - run;
  const up = easeJourney((t - .6) / 1.6), down = easeJourney((t - 3.6) / 1.2);
  const approachDuration = leg.end - leg.start - run - APPROACH_START;
  return { local, run, t, launch: t < 0, destination: t >= 2.2,
    camera: up * (1 - down), climb: easeJourney(t / 1.4), entry: easeJourney((t - APPROACH_START) / 1.5),
    flyby: t >= 2.2 && t < 3.6 ? (t - 2.2) / 1.4 : null,
    approachDuration, landing: leg.kind === "return" ? clamp((t - APPROACH_START) / approachDuration) : 0 };
}
