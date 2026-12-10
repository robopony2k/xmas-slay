import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { worldMarkup } from '../.artifacts/unit/src/world-view.mjs';
import { compileWorld, chapterAt, WorldMelodyMap, chapterDefinitions } from '../.artifacts/unit/src/game/campaign.mjs';
import { carols } from '../.artifacts/unit/src/game/levels.mjs';
import { GameSession } from '../.artifacts/unit/src/game/session.mjs';
import { GameScene } from '../.artifacts/unit/src/game/scene.mjs';
import { FlightController } from '../.artifacts/unit/src/game/flight.mjs';
import { OrchestraCore } from '../.artifacts/unit/src/game/orchestra-core.mjs';
import { PersonalScores, SCORE_STORAGE_KEY } from '../.artifacts/unit/src/game/personal-scores.mjs';

const near = (actual, expected) => assert(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);
const world = compileWorld();

test('rendered chapter pins lie on the bundled SVG land and remain separated', async () => {
  const svg = await readFile('public/maps/world-land.svg', 'utf8');
  const polygons = [...svg.matchAll(/<path d="([^"]+)"/g)].map(([, path]) =>
    [...path.matchAll(/M([^M]+)/g)].map(([, ring]) =>
      [...ring.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(([, x, y]) => [Number(x), Number(y)])));
  const contains = ([x, y], ring) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [a, b] = ring[i], [c, d] = ring[j];
      if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) inside = !inside;
    }
    return inside;
  };
  const markup = worldMarkup(world);
  const pins = [...markup.matchAll(/id="departure-node-(\d+)"[^>]*transform="translate\(([^ ]+) ([^)]+)\)"/g)]
    .map(([, index, x, y]) => ({ chapter: world.chapters[Number(index)], point: [Number(x), Number(y)] }));
  assert.equal(pins.length, 12);
  for (const { chapter, point } of pins) {
    assert(polygons.some(rings => contains(point, rings[0]) && !rings.slice(1).some(ring => contains(point, ring))),
      `${chapter.name}: ${chapter.mapAnchor} must be on the displayed land`);
    for (const other of pins) if (other.chapter !== chapter) {
      assert(Math.hypot(point[0] - other.point[0], point[1] - other.point[1]) > 28, 'numbered pins must not overlap');
    }
  }
  const mainland = world.chapters.find(chapter => chapter.id === 'north-america');
  assert(mainland.longitude > -130 && mainland.longitude < -60 && mainland.latitude > 25,
    'the US/Canada chapter should be represented on the mainland, not near Hawaii');
});

test('the twelve-chapter route preserves every source note, unique repeat identities and complete song durations', () => {
  assert.equal(world.chapters.length, 12);
  assert.equal(Math.round(world.level.duration), 1168);
  assert.equal(world.level.notes.length, 1788);
  assert.equal(new Set(world.level.notes.map(note => note.id)).size, world.level.notes.length);
  assert.equal(world.chapters.filter(chapter => chapter.intendedSong).length, 5);
  const performance = world.level.backing.performance;
  assert.equal(performance.intro, 0, 'chapter count-ins are explicit events, not a second global count-in');
  for (const chapter of world.chapters) {
    const prefix = `${chapter.index + 1}/${chapter.id}/`;
    const automatic = performance.notes.filter(note => note.id.startsWith(prefix) && note.channel !== 48);
    const voices = chapter.notes.flatMap(note => note.voices.map(voice => ({ ...voice, id: voice.sourceId, time: note.time })));
    assert.equal(automatic.length + voices.length, chapter.song.score.sourceNotes);
    assert.equal(new Set([...automatic, ...voices].map(note => note.id)).size, chapter.song.score.sourceNotes);
    for (const [index, note] of chapter.notes.entries()) {
      near(note.time - chapter.start, chapter.song.notes[index].time);
      assert.deepEqual(note.voices.map(voice => [voice.pitch, voice.duration, voice.velocity, voice.program]),
        chapter.song.notes[index].voices.map(voice => [voice.pitch, voice.duration, voice.velocity, voice.program]));
    }
    near(chapter.end - chapter.start, chapter.song.duration);
    assert.equal(chapterAt(world, chapter.start), chapter);
  }
});

test('perfect world flight preserves Spirit and streaks across all borders with one global speed bonus', () => {
  const melody = new WorldMelodyMap(world), session = new GameSession(world.level, melody);
  for (const chapter of world.chapters) {
    for (const note of chapter.notes) {
      melody.setTime(note.time);
      const events = session.advance(note.time, melody.height(note), 1.5);
      assert.equal(events.length, 1);
      assert.equal(events[0].judgment, 'perfect', note.id);
      assert.deepEqual(melody.heights(note), chapter.melody.heights(note));
      if (chapter.index > 0) assert.equal(session.multiplier, 8);
    }
    assert.equal(session.combo, world.chapters.slice(0, chapter.index + 1).reduce((sum, c) => sum + c.notes.length, 0));
  }
  session.finish();
  assert.equal(session.delivered, 1788); assert.equal(session.misses, 0);
  assert.equal(session.bestCombo, 1788); assert.equal(session.averagePrecision, 1);
  near(session.averageApproachSpeed, 1.5); near(session.speedBonus, 2);
  assert.equal(session.finalScore, session.score * 2);
  const frozen = session.finalScore; session.finish();
  assert.equal(session.finalScore, frozen);
});

test('speed samples cross chapter boundaries and weight targets rather than chapter averages', () => {
  const original = carols[0];
  const short = { ...original, id: 'short', duration: .4,
    notes: [{ id: 'one', time: .1, pitch: 'C4', kind: 'fly', voices: [{ pitch: 'C4', duration: .05 }] }],
    backing: { ...original.backing, performance: { ...original.backing.performance, intro: 0, notes: [] } } };
  const tiny = compileWorld([short], chapterDefinitions.slice(0, 2).map(c => ({ ...c, songId: 'short' })));
  const melody = new WorldMelodyMap(tiny), session = new GameSession(tiny.level, melody);
  const h = melody.height(tiny.level.notes[0]);
  session.advance(.1, h, .8); session.advance(.4, h, .8);
  const [event] = session.advance(.5, h, 2);
  near(event.approachSpeed, .92);
  near(session.averageApproachSpeed, (.8 + .92) / 2);
});

test('all-missed world runs finish once without a chapter gate or nonfinite results', () => {
  const session = new GameSession(world.level, new WorldMelodyMap(world));
  session.advance(0, 0, 2);
  for (const chapter of world.chapters) session.advance(chapter.end, 0, 2);
  session.finish();
  assert.equal(session.misses, 1788); assert.equal(session.score, 0); assert.equal(session.finalScore, 0);
  assert.equal(session.resolved.size, 1788); assert.equal(session.averagePrecision, null);
});

test('campaign soundtrack renders every automatic event once without leaking selected melody across repeated songs', () => {
  const starts = [];
  const core = new OrchestraCore({ start: note => starts.push(note), stop() {}, silence() {}, render() {} }, 1000);
  core.setSong(world.level.backing.performance);
  const left = new Float32Array(128), right = new Float32Array(128);
  let song = 0, real = 0;
  while (song < world.level.duration) {
    const rate = real % 8 < 4 ? .8 : 2;
    core.sync(song, real, rate, true); core.render(left, right, real);
    real += .128; song += .128 * rate;
  }
  assert.equal(starts.length, world.level.backing.performance.notes.length);
  assert.equal(new Set(starts.map(note => note.id)).size, starts.length);
  const lead = new Set(world.level.notes.flatMap(note => note.voices.map(voice => voice.sourceId)));
  assert(starts.every(note => !lead.has(note.id)));
});

test('every region and its notation render finite geometry at phone and desktop sizes', () => {
  const ctx = new Proxy({}, { get: (_, key) => key === 'createLinearGradient' || key === 'createRadialGradient'
    ? () => ({ addColorStop() {} }) : (...args) => args.forEach(arg => {
      if (typeof arg === 'number') assert(Number.isFinite(arg), `${key}: invalid geometry`);
    }) });
  const melody = new WorldMelodyMap(world), flight = new FlightController(melody), scene = new GameScene(world.level, {}, flight);
  const session = new GameSession(world.level, melody);
  for (const [width, height] of [[390, 844], [1280, 720]]) {
    scene.resize(width, height); scene.reset(); flight.reset(); flight.begin();
    for (const chapter of world.chapters) {
      melody.setTime(chapter.start + 5); flight.update(.016, chapter.start + 5, 0, 0, true);
      scene.setRegion(chapter.scenery); scene.update(.016, chapter.start + 5, 1, true);
      scene.draw(ctx, session, chapter.start + 5, true);
      assert.equal(flight.phase, 'airborne');
    }
  }
});

test('world editions and storage remain independent of individual carol preferences and records', () => {
  const changed = compileWorld(carols, chapterDefinitions.map((chapter, i) => i === 1 ? { ...chapter, songId: 'silent-night' } : chapter));
  assert.notEqual(world.key, changed.key);
  const values = new Map(), storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const individual = new PersonalScores(['carol'], storage); individual.record('carol', 100);
  const original = values.get(SCORE_STORAGE_KEY);
  const campaign = new PersonalScores([world.key], storage, undefined, 'xmas-slay:world-scores');
  campaign.record(world.key, 250); assert.equal(values.get(SCORE_STORAGE_KEY), original);
  assert.equal(new PersonalScores([world.key], storage, undefined, 'xmas-slay:world-scores').best(world.key), 250);
});
