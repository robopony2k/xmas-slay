import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { MusicTransport } from '../.artifacts/unit/src/game/transport.mjs';
import { BellInstrument, MUSIC, bellTone } from '../.artifacts/unit/src/game/instrument.mjs';
import { FakeAudioContext, installAudio } from './fake-audio.mjs';
import { backingEvents } from '../.artifacts/unit/src/game/rhythm.mjs';
import { GameSession } from '../.artifacts/unit/src/game/session.mjs';

const delivery = (id = 'one', judgment = 'perfect', precisionFactor = 1, time = 0, pitch = 'A5') => ({
  note: { id, kind: 'fly', pitch, time }, judgment, precisionFactor, time,
});
const close = (a, b) => assert(Math.abs(a - b) < 1e-8, `${a} != ${b}`);

test('real missed-note return deliveries play now in reverse order through both audio paths, then stay consumed', async t => {
  installAudio(t);
  for (const midi of [false, true]) {
    const notes = [1, 1.1].map((time, i) => ({ id: `return-${i}`, time, pitch: 'A4', kind: i ? 'accent' : 'fly',
      voices: [{ pitch: 'A4', midi: 69, duration: .5, program: i ? 9 : 0, velocity: 90, channel: 0 }] }));
    const level = { id: 'returns', title: 'Returns', artist: 'Test', duration: 5, bpm: 120, seed: 1, notes };
    const backing = { label: 'Test', events: [], ...(midi ? { performance: { duration: 5, intro: 0, bpm: 120, tracks: [], notes: [] } } : {}) };
    const player = new MusicTransport(5, 120, 4, 0, backing); await player.play();
    t.after(() => player.pause());
    const context = FakeAudioContext.instances.at(-1), game = new GameSession(level);
    const y = game.melody.height(notes[0]);
    context.advance(1.4);
    game.advance(player.time, y + .2).forEach(hit => player.playDelivery(hit));
    assert.equal(context.oscillators.length + context.leadNotes.length, 0);
    context.advance(.02); game.advance(player.time, y, 1, 1.4);
    context.advance(.02);
    const hits = game.advance(player.time, y, 1, .9);
    assert.deepEqual(hits.map(hit => hit.note.id), ['return-1', 'return-0']);
    for (const hit of hits) { player.playDelivery(hit); player.playDelivery(hit); }
    const sounded = midi ? context.leadNotes : context.oscillators.filter((_, i) => i % 4 === 0);
    assert.equal(sounded.length, 2);
    const expectedCents = bellTone(hits[0]).cents;
    assert(expectedCents < 0);
    assert(sounded.every(note => (midi ? note.cents : note.detune.value) === expectedCents));
    if (midi) assert.deepEqual(sounded.map(note => note.program), [9, 0]);
    else assert(sounded.every(note => note.starts[0] === context.currentTime), 'old chart time cannot silence a fresh return contact');
    player.pause(); await player.play();
    hits.forEach(hit => player.playDelivery(hit));
    assert.equal(midi ? context.leadNotes.length : context.oscillators.length / 4, 2);
    player.pause();
  }
});

test('contact pitch error follows accuracy continuously across Perfect and Good; roofs vary and misses are silent', () => {
  close(bellTone(delivery()).frequency, 440);
  const precision = [1, .99, .9, .75, .5, .25];
  const tones = precision.map(p => bellTone(delivery('one', 'good', p)));
  assert(tones.every(t => t.cents <= 0 && t.cents >= -40));
  assert(tones.every((t, i) => !i || t.cents < tones[i - 1].cents));
  precision.forEach((p, i) => close(bellTone(delivery('one', 'perfect', p)).cents, tones[i].cents));
  const roofs = [.035, .045, .06].map(heightError => bellTone({ ...delivery('one', 'roof', 0), heightError }));
  assert(roofs.every((t, i) => !i || t.cents < roofs[i - 1].cents));
  close(roofs[0].cents, -40); close(roofs.at(-1).cents, -65);
  const roof = bellTone(delivery('one', 'roof', 0));
  assert.equal(roof.cents, -65); assert.equal(roof.gain, MUSIC.bellGain / 2);
  assert.equal(bellTone(delivery('one', 'miss', 0)), null);
  assert.equal(bellTone({ ...delivery(), note: null }), null);
  close(bellTone(delivery('one', 'perfect', 1, 0, 'Bb5')).frequency,
    bellTone(delivery('one', 'perfect', 1, 0, 'A#5')).frequency);
});

test('ordinary and accent contacts sound once; misses stay silent until a real return contact', async t => {
  installAudio(t);
  const before = FakeAudioContext.instances.length;
  const player = new MusicTransport(15); await player.load();
  assert.equal(FakeAudioContext.instances.length, before, 'loading must not construct audio before a gesture');
  await player.play(); t.after(() => player.pause());
  const context = FakeAudioContext.instances.at(-1);
  assert.equal(context.oscillators.length, 0, 'the backing has no automatic pitched notes');
  for (const kind of ['fly', 'accent']) {
    const hit = delivery(kind); hit.note.kind = kind;
    player.playDelivery(hit); player.playDelivery(hit);
  }
  assert.equal(context.oscillators.length, 8);
  player.playDelivery(delivery('miss', 'miss'));
  player.playDelivery({ ...delivery(), note: null });
  assert.equal(context.oscillators.length, 8);
  player.playDelivery(delivery('miss', 'good', .5));
  player.playDelivery(delivery('miss', 'good', .5));
  assert.equal(context.oscillators.length, 12, 'the recovered miss plays exactly once');
  player.playDelivery(delivery('good', 'good', .5));
  assert(context.oscillators.at(-1).detune.value < 0);
  player.playDelivery(delivery('roof', 'roof', 0));
  assert.equal(context.oscillators.at(-1).detune.value, -65);
  player.pause(); player.playDelivery(delivery('paused'));
  assert.equal(context.oscillators.length, 20);
  await player.play(); player.playDelivery(delivery('fly'));
  assert.equal(context.oscillators.length, 20, 'resume never replays an already contacted note');
  player.reset(); await player.play(); player.playDelivery(delivery('fly'));
  assert.equal(context.oscillators.length, 24, 'restart clears contact history');
});

test('one audio clock integrates elapsed rates, freezes on pause, and resets to cruise', async t => {
  installAudio(t); const player = new MusicTransport(1000);
  await player.play(); t.after(() => player.pause());
  const context = FakeAudioContext.instances.at(-1);
  let expected = 0;
  for (const [axis, target] of [[1, 2], [-1, .8], [0, 1], [.5, 1.5], [-.5, .9], [4, 2], [-4, .8]]) {
    for (let i = 0; i < 100; i++) {
      expected += player.rate / 60; context.advance(1 / 60); player.updateRate(axis, 1 / 60);
      close(player.time, expected);
    }
    assert.equal(player.rate, target);
  }
  player.pause(); const paused = player.time; context.advance(5); close(player.time, paused);
  await player.play(); context.advance(.1); close(player.time, paused + .1 * player.rate);
  player.reset(); assert.equal(player.time, 0); assert.equal(player.rate, 1);
});

test('one grouped contact plays all concurrent tones with individual written durations, exactly once', async () => {
  const context = new FakeAudioContext(); await context.resume();
  const instrument = new BellInstrument(context);
  const hit = delivery('chord', 'good', .5);
  hit.note.voices = [{ pitch: 'A5', duration: .5 }, { pitch: 'C6', duration: 1 }, { pitch: 'E6', duration: 2 }];
  instrument.playDelivery(hit, 2); instrument.playDelivery(hit, 2);
  assert.equal(context.oscillators.length, 12);
  const roots = context.oscillators.filter((_, i) => i % 4 === 0);
  assert.equal(new Set(roots.map(root => root.frequency.value)).size, 3);
  assert(roots.every(root => root.starts[0] === 0), 'the chord attacks together');
  assert.equal(new Set(roots.map(root => root.detune.value)).size, 1, 'one contact quality detunes the whole chord');
  assert.deepEqual(roots.map(root => root.stops.at(-1)), [.25, .5, 1]);
  context.advance(.1); instrument.setRate(.8);
  roots.forEach((root, i) => close(root.stops.at(-1), .1 + (hit.note.voices[i].duration - .2) / .8));
  const missed = { ...hit, note: { ...hit.note, id: 'missed-chord' }, judgment: 'miss' };
  instrument.playDelivery(missed, 1); assert.equal(context.oscillators.length, 12);
  instrument.reset(); instrument.playDelivery(hit, 1); assert.equal(context.oscillators.length, 24);
});

test('backing stays on song beats through rate changes, pauses, and stalls', async t => {
  const timers = installAudio(t);
  const backing = { label: 'Explicit source event fixture', events: Array.from({ length: 30 }, (_, i) =>
    ({ time: i * .5, duration: .1, sound: 'kick', velocity: 90 })) };
  const player = new MusicTransport(15, 120, 4, 0, backing);
  await player.play(); t.after(() => player.pause());
  const context = FakeAudioContext.instances.at(-1);
  assert.equal(context.buffers[0].starts[0], 0);
  context.advance(.41); timers.tick();
  const pending = context.buffers.at(-1); close(pending.starts[0], .5);
  player.updateRate(1, 10); assert.equal(player.rate, 2);
  assert.equal(pending.stops.at(-1), .41, 'old future beat is canceled');
  const replacement = context.buffers.at(-1); close(replacement.starts[0], .455);
  context.advance(.045); timers.tick(); player.pause();
  context.advance(3); await player.play();
  const count = context.buffers.length; timers.tick();
  assert.equal(context.buffers.length, count, 'a just-played pulse does not repeat on resume');
  context.advance(2.13); const before = context.buffers.length; timers.tick();
  assert(context.buffers.length - before <= 3, 'stalls never catch up missed steps');
  for (const node of context.buffers.slice(before)) assert(node.starts[0] >= context.currentTime);
  player.pause(); assert.equal(timers.intervals.size, 0);
  assert.equal(context.oscillators.length, 0, 'all-missed passages leave only unpitched rhythm');
});

test('tempo retimes decay without changing pitch; voice stealing releases the oldest contact', async () => {
  const context = new FakeAudioContext(); await context.resume();
  const instrument = new BellInstrument(context);
  instrument.playDelivery(delivery(), .8);
  const source = context.oscillators[0]; close(source.stops.at(-1), MUSIC.decay / .8);
  context.advance(.1); instrument.setRate(2);
  close(source.stops.at(-1), .1 + (MUSIC.decay - .08) / 2);
  assert.equal(source.frequency.value, 440); assert.equal(source.detune.value, 0);
  for (let i = 0; i < MUSIC.maxVoices; i++) instrument.playDelivery(delivery(String(i)), 1);
  assert.equal(source.stops.at(-1), context.currentTime + MUSIC.release);
  assert.equal(instrument.voices.size, MUSIC.maxVoices);
  context.advance(1); assert.equal(instrument.voices.size, 0, 'finished nodes are disconnected and discarded');
  assert(context.oscillators.every(node => node.disconnected));
});

test('master volume and mute cover both music buses; interruptions and completion silence everything', async t => {
  installAudio(t); const player = new MusicTransport(15);
  player.volume = .3; player.muted = true;
  await player.play(); t.after(() => player.pause());
  const context = FakeAudioContext.instances.at(-1), master = context.gains[0];
  assert.equal(master.gain.events.at(-1).value, 0);
  player.muted = false; assert.equal(master.gain.events.at(-1).value, .3);
  player.volume = 0; assert.equal(master.gain.events.at(-1).value, 0);
  player.playDelivery(delivery());
  context.advance(.1); let interruptions = 0;
  player.addEventListener('interrupted', () => interruptions++);
  await context.suspend(); assert.equal(interruptions, 1); assert.equal(player.paused, true);
  const frozen = player.time; await player.play(); close(player.time, frozen);
  context.advance(1); const count = context.oscillators.length;
  player.playDelivery(delivery('stale', 'perfect', 1, .2));
  assert.equal(context.oscillators.length, count, 'old contacts cannot become a catch-up chord');
  let ended = 0; player.addEventListener('ended', () => ended++);
  context.advance(20); player.update(); player.update();
  assert.equal(ended, 1); assert.equal(player.time, 15); assert.equal(player.paused, true);
  player.playDelivery(delivery('cleanup', 'perfect', 1, 15));
  assert.equal(context.oscillators.length, count);
});

test('unsupported audio and resume failure remain retryable', async t => {
  installAudio(t); const player = new MusicTransport(15);
  globalThis.AudioContext = undefined;
  await assert.rejects(player.load(), /doesn't support/);
  globalThis.AudioContext = FakeAudioContext;
  await player.load();
  const original = FakeAudioContext.prototype.resume;
  t.mock.method(FakeAudioContext.prototype, 'resume', () => Promise.reject(new Error('blocked')));
  await assert.rejects(player.play(), /blocked/); assert.equal(player.paused, true);
  FakeAudioContext.prototype.resume = original;
  await player.play(); player.pause();
});

test('complete chart contact audio and backing remain bounded at 30/60/120 FPS and changing tempo', async t => {
  const timers = installAudio(t);
  const notes = JSON.parse(await readFile('src/game/levels/jingle-bells.json', 'utf8'));
  const score = JSON.parse(await readFile('src/game/levels/jingle-bells-score.json', 'utf8'));
  for (const [fps, mode] of [[30, 'perfect'], [60, 'mixed'], [120, 'miss']]) {
    const player = new MusicTransport(score.duration, score.bpm); await player.play();
    const context = FakeAudioContext.instances.at(-1);
    let index = 0, sounded = 0, ended = 0;
    player.addEventListener('ended', () => ended++);
    while (!player.paused) {
      context.advance(1 / fps); timers.tick(); player.update();
      while (index < notes.length && notes[index].time <= player.time) {
        const note = notes[index];
        const judgment = mode === 'mixed' ? ['perfect', 'good', 'roof', 'miss'][index % 4] : mode;
        const result = { ...delivery(note.id, judgment, judgment === 'good' ? .5 : 1, note.time), note };
        player.playDelivery(result); player.playDelivery(result);
        if (judgment !== 'miss') sounded += note.voices?.length ?? 1;
        index++;
      }
      const axis = player.time < 30 ? -1 : player.time < 60 ? 0 : 1;
      player.updateRate(axis, 1 / fps);
      assert(player.instrument.voices.size <= MUSIC.maxVoices);
      assert(player.instrument.pulses.size < 12, 'active and scheduled percussion remain bounded during a full run');
    }
    assert.equal(index, notes.length); assert.equal(ended, 1);
    assert.equal(context.oscillators.length, sounded * 4, 'no automatic notes, duplicate contacts, or valid contacts dropped');
    const heardPulses = context.buffers.filter(node => node.stops.at(-1) >= node.starts[0]);
    const expected = backingEvents(player.backing, player.bpm).length;
    assert.equal(heardPulses.length, expected, 'every arranged percussion attack plays once, with none skipped or doubled');
    assert.equal(timers.intervals.size, 0);
  }
});
