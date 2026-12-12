import { carols, type Carol } from "./levels";
import { DEFAULT_SELECTION, type PlayableCarol } from "./arrangement";
import { SCORE_VERSION } from "./personal-scores";
import { MelodyMap } from "./melody";
import { validateLevel, type Note } from "./types";
import type { MidiNote, MidiTrack } from "./rhythm";
import { REGIONAL_VEGETATION, type VegetationProfile } from "./vegetation";
import { REGIONAL_HOUSES, type HouseProfile } from "./house-profiles";
import { REGIONAL_LANDMARKS, type LandmarkProfile } from "./landmarks";

export type Scenery = {
  sky: string; horizon: string; ground: string; hills: readonly string[];
  trees: "pine" | "palm" | "acacia" | "round"; roofs: "gable" | "flat" | "terrace";
  snow: boolean; density: number; relief: number;
  vegetation?: VegetationProfile;
  houses?: HouseProfile;
  landmarks?: LandmarkProfile;
};
export type ChapterDefinition = {
  id: string; name: string; countries: string; songId: string; intendedSong?: string;
  longitude: number; latitude: number; mapAnchor: string; scenery: Scenery;
};
const scenery = (sky: string, horizon: string, ground: string, trees: Scenery["trees"],
  roofs: Scenery["roofs"], snow = false, density = 1, relief = 1, vegetation?: VegetationProfile): Scenery =>
  ({ sky, horizon, ground, trees, roofs, snow, density, relief, vegetation, hills: [sky, horizon, ground] });

export const WORLD_EDITION = "world1";
export const chapterDefinitions: readonly ChapterDefinition[] = [
  { id: "oceania", name: "Pacific & Oceania", countries: "New Zealand · Australia · Pacific islands", songId: "christmas-eve-lights", longitude: 171.5, latitude: -43.5, mapAnchor: "South Island, New Zealand",
    scenery: scenery("#102c45", "#45798b", "#234b44", "round", "gable", false, .7, .5, REGIONAL_VEGETATION["oceania"]) },
  { id: "east-asia", name: "East & Southeast Asia", countries: "Philippines · Japan · South Korea · Singapore · Indonesia", songId: "we-wish-you-a-merry-christmas", intendedSong: "Ang Pasko ay Sumapit", longitude: 121, latitude: 16, mapAnchor: "Luzon, Philippines",
    scenery: scenery("#241b42", "#725078", "#283744", "palm", "terrace", false, 1.65, .7, REGIONAL_VEGETATION["east-asia"]) },
  { id: "south-west-asia", name: "South & West Asia", countries: "India · Sri Lanka · Lebanon · Jordan and neighbouring destinations", songId: "the-first-noel", longitude: 78, latitude: 23, mapAnchor: "Central India",
    scenery: scenery("#271d3d", "#99705c", "#54473e", "palm", "flat", false, 1.2, .9, REGIONAL_VEGETATION["south-west-asia"]) },
  { id: "east-south-africa", name: "Eastern & Southern Africa", countries: "Kenya · Tanzania · Uganda · Madagascar · South Africa", songId: "joy-to-the-world", longitude: 25, latitude: -28, mapAnchor: "South Africa",
    scenery: scenery("#1e2840", "#a67a56", "#4d4c35", "acacia", "gable", false, .7, .6, REGIONAL_VEGETATION["east-south-africa"]) },
  { id: "eastern-europe", name: "Eastern Europe", countries: "Ukraine · Romania · Greece · Baltic destinations", songId: "carol-of-the-bells", longitude: 31, latitude: 49, mapAnchor: "Ukraine",
    scenery: scenery("#17243c", "#526d8c", "#526778", "pine", "gable", true, 1.25, 1, REGIONAL_VEGETATION["eastern-europe"]) },
  { id: "central-north-europe", name: "Central & Northern Europe", countries: "Germany · Austria · Switzerland · Poland · Italy · Nordic destinations", songId: "o-christmas-tree", longitude: 13, latitude: 53, mapAnchor: "Northern Germany",
    scenery: scenery("#172d38", "#587c80", "#617b7c", "pine", "gable", true, .95, 1.8, REGIONAL_VEGETATION["central-north-europe"]) },
  { id: "western-europe", name: "Western Europe", countries: "France · UK · Ireland · Benelux · Spain · Portugal", songId: "god-rest-ye-merry-gentlemen", intendedSong: "Patapan", longitude: 2, latitude: 47, mapAnchor: "France",
    scenery: scenery("#20253f", "#656f86", "#3d5157", "round", "terrace", false, 1.45, .7, REGIONAL_VEGETATION["western-europe"]) },
  { id: "west-central-africa", name: "Western & Central Africa", countries: "Nigeria · Ghana · Liberia · Cameroon · Congo-region destinations", songId: "joy-to-the-world", intendedSong: "Betelehemu", longitude: 8, latitude: 9, mapAnchor: "Nigeria",
    scenery: scenery("#23233a", "#92684e", "#4b5140", "round", "flat", false, 1.1, .55, REGIONAL_VEGETATION["west-central-africa"]) },
  { id: "eastern-south-america", name: "Eastern South America", countries: "Brazil · Argentina · Uruguay · Paraguay", songId: "silent-night", longitude: -48, latitude: -16, mapAnchor: "Brazil",
    scenery: scenery("#162c42", "#527b8d", "#315b4d", "palm", "terrace", false, 1.4, 1.3, REGIONAL_VEGETATION["eastern-south-america"]) },
  { id: "andean-south-america", name: "Northern & Andean South America", countries: "Venezuela · Colombia · Ecuador · Peru · Bolivia · Chile", songId: "the-first-noel", intendedSong: "Niño Lindo", longitude: -75, latitude: -10, mapAnchor: "Peru",
    scenery: scenery("#262542", "#7b6a89", "#495052", "round", "gable", false, .75, 2.2, REGIONAL_VEGETATION["andean-south-america"]) },
  { id: "central-america-caribbean", name: "Central America & Caribbean", countries: "Mexico · Guatemala · Costa Rica · Panama · Caribbean destinations", songId: "we-wish-you-a-merry-christmas", intendedSong: "Campana sobre campana", longitude: -102, latitude: 23, mapAnchor: "Mexico",
    scenery: scenery("#142f41", "#537e85", "#46604d", "palm", "flat", false, 1.25, .55, REGIONAL_VEGETATION["central-america-caribbean"]) },
  { id: "north-america", name: "United States & Canada", countries: "Eastern cities to the Pacific · Alaska · Hawaii", songId: "jingle-bells", longitude: -105, latitude: 49, mapAnchor: "Mainland United States / Canada border",
    scenery: scenery("#14273e", "#69869c", "#647d87", "pine", "terrace", true, 1.6, 1.2, REGIONAL_VEGETATION["north-america"]) },
].map(chapter => ({ ...chapter, scenery: { ...chapter.scenery,
  houses: REGIONAL_HOUSES[chapter.id], landmarks: REGIONAL_LANDMARKS[chapter.id] } }));

export type WorldChapter = ChapterDefinition & { index: number; start: number; end: number; song: Carol; notes: readonly Note[]; melody: MelodyMap };
export type WorldCampaign = { chapters: readonly WorldChapter[]; level: PlayableCarol; key: string };

/** Concatenate in source seconds, retaining each edition's complete intro and release.
 * One session and audio timeline own the whole flight, including speed sampling. */
export function compileWorld(songs: readonly Carol[] = carols, definitions = chapterDefinitions): WorldCampaign {
  let start = 0;
  const notes: Note[] = [], automatic: MidiNote[] = [], tracks: MidiTrack[] = [];
  const chapters: WorldChapter[] = definitions.map((definition, index) => {
    const song = songs.find(candidate => candidate.id === definition.songId);
    if (!song?.backing.performance) throw new Error(`Missing world soundtrack: ${definition.songId}`);
    const prefix = `${index + 1}/${definition.id}/`;
    const trackOffset = tracks.length;
    tracks.push(...song.backing.performance.tracks.map(track => ({ ...track, id: trackOffset + track.id })));
    const chapterNotes = song.notes.map(note => ({ ...note, id: prefix + note.id, time: start + note.time, bpm: song.bpm,
      voices: note.voices?.map(voice => ({ ...voice, track: trackOffset + voice.track!, sourceId: prefix + voice.sourceId })) }));
    notes.push(...chapterNotes);
    automatic.push(...song.backing.performance.notes.map(note => ({ ...note, id: prefix + note.id,
      track: trackOffset + note.track, time: start + note.time })));
    // Explicit chapter count-ins allow one continuous performance with changing BPM.
    for (let beat = 0; beat * 60 / song.bpm < song.backing.performance.intro - 1e-8; beat++) {
      automatic.push({ id: `${prefix}count-in/${beat}`, track: -1, channel: 48, program: 0, midi: 37,
        pitch: "C#2", ticks: 0, durationTicks: 0, time: start + beat * 60 / song.bpm,
        duration: .045, velocity: 35, isDrum: true });
    }
    const chapter = { ...definition, index, start, end: start + song.duration, song,
      notes: chapterNotes, melody: new MelodyMap(chapterNotes) };
    start = chapter.end;
    return chapter;
  });
  if (!chapters.length) throw new Error("The world route has no chapters.");
  const key = `${WORLD_EDITION}-${SCORE_VERSION}-lead-${chapters.map(c => `${c.id}:${c.song.id}:${c.song.score.sha256}`).join("|")}`;
  const first = chapters[0].song;
  const level: PlayableCarol = { ...first, id: WORLD_EDITION, title: "World Journey", duration: start, notes,
    fixedNotation: false, challenge: { key, songId: WORLD_EDITION, label: "World Journey · Arranged melody · Normal", difficulty: "normal", selection: DEFAULT_SELECTION },
    backing: { label: "World Journey · source ensembles", events: [], performance: { duration: start, intro: 0,
      bpm: first.bpm, tracks, notes: automatic.sort((a, b) => a.time - b.time) } } };
  validateLevel(level);
  return { chapters, level, key };
}

export function chapterAt(world: WorldCampaign, time: number): WorldChapter {
  return world.chapters.find(chapter => time < chapter.end) ?? world.chapters[world.chapters.length - 1];
}

/** Keep each chapter's pitch projection and keyboard lanes; notes previewing the
 * next chapter use their own projection, while the staff follows the audio clock. */
export class WorldMelodyMap extends MelodyMap {
  private current: MelodyMap;
  private readonly maps = new Map<string, MelodyMap>();
  constructor(readonly world: WorldCampaign) {
    super(world.level.notes);
    this.current = world.chapters[0].melody;
    for (const chapter of world.chapters) for (const note of chapter.notes) this.maps.set(note.id, chapter.melody);
  }
  setTime(time: number): void { this.current = chapterAt(this.world, time).melody; }
  override forNote(note: Note): MelodyMap { return this.maps.get(note.id) ?? this.current; }
  override notationNotes(): readonly Note[] { return this.current.notes; }
  override height(note: Note): number { return this.forNote(note).height(note); }
  override heights(note: Note): readonly number[] { return this.forNote(note).heights(note); }
  override heightForStep(step: number): number { return this.current?.heightForStep(step) ?? super.heightForStep(step); }
  override nearestLane(height: number): number { return this.current.nearestLane(height); }
}
