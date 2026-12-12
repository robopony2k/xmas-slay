import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { legacyJingleBells as jingleBells } from './legacy-levels.mjs';
import { bellTone } from '../.artifacts/unit/src/game/instrument.mjs';

test('every note in the licensed source appears at its exact onset, octave, and length in the playable score', async () => {
  const source = await readFile('sources/archive/music/jingle-bells.musicxml');
  const metadata = JSON.parse(await readFile('src/game/levels/jingle-bells-score.json', 'utf8'));
  assert.equal(createHash('sha256').update(source).digest('hex'), metadata.sha256);
  const xml = source.toString('utf8');
  assert.match(xml, /released under CC0 1\.0/);
  const value = (text, tag) => text.match(new RegExp(`<${tag}[^>]*>([^<]+)</${tag}>`))?.[1];
  const divisions = Number(value(xml, 'divisions'));
  const bpm = Number(xml.match(/<sound[^>]*tempo="([\d.]+)"/)?.[1]);
  const sourceNotes = []; let measureStart = 0, measureCount = 0;
  for (const measure of xml.matchAll(/<measure\b[^>]*>([\s\S]*?)<\/measure>/g)) {
    let cursor = 0, last = 0, end = 0; measureCount++;
    for (const element of measure[1].matchAll(/<(note|backup|forward)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
      const duration = Number(value(element[2], 'duration'));
      if (element[1] === 'backup') { cursor -= duration; continue; }
      if (element[1] === 'forward') { cursor += duration; continue; }
      const chord = /<chord\s*\/>/.test(element[2]);
      const at = chord ? last : cursor;
      if (!chord) { last = cursor; cursor += duration; }
      end = Math.max(end, at + duration);
      if (/<rest\b/.test(element[2])) continue;
      const alteration = Number(value(element[2], 'alter') ?? 0);
      const pitch = value(element[2], 'step') + ({ '-1': 'b', 0: '', 1: '#' }[alteration]) + value(element[2], 'octave');
      sourceNotes.push({ time: 4 + (measureStart + at) / divisions * 60 / bpm,
        pitch, duration: duration / divisions * 60 / bpm });
    }
    measureStart += end;
  }
  const imported = jingleBells.notes.flatMap(note => note.voices.map(voice => ({ time: note.time, ...voice })));
  const sort = rows => rows.sort((a, b) => a.time - b.time || a.pitch.localeCompare(b.pitch));
  assert.deepEqual(sort(imported), sort(sourceNotes), 'count equality alone cannot hide wrong pitches, omitted bass, or retriggered sustains');
  assert.equal(sourceNotes.length, 161); assert.equal(measureCount, 32);
  assert.equal(jingleBells.notes.length, 97);
  assert.equal(jingleBells.notes.filter(note => note.voices.length > 1).length, 32);
  assert.equal(jingleBells.notes.filter(note => note.kind === 'accent').length, 8);
  assert.equal(jingleBells.duration, 4 + measureStart / divisions * 60 / bpm);
  assert.equal(jingleBells.bpm, bpm);
});

test('score voices sound at their written concert pitch and held bass is not retriggered', () => {
  const note = jingleBells.notes[0];
  assert.deepEqual(note.voices.map(voice => voice.pitch), ['G4', 'C3', 'G3']);
  assert.deepEqual(note.voices.map(voice => voice.duration), [.5, 2, 2]);
  const result = { note, judgment: 'perfect', precisionFactor: 1 };
  assert(Math.abs(bellTone(result, 'C3').frequency - 440 * 2 ** ((48 - 69) / 12)) < 1e-9);
  assert.equal(bellTone(result, 'G4').cents, 0);
  // A held bass is present only on its attack, not on each later melody target.
  assert.deepEqual(jingleBells.notes[1].voices.map(voice => voice.pitch), ['E5']);
});
