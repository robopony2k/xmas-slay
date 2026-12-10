import imported from "./levels/midi-carols.json";
import { validateLevel, type LevelDefinition } from "./types";
import type { BackingArrangement } from "./rhythm";

export type ScoreCredits = {
  title: string; arranger: string; composer: string; sourceUrl: string; sourcePage: string;
  license: string; rights: string; sha256: string; bpm: number; intro: number; duration: number;
  measures: number; beatsPerBar: number; pickupBeats: number; writtenNotes: number;
  meterBeats: number; beatType: number;
  sourceNotes: number; importedVoices: number; groups: number; chordGroups: number; accents: number;
  licenseUrl?: string; percussionNotes?: number;
  automaticNotes?: number; publicDomainMelody?: boolean;
  ppq?: number;
};
export type Carol = LevelDefinition & { score: ScoreCredits; backing: BackingArrangement };

/** All scores are bundled; selecting a carol never needs a network request. */
export const carols: readonly Carol[] = imported.map((entry, index) => {
  const { id, notes, score } = entry;
  const level: Carol = { id, title: score.title, artist: score.arranger,
    duration: score.duration, bpm: score.bpm, seed: 1337 + index * 97,
    notes: notes as Carol["notes"], score, backing: entry.backing as BackingArrangement };
  validateLevel(level);
  return level;
});
export const jingleBells = carols.find(carol => carol.id === "jingle-bells")!;
