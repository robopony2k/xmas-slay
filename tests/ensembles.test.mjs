import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { carols } from '../.artifacts/unit/src/game/levels.mjs';
import { BellInstrument } from '../.artifacts/unit/src/game/instrument.mjs';
import { FakeAudioContext } from './fake-audio.mjs';

// Independent binary reader: compare the actual downloaded source, not a second
// serialization of the importer's event list. Covers running status and note-off 0.
function sourceNotes(data) {
  assert.equal(data.toString('ascii', 0, 4), 'MThd');
  const ppq = data.readUInt16BE(12), tracks = data.readUInt16BE(10);
  let offset = 8 + data.readUInt32BE(4), tempo, meter, end = 0;
  const notes = [];
  for (let track = 0; track < tracks; track++) {
    assert.equal(data.toString('ascii', offset, offset+4), 'MTrk');
    const length = data.readUInt32BE(offset+4);
    let pos = offset+8, tick = 0, status;
    const limit = pos+length, active = new Map(), program = Array(16).fill(0);
    const vlq = () => {
      let value = 0, byte;
      do { byte = data[pos++]; value = value*128+(byte&127); } while (byte&128);
      return value;
    };
    while (pos < limit) {
      tick += vlq();
      if (data[pos]&128) status = data[pos++];
      if (status === 255) {
        const kind = data[pos++], size = vlq();
        if (kind === 81) { assert.equal(tick,0); tempo = data.readUIntBE(pos,size); }
        if (kind === 88) { assert.equal(tick,0); meter = [data[pos],2**data[pos+1]]; }
        pos += size; continue;
      }
      assert(status < 240, 'fixture has no system exclusive data');
      const channel = status&15, command = status>>4, first = data[pos++];
      const second = command === 12 || command === 13 ? null : data[pos++];
      const key = `${channel}/${first}`;
      if (command === 12) program[channel] = first;
      if (command === 9 && second) {
        assert(!active.has(key));
        active.set(key, { tick, midi:first, velocity:second, channel, program:program[channel], track });
      }
      if (command === 8 || command === 9 && !second) {
        const note = active.get(key); assert(note);
        notes.push({ ...note, ticks:tick-note.tick }); active.delete(key);
      }
    }
    assert.equal(active.size,0); end = Math.max(end,tick); offset = limit;
  }
  assert.equal(offset,data.length);
  return { notes, ppq, tempo, meter, end };
}

const manifest = JSON.parse(await readFile('sources/music/catalog.json','utf8'));
const names = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const near = (actual, expected) => assert(Math.abs(actual-expected)<1e-8, `${actual} != ${expected}`);
const keys = {36:'kick',39:'clap',49:'crash',54:'tambourine'};

test('the supplied nine MIDI files are the complete active song library', () => {
  assert.equal(carols.length,9);
  assert.deepEqual(carols.map(song => song.id),manifest.map(entry => entry.id));
  assert.equal(carols.find(song => song.id==='christmas-eve-lights').score.publicDomainMelody,false);
});

for (const entry of manifest) test(`${entry.title}: every original MIDI note is assigned exactly once to lead or automatic accompaniment`, async () => {
  const data = await readFile(`sources/music/${entry.file}`), source = sourceNotes(data);
  const song = carols.find(song => song.id === entry.id), performance = song.backing.performance;
  assert.equal(song.score.sha256,createHash('sha256').update(data).digest('hex'));
  const seconds = source.tempo/source.ppq/1e6;
  const actual = new Map(), lead = [];
  for (const group of song.notes) for (const voice of group.voices) {
    lead.push(voice);
    const tick = Math.round((group.time-4)/seconds);
    const key = `${voice.track}/${tick}/${voice.midi}`;
    assert(!actual.has(key));
    actual.set(key,{...voice,time:group.time});
    assert(!performance.tracks[voice.track].isDrum,'percussion never becomes a playable pitch');
  }
  for (const note of performance.notes) {
    const key = `${note.track}/${note.ticks}/${note.midi}`;
    assert(!actual.has(key), 'no automatic copy of a gated melody voice'); actual.set(key,note);
  }
  assert.equal(actual.size,source.notes.length);
  for (const original of source.notes) {
    const note = actual.get(`${original.track-1}/${original.tick}/${original.midi}`);
    assert(note, `missing source note ${JSON.stringify(original)}`);
    assert.equal(note.velocity,original.velocity); assert.equal(note.program,original.program);
    assert.equal(note.channel,original.channel);
    near(note.time,4+original.tick*seconds); near(note.duration,original.ticks*seconds);
    assert.equal(note.pitch,names[original.midi%12]+(Math.floor(original.midi/12)-1));
  }
  assert.equal(song.score.sourceNotes,source.notes.length);
  assert.equal(song.score.importedVoices,lead.length);
  assert.equal(song.score.automaticNotes,performance.notes.length);
  assert.equal(lead.length+performance.notes.length,source.notes.length);
  near(song.duration,4+source.end*seconds+2); near(song.bpm,60e6/source.tempo);
  assert.deepEqual([song.score.meterBeats,song.score.beatType],source.meter);
  for (const window of entry.lead) assert(song.notes.some(note => note.voices.some(voice =>
    performance.tracks[voice.track].name===window.track &&
    (note.time-4)/seconds/source.ppq >= window.from-1e-8 &&
    (note.time-4)/seconds/source.ppq < (window.to??Infinity))), 'each planned melody handoff has targets');
});

test('Silent Night splits right-hand chord tones; named melody doubles are gated with the lead', () => {
  const silent = carols.find(song => song.id==='silent-night');
  for (const group of silent.notes) {
    assert.equal(group.voices.length,1);
    assert(silent.backing.performance.notes.filter(note => note.track===0 && Math.abs(note.time-group.time)<1e-8)
      .every(note => note.midi < group.voices[0].midi));
  }
  const jingle = carols[0];
  assert.equal(jingle.notes.length,208);
  assert.equal(jingle.notes.reduce((sum,note) => sum+note.voices.length,0),320);
  assert(!jingle.backing.performance.notes.some(note => note.program===73 || note.program===9),
    'flute and its glockenspiel melody double both wait for player contact');
});
