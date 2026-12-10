import test from 'node:test';
import assert from 'node:assert/strict';
import { ReviewAudio, reviewPerformance } from '../.artifacts/unit/src/game/review-audio.mjs';
import { arrangeSong, DEFAULT_SELECTION } from '../.artifacts/unit/src/game/arrangement.mjs';
import { carols } from '../.artifacts/unit/src/game/levels.mjs';
import { normalizeMix } from '../.artifacts/unit/src/game/audio-mix.mjs';
import { FakeAudioContext, installAudio } from './fake-audio.mjs';

const close = (a, b) => assert(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
const base = arrangeSong(carols[0], { lead: false, tracks: [3] });
const note = (time, midi, duration) => ({ ...base.notes[0], id: `preview-${time}`, time,
  voices: [{ ...base.notes[0].voices[0], sourceId: `preview-${time}`, midi, duration }] });
const level = { ...base, duration: 12, notes: [note(0, 60, 4), note(5, 62, 1), note(10, 64, .5)] };

test('preview performance contains each selected voice once with its source sound and no automatic notes', () => {
  for (const song of carols) {
    const pitched = song.backing.performance.tracks.filter(track => !track.isDrum);
    for (const selection of [DEFAULT_SELECTION, { lead: true, tracks: pitched.map(track => track.id) },
      ...pitched.map(track => ({ lead: false, tracks: [track.id] }))]) {
      const arranged = arrangeSong(song, selection), performance = reviewPerformance(arranged);
      const selected = arranged.notes.flatMap(note => note.voices.map(voice => ({ ...voice, time: note.time })));
      assert.equal(performance.intro, 0, 'no generated count-in');
      assert.equal(performance.notes.length, selected.length);
      assert.equal(new Set(performance.notes.map(note => note.id)).size, selected.length);
      for (let i = 0; i < selected.length; i++) {
        const source = selected[i], preview = performance.notes[i];
        for (const key of ['midi', 'program', 'duration', 'velocity', 'pitch', 'track', 'time']) assert.equal(preview[key], source[key]);
        assert.equal(preview.id, source.sourceId);
        assert.equal(preview.channel, 16 + source.channel, 'selected audio uses the player mix bus');
        assert.equal(preview.isDrum, false);
      }
      const automatic = new Set(arranged.backing.performance.notes.map(note => note.id));
      assert(performance.notes.every(note => !automatic.has(note.id)));
    }
  }
});

test('preview plays selected source audio, integrates speed, pauses, seeks sustains and ends', async t => {
  installAudio(t);
  const player = new ReviewAudio(); t.after(() => player.close());
  const before = FakeAudioContext.instances.length;
  player.setLevel(level, true);
  assert.equal(FakeAudioContext.instances.length, before, 'editing never starts audio');
  await player.play();
  const context = FakeAudioContext.instances.at(-1);
  context.advance(.01);
  assert.deepEqual(context.leadNotes.map(note => note.midi), [60]);
  assert.equal(context.backingNotes.length, 0, 'no backing, drums or count-in');
  assert.equal(context.oscillators.length, 0, 'source instruments use the SoundFont');
  context.advance(.99); close(player.time, 1);
  player.setRate(2); context.advance(.5); close(player.time, 2);
  player.pause(); context.advance(2); close(player.time, 2);
  await player.play();
  assert.equal(context.leadNotes.at(-1).midi, 60, 'resume restores the active sustain');
  player.seek(5); context.advance(.01);
  assert.equal(context.leadNotes.at(-1).midi, 62);
  player.seek(12); player.update();
  assert.equal(player.playing, false); close(player.time, 12);
  await player.play(); close(player.time, 0);
  player.close(); assert.equal(context.state, 'suspended'); assert.equal(player.playing, false);
});

test('changing selected voices keeps the playback position and stops old voices; song changes reset', async t => {
  installAudio(t); const player = new ReviewAudio(); t.after(() => player.close());
  player.setLevel(level, true); await player.play();
  const context = FakeAudioContext.instances.at(-1);
  context.advance(2);
  const replacement = { ...level, notes: [note(0, 72, 4)] };
  player.setLevel(replacement);
  close(player.time, 2); assert.equal(player.playing, true);
  assert.equal(context.leadNotes.at(-1).midi, 72, 'changed instrument selection replaces the sounding sustain');
  player.setLevel(level, true);
  assert.equal(player.playing, false); close(player.time, 0);
  await player.play();
  player.setLevel(null);
  assert.equal(player.playing, false); close(player.time, 0);
});

test('preview respects live Master and Player settings while muting every automatic bus', async t => {
  installAudio(t); let mix = normalizeMix(); mix.master.volume = .37;
  const player = new ReviewAudio(() => mix); t.after(() => player.close());
  player.setLevel(level, true); await player.play();
  const context = FakeAudioContext.instances.at(-1), worklet = context.worklets.at(-1);
  for (const channel of ['accompaniment', 'drums', 'countIn']) {
    assert.deepEqual(worklet.initialMix[channel], { volume: 0, muted: true });
    assert.deepEqual(worklet.mix[channel], { volume: 0, muted: true });
  }
  assert.equal(context.gains.at(-1).gain.events.at(-1).value, .37);
  mix.player.muted = true; mix.master.muted = true; player.update();
  assert.equal(worklet.mix.player.muted, true);
  assert.equal(context.gains.at(-1).gain.events.at(-1).value, 0);
  assert.equal(mix.accompaniment.muted, false, 'preview does not mutate the game mix');
});

test('closing or cancelling during sound-bank initialization cannot start audio later', async t => {
  installAudio(t); const player = new ReviewAudio(); t.after(() => player.close());
  player.setLevel(level, true);
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const pending = player.play();
  const context = FakeAudioContext.instances.at(-1);
  context.audioWorklet.addModule = () => gate;
  for (let i = 0; i < 6; i++) await Promise.resolve();
  assert.equal(player.starting, true);
  player.close(); release(); await pending;
  assert.equal(player.playing, false); assert.equal(player.starting, false);
  assert.equal(context.state, 'suspended');
  assert.equal(context.leadNotes.length, 0);
  await player.play(); assert.equal(player.playing, true, 'cancelled loads can be retried');
});

test('audio interruptions freeze the preview; failed startup reports an error and can retry', async t => {
  installAudio(t); const player = new ReviewAudio(); t.after(() => player.close());
  player.setLevel(level, true);
  const pending = player.play(), context = FakeAudioContext.instances.at(-1);
  context.audioWorklet.addModule = async () => { throw Error('Test audio load failed'); };
  await pending;
  assert.equal(player.playing, false); assert.match(player.message, /load failed/);
  context.audioWorklet.addModule = async () => {};
  await player.play(); context.advance(1); await context.suspend();
  assert.equal(player.playing, false); close(player.time, 1);
  assert.match(player.message, /Audio paused/);
  await player.play(); context.advance(1); close(player.time, 2);
});
