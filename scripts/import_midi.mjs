import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const { Midi } = createRequire(import.meta.url)('@tonejs/midi');
const catalog = JSON.parse(await readFile('sources/music/catalog.json', 'utf8').then(text => text.replace(/^\uFEFF/, '')));
const INTRO = 4, TAIL = 2;
const imported = [];
for (const entry of catalog) {
  const bytes = await readFile(`sources/music/${entry.file}`), midi = new Midi(bytes);
  if (midi.header.tempos.length !== 1 || midi.header.tempos[0].ticks !== 0 || midi.header.timeSignatures.length !== 1) {
    throw Error(`${entry.id}: expand tempo/meter changes before importing this fixed-tempo level`);
  }
  const [meterBeats, beatType] = midi.header.timeSignatures[0].timeSignature;
  const bpm = midi.header.tempos[0].bpm, ppq = midi.header.ppq;
  const tracks = midi.tracks.map((track, index) => {
    if (track.pitchBends.length || Object.values(track.controlChanges).some(events => events.length)) {
      throw Error(`${entry.id}/${track.name}: MIDI automation needs an explicit playback map`);
    }
    const name = track.name.replace(/:$/, '');
    const role = track.channel === 9 || track.instrument.number === 47 ? 'percussion'
      : ['pnoL', 'cb', 'vc'].includes(name) ? 'bass'
      : ['pnoR', 'vln', 'vln2', 'vla', 'hn', 'horn'].includes(name) ? 'chords' : 'additional';
    return { id:index, name, channel:track.channel, program:track.instrument.number, role,
      instrument:track.instrument.name, isDrum:track.instrument.percussion };
  });
  for (const window of entry.lead) if (!tracks.some(track => track.name === window.track)) {
    throw Error(`${entry.id}: missing lead track ${window.track}`);
  }
  const all = midi.tracks.flatMap((track, index) => track.notes.map((note, i) => ({
    id:`${entry.id}/${index}/${i}`, track:index, channel:track.channel, program:track.instrument.number,
    midi:note.midi, pitch:note.name, ticks:note.ticks, durationTicks:note.durationTicks,
    time:INTRO+note.time, duration:note.duration, velocity:Math.round(note.velocity*127),
    isDrum:track.instrument.percussion,
  }))).sort((a,b) => a.ticks-b.ticks || a.track-b.track || a.midi-b.midi);
  const byTrackTick = new Map();
  for (const note of all) {
    const key = `${note.track}/${note.ticks}`;
    if (!byTrackTick.has(key)) byTrackTick.set(key, []);
    byTrackTick.get(key).push(note);
  }
  const primary = new Set(), groups = new Map();
  for (const note of all) {
    const beat = note.ticks/ppq, track = tracks[note.track];
    const window = entry.lead.find(window => window.track === track.name && beat >= window.from && beat < (window.to??Infinity));
    if (!window || note.isDrum) continue;
    if (window.highestOnly && byTrackTick.get(`${note.track}/${note.ticks}`).some(other => other.midi > note.midi)) continue;
    primary.add(note.id);
    if (!groups.has(note.ticks)) groups.set(note.ticks, []);
    groups.get(note.ticks).push(note);
  }
  // Explicitly named melody doublers are gated with the lead only when their
  // onset, length and pitch class match. Chord accompaniment stays automatic.
  for (const note of all) {
    if (primary.has(note.id) || !entry.doublers.includes(tracks[note.track].name)) continue;
    if (byTrackTick.get(`${note.track}/${note.ticks}`).length !== 1) continue;
    const group = groups.get(note.ticks);
    if (group?.some(lead => primary.has(lead.id) && lead.midi%12 === note.midi%12 && lead.durationTicks === note.durationTicks)) group.push(note);
  }
  const selected = new Set([...groups.values()].flat().map(note => note.id));
  const attacks = [...groups.keys()].sort((a,b) => a-b), barTicks = ppq*meterBeats*4/beatType;
  const duration = INTRO+midi.header.ticksToSeconds(midi.durationTicks)+TAIL;
  const notes = attacks.map((tick,i) => {
    const group = groups.get(tick), next = attacks[i+1]??midi.durationTicks;
    return { id:`${entry.id}-${String(i+1).padStart(3,'0')}`, time:group[0].time, pitch:group[0].pitch,
      kind:'fly',
      voices:group.map(({id,pitch,duration,program,velocity,midi,channel,track}) =>
        ({sourceId:id,pitch,duration,program,velocity,midi,channel,track})) };
  });
  // Avoid precedence ambiguity in phrase annotations; the final target is gold.
  notes.forEach((note,i) => {
    const next = attacks[i+1]??midi.durationTicks;
    note.kind = i === attacks.length-1 || Math.floor(next/(barTicks*4)) > Math.floor(attacks[i]/(barTicks*4)) ? 'accent' : 'fly';
  });
  const automatic = all.filter(note => !selected.has(note.id));
  const score = { title:entry.title, arranger:'SheetSound', composer:entry.composer,
    sourceUrl:`https://sheetsound.com/media/music/${entry.file}`, sourcePage:entry.sourcePage,
    license:'SheetSound licence (2026-11-14)', licenseUrl:'https://sheetsound.com/licence',
    rights:entry.publicDomainMelody ? 'Public domain melody; SheetSound arrangement licensed for game use.' : 'Original SheetSound composition and arrangement; licensed for game use, not public domain.',
    sha256:createHash('sha256').update(bytes).digest('hex'), bpm, intro:INTRO, duration,
    measures:Math.ceil(midi.durationTicks/barTicks), beatsPerBar:meterBeats*4/beatType, meterBeats, beatType,
    pickupBeats:0, sourceNotes:all.length, writtenNotes:all.length,
    importedVoices:selected.size, groups:notes.length, chordGroups:notes.filter(n => n.voices.length>1).length,
    accents:notes.filter(n => n.kind==='accent').length, automaticNotes:automatic.length,
    percussionNotes:all.filter(note => note.isDrum || note.program===47).length,
    leadWindows:entry.lead, publicDomainMelody:entry.publicDomainMelody, ppq };
  imported.push({id:entry.id, notes, score, backing:{label:'Source MIDI accompaniment', events:[],
    performance:{duration, intro:INTRO, bpm, tracks, notes:automatic}}});
  console.log(`${entry.id}: ${notes.length} targets / ${selected.size} gated voices + ${automatic.length} automatic = ${all.length} source notes`);
}
const output = JSON.stringify(imported,null,2)+'\n';
const path = 'src/game/levels/midi-carols.json';
if (process.argv.includes('--check')) {
  if (await readFile(path,'utf8') !== output) throw Error('Generated MIDI charts differ');
} else await writeFile(path,output);
