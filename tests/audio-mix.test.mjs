import test from 'node:test';
import assert from 'node:assert/strict';
import { AudioPreferences, AUDIO_STORAGE_KEY, normalizeMix } from '../.artifacts/unit/src/game/audio-mix.mjs';
import { MusicTransport } from '../.artifacts/unit/src/game/transport.mjs';
import { carols } from '../.artifacts/unit/src/game/levels.mjs';
import { installAudio, FakeAudioContext } from './fake-audio.mjs';

test('audio preferences persist independent levels and mute, with robust defaults for bad storage', () => {
  const saved = new Map(), storage = { getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value) };
  const preferences = new AudioPreferences(storage), mix = preferences.load();
  assert.deepEqual(Object.values(mix).map(level => level.volume), [.75, 1, .45, .35, .5]);
  mix.player = { volume: .7, muted: true }; mix.drums.volume = 0;
  preferences.save(mix); assert.deepEqual(new AudioPreferences(storage).load(), mix);
  saved.set(AUDIO_STORAGE_KEY, '{broken'); assert.deepEqual(preferences.load(), normalizeMix());
  saved.set(AUDIO_STORAGE_KEY, JSON.stringify({ player: { volume: 3, muted: true }, drums: { volume: 'no' }, master: { volume: -.2 } }));
  const repaired = preferences.load(); assert.equal(repaired.player.volume, 1); assert.equal(repaired.player.muted, true);
  assert.equal(repaired.master.volume, 0); assert.equal(repaired.drums.volume, .35);
  const unavailable = new AudioPreferences({ getItem() { throw Error(); }, setItem() { throw Error(); } });
  assert.deepEqual(unavailable.load(), normalizeMix()); assert.doesNotThrow(() => unavailable.save(mix));
  assert.deepEqual(new AudioPreferences(null).load(), normalizeMix());
});

test('legacy bell buses separate player, drums and count-in without rescheduling voices', async t => {
  installAudio(t);
  const player = new MusicTransport(20, 120, 4, 0, { label: 'fixture', countInEnd: 1, events: [
    { time: 0, duration: .1, sound: 'kick', velocity: 80 },
  ] });
  player.setChannelVolume('player', .8); player.setChannelMuted('drums', true);
  await player.play(); t.after(() => player.pause());
  const context = FakeAudioContext.instances.at(-1), [master, lead, drums, countIn] = context.gains;
  assert.equal(master.gain.events.at(-1).value, .75); assert.equal(lead.gain.events.at(-1).value, .8);
  assert.equal(drums.gain.events.at(-1).value, 0); assert.equal(countIn.gain.events.at(-1).value, .5);
  assert.equal(drums.gain.events[0].kind, 'set', 'saved mute is applied instantly before the first attack');
  assert.equal(context.buffers[0].connections[0].connections[0], countIn);
  assert.equal(context.buffers[1].connections[0].connections[0], drums);
  player.playDelivery({ note: { id: 'held', pitch: 'A5', time: 0 }, judgment: 'perfect', precisionFactor: 1, time: 0 });
  const starts = context.oscillators.length, position = player.time;
  player.setChannelMuted('player', true); assert.equal(lead.gain.events.at(-1).value, 0);
  player.muted = true; player.setChannelMuted('player', false);
  assert.equal(master.gain.events.at(-1).value, 0); assert.equal(player.mix.player.volume, .8);
  assert.equal(lead.gain.events.at(-1).value, .8); player.muted = false;
  assert.equal(master.gain.events.at(-1).value, .75); assert.equal(context.oscillators.length, starts);
  assert.equal(player.time, position);
  player.reset(); assert.equal(player.mix.drums.muted, true);
});

test('orchestra receives pre-start and live mix changes, retaining them across song changes and interruption', async t => {
  installAudio(t); const song = carols[0];
  const player = new MusicTransport(song.duration, song.bpm, 4, 0, song.backing);
  player.setChannelVolume('accompaniment', .2); player.setChannelMuted('countIn', true);
  await player.play(); t.after(() => player.pause());
  const context = FakeAudioContext.instances.at(-1), node = context.worklets[0];
  assert.equal(node.initialMix.countIn.muted, true, 'saved mute reaches the processor at initialization');
  assert.equal(node.mix.accompaniment.volume, .2); assert.equal(node.mix.countIn.muted, true);
  player.setChannelMuted('player', true); assert.equal(node.mix.player.muted, true);
  const snapshot = player.mix; snapshot.player.volume = .01; assert.equal(player.mix.player.volume, 1);
  player.setSong(carols[1].duration, carols[1].bpm, 4, 0, carols[1].backing);
  await player.play(); assert.equal(node.mix.player.muted, true); assert.equal(node.mix.accompaniment.volume, .2);
  await context.suspend(); assert.equal(player.paused, true);
  await player.play(); assert.equal(node.mix.countIn.muted, true);
  player.setMix(normalizeMix()); assert.deepEqual(node.mix, normalizeMix());
});
