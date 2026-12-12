import type { Carol } from "./levels";
import type { MidiNote, MidiTrack } from "./rhythm";
import { validateLevel, type Note, type NoteVoice } from "./types";
import { SCORE_VERSION } from "./personal-scores";
import bundledDefaults from "../config/instrument-defaults.json";
import { DIFFICULTIES, difficultyKey, type DifficultyId } from "./difficulty";

export const PARTS_RULES = "parts1";
export type InstrumentSelection = { lead: boolean; tracks: readonly number[] };
export const DEFAULT_SELECTION: InstrumentSelection = { lead: true, tracks: [] };
export const DEFAULTS_STORAGE_KEY = "xmas-slay:level-defaults:v1";
export type InstrumentDefaults = { version: 1; songs: Record<string, { source: string; selection: InstrumentSelection }> };

export function defaultSelection(song: Carol, defaults: InstrumentDefaults = bundledDefaults as InstrumentDefaults): InstrumentSelection {
  try {
    const entry = defaults.version === 1 ? defaults.songs[song.id] : null;
    if (entry?.source === song.score.sha256) return canonicalSelection(song, entry.selection);
  } catch { /* Changed sources and invalid defaults fall back safely. */ }
  return DEFAULT_SELECTION;
}
export type Challenge = { key: string; songId: string; label: string; difficulty: DifficultyId; selection: InstrumentSelection };
export type PlayableCarol = Carol & { challenge: Challenge };

export function trackLabel(track: MidiTrack): string {
  const names: Record<string, string> = { pnoR: "Piano · right hand", pnoL: "Piano · left hand",
    vln1: "Violin I", vln2: "Violin II", vla: "Viola", vc: "Cello", cb: "Bass · pizzicato strings",
    vln: "Pizzicato strings", fl: "Flute", flute: "Flute", glock: "Glockenspiel", hn: "French horn",
    horn: "French horn", harp: "Harp", tpt: "Muted trumpet", timp: "Timpani", drums: "Drum kit" };
  return names[track.name] ?? track.instrument.replace(/\b\w/g, letter => letter.toUpperCase());
}

/** Reconstruct the complete immutable source from the existing lead/backing split. */
export function sourceNotes(song: Carol): readonly MidiNote[] {
  const performance = song.backing.performance!;
  const ppq = song.score.ppq!;
  return [...performance.notes, ...song.notes.flatMap(note => note.voices!.map(voice => ({
    id: voice.sourceId!, track: voice.track!, channel: voice.channel!, program: voice.program!, midi: voice.midi!,
    pitch: voice.pitch, time: note.time, duration: voice.duration, velocity: voice.velocity!, isDrum: false,
    ticks: Math.round((note.time - song.score.intro) * song.bpm / 60 * ppq),
    durationTicks: Math.round(voice.duration * song.bpm / 60 * ppq),
  })))].sort((a, b) => a.ticks - b.ticks || a.track - b.track || a.midi - b.midi);
}

export function canonicalSelection(song: Carol, selection: InstrumentSelection): InstrumentSelection {
  if (typeof selection.lead !== "boolean" || !Array.isArray(selection.tracks)) throw new Error("Choose playable instruments.");
  const tracks = [...new Set(selection.tracks)].sort((a, b) => a - b);
  if (tracks.some(id => !Number.isInteger(id) || !song.backing.performance?.tracks.some(track => track.id === id && !track.isDrum))) {
    throw new Error("Only this song's pitched instruments can be selected.");
  }
  if (!selection.lead && !tracks.length) throw new Error("Choose at least one playable part.");
  return { lead: selection.lead, tracks };
}

export function challengeFor(song: Carol, selection: InstrumentSelection, difficulty: DifficultyId = "normal"): Challenge {
  selection = canonicalSelection(song, selection);
  const mask = selection.tracks.reduce((bits, id) => bits + 2 ** id, 0);
  const label = [...(selection.lead ? ["Arranged melody"] : []), ...selection.tracks.map(id =>
    trackLabel(song.backing.performance!.tracks.find(track => track.id === id)!))].join(" + ");
  return { key: difficultyKey(`${song.id}-${song.score.sha256.slice(0, 16)}-${SCORE_VERSION}-${PARTS_RULES}-${selection.lead ? "l" : "p"}${mask.toString(16)}`, difficulty),
    songId: song.id, label: `${label} · ${DIFFICULTIES[difficulty].label}`, difficulty, selection };
}

/** Decode only identities for the current source edition and arrangement rules. */
export function challengeFromKey(songs: readonly Carol[], key: string): Challenge | null {
  for (const song of songs) {
    const prefix = `${song.id}-${song.score.sha256.slice(0, 16)}-${SCORE_VERSION}-${PARTS_RULES}-`;
    if (!key.startsWith(prefix)) continue;
    const match = /^([lp])([0-9a-f]+)(?:-difficulty1-(easy|hard|expert))?$/.exec(key.slice(prefix.length));
    if (!match || match[2].length > 4) return null;
    const mask = parseInt(match[2], 16);
    const tracks = song.backing.performance!.tracks.filter(track => (mask & 2 ** track.id) !== 0).map(track => track.id);
    try {
      const challenge = challengeFor(song, { lead: match[1] === "l", tracks }, (match[3] ?? "normal") as DifficultyId);
      return challenge.key === key ? challenge : null;
    } catch { return null; }
  }
  return null;
}

/** Only the released setup is eligible; browser-saved defaults have no authority. */
export function defaultChallenge(songs: readonly Carol[], key: string): boolean {
  const challenge = challengeFromKey(songs, key);
  const song = songs.find(song => song.id === challenge?.songId);
  return !!song && key === challengeFor(song, defaultSelection(song), challenge!.difficulty).key;
}

export function arrangeSong(song: Carol, selection: InstrumentSelection, difficulty: DifficultyId = "normal"): PlayableCarol {
  const challenge = challengeFor(song, selection, difficulty);
  if (challenge.selection.lead && !challenge.selection.tracks.length) return { ...song, challenge };
  const all = sourceNotes(song), selectedTracks = new Set(challenge.selection.tracks);
  const originalLead = new Set(song.notes.flatMap(note => note.voices!.map(voice => voice.sourceId!)));
  const selected = all.filter(note => !note.isDrum && (selectedTracks.has(note.track) || challenge.selection.lead && originalLead.has(note.id)));
  const ids = new Set(selected.map(note => note.id)), groups = new Map<number, MidiNote[]>();
  for (const note of selected) {
    if (!groups.has(note.ticks)) groups.set(note.ticks, []);
    groups.get(note.ticks)!.push(note);
  }
  const ticks = [...groups.keys()].sort((a, b) => a - b);
  const phrase = song.score.ppq! * song.score.beatsPerBar * 4;
  const notes: Note[] = ticks.map((tick, index) => {
    const voices = groups.get(tick)!.slice().sort((a, b) =>
      Number(challenge.selection.lead && originalLead.has(b.id)) - Number(challenge.selection.lead && originalLead.has(a.id)) ||
      a.track - b.track || b.midi - a.midi);
    return { id: `${challenge.key}-${index}`, time: voices[0].time, pitch: voices[0].pitch,
      kind: index === ticks.length - 1 || Math.floor((ticks[index + 1] ?? tick) / phrase) > Math.floor(tick / phrase) ? "accent" : "fly",
      voices: voices.map(({ id, pitch, duration, program, velocity, midi, channel, track }): NoteVoice =>
        ({ sourceId: id, pitch, duration, program, velocity, midi, channel, track })) };
  });
  const automatic = all.filter(note => !ids.has(note.id));
  const result: PlayableCarol = { ...song, challenge, notes, fixedNotation: true,
    score: { ...song.score, importedVoices: selected.length, automaticNotes: automatic.length, groups: notes.length,
      chordGroups: notes.filter(note => note.voices!.length > 1).length, accents: notes.filter(note => note.kind === "accent").length },
    backing: { ...song.backing, performance: { ...song.backing.performance!, notes: automatic } } };
  validateLevel(result);
  return result;
}

export class InstrumentPreferences {
  constructor(private readonly storage: Storage | null) {}
  loadDefault(song: Carol): InstrumentSelection {
    try {
      const saved = JSON.parse(this.storage?.getItem(DEFAULTS_STORAGE_KEY) ?? "null") as InstrumentDefaults | null;
      if (saved?.version === 1 && saved.songs?.[song.id]?.source === song.score.sha256) {
        return canonicalSelection(song, saved.songs[song.id].selection);
      }
    } catch { /* Invalid local defaults use the bundled setup. */ }
    return defaultSelection(song);
  }
  saveDefault(song: Carol, selection: InstrumentSelection): boolean {
    selection = canonicalSelection(song, selection);
    try {
      if (!this.storage) return false;
      let saved: InstrumentDefaults;
      try { saved = JSON.parse(this.storage.getItem(DEFAULTS_STORAGE_KEY) ?? "null"); }
      catch { saved = { version: 1, songs: {} }; }
      if (saved?.version !== 1 || !saved.songs || typeof saved.songs !== "object" || Array.isArray(saved.songs)) saved = { version: 1, songs: {} };
      saved.songs[song.id] = { source: song.score.sha256, selection };
      this.storage.setItem(DEFAULTS_STORAGE_KEY, JSON.stringify(saved));
      this.save(song, selection);
      return true;
    } catch { return false; }
  }
  exportDefaults(songs: readonly Carol[]): InstrumentDefaults {
    return { version: 1, songs: Object.fromEntries(songs.map(song => [song.id,
      { source: song.score.sha256, selection: this.loadDefault(song) }])) };
  }
  load(song: Carol): InstrumentSelection {
    try {
      const saved = JSON.parse(this.storage?.getItem(`xmas-slay:instruments:${song.id}`) ?? "null");
      if (saved?.source === song.score.sha256) return canonicalSelection(song, saved.selection);
    } catch { /* Missing, old or invalid preferences fall back to the arranged melody. */ }
    return this.loadDefault(song);
  }
  save(song: Carol, selection: InstrumentSelection): void {
    selection = canonicalSelection(song, selection);
    try { this.storage?.setItem(`xmas-slay:instruments:${song.id}`, JSON.stringify({ source: song.score.sha256, selection })); }
    catch { /* Playing and per-visit settings still work when browser saving is unavailable. */ }
  }
}
