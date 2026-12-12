import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { pianoCarols as carols } from './legacy-levels.mjs';
import { GameSession } from '../.artifacts/unit/src/game/session.mjs';
import { MelodyMap } from '../.artifacts/unit/src/game/melody.mjs';
import { GameScene } from '../.artifacts/unit/src/game/scene.mjs';
import { MusicTransport } from '../.artifacts/unit/src/game/transport.mjs';
import { TUNING } from '../.artifacts/unit/src/game/types.mjs';
import { FakeAudioContext, installAudio } from './fake-audio.mjs';
import { backingEvents } from '../.artifacts/unit/src/game/rhythm.mjs';
import { DRUMS } from '../.artifacts/unit/src/game/percussion.mjs';

const near = (a, b) => assert(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
const value = (text, tag) => text.match(new RegExp(`<${tag}[^>]*>([^<]+)</${tag}>`))?.[1];

// Independent source-side reader for the bundled single-part piano editions.
// Compare sounding attacks, merging tied continuations and simultaneous unisons.
function readSource(xml) {
  assert.equal([...xml.matchAll(/<part\s/g)].length, 1);
  assert.equal([...xml.matchAll(/<divisions>/g)].length, 1);
  const divisions = Number(value(xml, 'divisions'));
  const bpm = Number(xml.match(/<sound[^>]*tempo="([\d.]+)"/)?.[1]);
  const attacks = [], ties = new Map(); let written = 0, position = 0, measures = 0, pickup = 0;
  for (const measure of xml.matchAll(/<measure\b([^>]*)>([\s\S]*?)<\/measure>/g)) {
    let cursor = 0, last = 0, end = 0; measures++;
    for (const element of measure[2].matchAll(/<(note|backup|forward)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
      const duration = Number(value(element[2], 'duration'));
      if (element[1] === 'backup') { cursor -= duration; continue; }
      if (element[1] === 'forward') { cursor += duration; continue; }
      const chord = /<chord\s*\/>/.test(element[2]);
      const at = chord ? last : cursor;
      if (!chord) { last = cursor; cursor += duration; }
      end = Math.max(end, at + duration);
      if (/<rest\b/.test(element[2])) continue;
      written++;
      const alteration = Number(value(element[2], 'alter') ?? 0);
      const pitch = value(element[2], 'step') + ({ '-1': 'b', 0: '', 1: '#' }[alteration]) + value(element[2], 'octave');
      const key = [value(element[2], 'voice'), value(element[2], 'staff'), pitch].join('/');
      const start = /<tie\b[^>]*type="start"/.test(element[2]);
      const stop = /<tie\b[^>]*type="stop"/.test(element[2]);
      const time = (position + at) / divisions * 60 / bpm;
      if (stop) {
        const original = ties.get(key); assert(original, `missing tie start: ${key}`);
        near(original.time + original.duration, time);
        original.duration += duration / divisions * 60 / bpm;
        if (!start) ties.delete(key);
      } else {
        const attack = { time, pitch, duration: duration / divisions * 60 / bpm };
        attacks.push(attack);
        if (start) ties.set(key, attack);
      }
    }
    if (measures === 1 && measure[1].includes('implicit="yes"')) pickup = end / divisions;
    position += end;
  }
  assert.equal(ties.size, 0);
  const unique = new Map();
  for (const attack of attacks) {
    const key = `${attack.time.toFixed(9)}/${attack.pitch}`;
    const previous = unique.get(key);
    if (!previous || previous.duration < attack.duration) unique.set(key, attack);
  }
  return { attacks: [...unique.values()], sourceNotes: attacks.length, written,
    duration: position / divisions * 60 / bpm, bpm, measures, pickup,
    beatsPerBar: Number(value(xml, 'beats')) * 4 / Number(value(xml, 'beat-type')),
    meterBeats: Number(value(xml, 'beats')), beatType: Number(value(xml, 'beat-type')) };
}

test('the archived piano source fixtures remain complete and licensed', async () => {
  const manifest = JSON.parse(await readFile('sources/archive/music/catalog.json', 'utf8'));
  assert.equal(carols.length, 15);
  assert.equal(new Set(carols.map(song => song.id)).size, 15);
  assert.deepEqual(carols.map(song => song.id), manifest.map(song => song.id));
  for (const name of ['Jingle Bells', 'Silent Night', 'Deck the Halls', 'Joy to the World', 'We Wish You a Merry Christmas']) {
    assert(carols.some(song => song.title === name));
  }
});

for (const song of carols.filter(song => song.score.license === 'CC0-1.0')) test(`${song.title}: all source notes, ties, pickups, and durations survive import`, async () => {
  const source = await readFile(`sources/archive/music/${song.id}.musicxml`), xml = source.toString('utf8');
  assert.equal(createHash('sha256').update(source).digest('hex'), song.score.sha256);
  assert.match(xml, /released under CC0 1\.0/);
  const expected = readSource(xml);
  const actual = song.notes.flatMap(note => note.voices.map(voice => ({ time: note.time - song.score.intro, ...voice })));
  const sort = rows => rows.sort((a, b) => a.time - b.time || a.pitch.localeCompare(b.pitch));
  sort(expected.attacks); sort(actual);
  assert.equal(actual.length, expected.attacks.length);
  actual.forEach((note, i) => {
    assert.equal(note.pitch, expected.attacks[i].pitch);
    near(note.time, expected.attacks[i].time); near(note.duration, expected.attacks[i].duration);
  });
  assert.equal(song.score.sourceNotes, expected.sourceNotes);
  assert.equal(song.score.writtenNotes, expected.written);
  assert.equal(song.score.importedVoices, actual.length);
  assert.equal(song.score.measures, expected.measures);
  near(song.duration, expected.duration + song.score.intro);
  near(song.bpm, expected.bpm); near(song.score.pickupBeats, expected.pickup);
  near(song.score.beatsPerBar, expected.beatsPerBar);
  assert.equal(song.score.meterBeats, expected.meterBeats); assert.equal(song.score.beatType, expected.beatType);
});

test('every carol can be completed, scored once per group, and rendered on desktop and phone', () => {
  const ctx = new Proxy({}, { get: (_target, key) => key === 'createLinearGradient' || key === 'createRadialGradient'
    ? () => ({ addColorStop() {} }) : (...args) => {
      for (const arg of args) if (typeof arg === 'number') assert(Number.isFinite(arg), `${key}: invalid geometry`);
    } });
  for (const song of carols) for (const rate of [.8, 2]) {
    const game = new GameSession(song), map = new MelodyMap(song.notes), scene = new GameScene(song, {});
    for (const [i, note] of song.notes.entries()) {
      // Exercise both melody and bass entry points, without collecting individual voices twice.
      const heights = map.heights(note), height = heights[i % heights.length];
      const events = game.advance(note.time, height, rate);
      assert.equal(events.length, 1); assert.equal(events[0].judgment, 'perfect', `${song.id}/${note.id}`);
      assert.equal(game.advance(note.time, height, rate).length, 0);
      for (const y of heights) assert(y >= TUNING.flightTop - 1e-9 && y <= TUNING.flightBottom + 1e-9);
    }
    game.finish(rate); assert.equal(game.delivered, song.notes.length); assert.equal(game.misses, 0);
    for (const [width, height] of [[390, 844], [1280, 720]]) {
      scene.resize(width, height); scene.update(.016, song.duration / 2, rate, true);
      scene.draw(ctx, new GameSession(song), song.duration / 2, true);
    }
  }
});

test('changing songs cancels previous voices and count-ins, preserves master settings, and uses only source percussion', async t => {
  const timers = installAudio(t); const player = new MusicTransport(68, 120);
  await player.play(); t.after(() => player.pause());
  const context = FakeAudioContext.instances.at(-1), instances = FakeAudioContext.instances.length;
  player.volume = .3; player.muted = true;
  player.playDelivery({ note: carols[0].notes[0], judgment: 'perfect', precisionFactor: 1, time: 0 });
  const old = context.oscillators.slice();
  for (const song of carols) {
    const origin = song.score.intro + song.score.pickupBeats * 60 / song.bpm;
    player.setSong(song.duration, song.bpm, song.score.beatsPerBar, origin, song.backing);
    assert.equal(player.paused, true); assert.equal(player.time, 0); assert.equal(player.rate, 1);
    assert.equal(player.volume, .3); assert.equal(player.muted, true);
    await player.play();
    assert(backingEvents(song.backing, song.bpm).filter(event => event.midi === undefined)
      .every(event => event.time < song.score.intro && event.sound === 'tick'));
    const before = context.buffers.length;
    context.advance(origin); timers.tick();
    const downbeat = context.buffers.slice(before).find(node => Math.abs(node.starts[0] - context.currentTime) < 1e-8);
    if (song.backing.events.length) {
      assert(downbeat, `${song.id}: authored percussion is aligned to the score`);
      const firstHit = song.backing.events[0];
      near(downbeat.connections[0].gain.events.find(event => event.kind === 'linear').value,
        DRUMS[firstHit.sound].gain * firstHit.velocity / 127);
    } else {
      assert.equal(downbeat, undefined, `${song.id}: do not fabricate percussion for a piano-only score`);
    }
    player.pause();
  }
  assert.equal(FakeAudioContext.instances.length, instances, 'selection reuses one audio context');
  assert(old.every(node => node.stops.at(-1) <= .008), 'no old melody survives the selection');
  assert.equal(timers.intervals.size, 0);
});
