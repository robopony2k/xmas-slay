import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewSong, reviewWindow, reviewTime } from '../.artifacts/unit/src/game/song-review.mjs';
import { InstrumentPreferences, DEFAULTS_STORAGE_KEY, DEFAULT_SELECTION, defaultSelection, arrangeSong } from '../.artifacts/unit/src/game/arrangement.mjs';
import { carols } from '../.artifacts/unit/src/game/levels.mjs';

const note = time => ({ id: String(time), time, pitch: 'C4', kind: 'fly', voices: [{ pitch: 'C4', duration: 10 }] });

test('review includes intro and ending waits and measures target attacks despite sustained notes', () => {
  const result = reviewSong([note(4), note(5), note(10)], 15);
  assert.deepEqual(result.gaps, [
    { start: 0, end: 4, duration: 4, kind: 'intro' },
    { start: 5, end: 10, duration: 5, kind: 'between' },
    { start: 10, end: 15, duration: 5, kind: 'outro' },
  ]);
  assert.equal(result.minInterval, 1);
  assert.equal(result.longestGap, 5);
  assert.equal(result.averageRate, .2);
  assert.equal(result.peakRate, .4);
  assert.equal(result.peakStart, 4);
  assert.equal(result.density.reduce((sum, bin) => sum + bin.count, 0), 3);
});

test('speed changes real-time density, interval and gap threshold while source times stay fixed', () => {
  const notes = [note(4), note(5), note(10)];
  const fast = reviewSong(notes, 15, 2);
  assert.equal(fast.gaps.length, 0);
  assert.equal(fast.longestGap, 2.5);
  assert.equal(fast.minInterval, .5);
  assert.equal(fast.averageRate, .4);
  assert.equal(fast.peakRate, .6);
  assert.deepEqual(fast.density, reviewSong(notes, 15).density);
  assert.equal(reviewSong(notes, 15, .8).gaps[0].duration, 5);
});

test('peak window is rolling and half-open; chords count as one target', () => {
  const notes = [note(1.9), note(2), note(2.1), note(6.9), note(7)];
  const result = reviewSong(notes, 12);
  assert.equal(result.peakRate, 3 / 5);
  assert.equal(reviewSong([note(0), note(0), note(1)], 2).averageRate, 1);
  assert.equal(reviewSong([note(2)], 8).minInterval, 0);
  assert.deepEqual(reviewSong([], 8).gaps, [{ start: 0, end: 8, duration: 8, kind: 'intro' }]);
  for (const [duration, rate] of [[0, 1], [8, 0], [8, Infinity]]) assert.throws(() => reviewSong(notes, duration, rate));
});

test('review windows and timestamp labels cover exact beginning and end', () => {
  assert.deepEqual(reviewWindow(120, 0, 12), { start: 0, end: 12 });
  assert.deepEqual(reviewWindow(120, 45, 12), { start: 39, end: 51 });
  assert.deepEqual(reviewWindow(120, 120, 12), { start: 108, end: 120 });
  assert.deepEqual(reviewWindow(120, 45, 200), { start: 0, end: 120 });
  assert.equal(reviewTime(59.96), '1:00.0');
});

test('all songs and pitched tracks review the exact arranged groups without modifying chart data', () => {
  for (const song of carols) {
    for (const selection of [DEFAULT_SELECTION, ...song.backing.performance.tracks.filter(track => !track.isDrum).map(track => ({ lead: false, tracks: [track.id] }))]) {
      const level = arrangeSong(song, selection), before = JSON.stringify(level.notes);
      for (const rate of [.8, 1, 2]) {
        const result = reviewSong(level.notes, level.duration, rate);
        assert.equal(result.density.reduce((sum, bin) => sum + bin.count, 0), level.notes.length);
        assert(result.peakRate >= result.averageRate - 1e-8);
        assert(result.gaps.every(gap => gap.start >= 0 && gap.end <= level.duration && gap.duration >= 3 - 1e-8));
      }
      assert.equal(JSON.stringify(level.notes), before);
    }
  }
});

test('saved defaults survive reload, remain per-song and export a source-validated shared config', () => {
  const data = new Map(), storage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  const preferences = new InstrumentPreferences(storage), a = carols[0], b = carols[1], selected = { lead: false, tracks: [3] };
  assert.equal(preferences.saveDefault(a, selected), true);
  assert.deepEqual(new InstrumentPreferences(storage).loadDefault(a), selected);
  assert.deepEqual(preferences.load(a), selected);
  assert.deepEqual(preferences.loadDefault(b), DEFAULT_SELECTION);
  const exported = preferences.exportDefaults(carols);
  assert.equal(Object.keys(exported.songs).length, carols.length);
  assert.deepEqual(defaultSelection(a, exported), selected);
  assert.deepEqual(defaultSelection({ ...a, score: { ...a.score, sha256: 'changed' } }, exported), DEFAULT_SELECTION);
  data.set(DEFAULTS_STORAGE_KEY, '{broken');
  assert.deepEqual(preferences.loadDefault(a), DEFAULT_SELECTION);
  assert.equal(preferences.saveDefault(b, DEFAULT_SELECTION), true, 'malformed local defaults recover on explicit save');
  assert.equal(new InstrumentPreferences(null).saveDefault(a, selected), false);
  assert.equal(new InstrumentPreferences({ getItem() { throw Error('blocked'); }, setItem() { throw Error('blocked'); } }).saveDefault(a, selected), false);
});
