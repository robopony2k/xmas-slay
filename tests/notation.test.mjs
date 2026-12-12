import test from 'node:test';
import assert from 'node:assert/strict';
import { notationStaves, currentStaves, staffLines, ledgerLines } from '../.artifacts/unit/src/game/notation.mjs';
import { MelodyMap } from '../.artifacts/unit/src/game/melody.mjs';
import { GameScene } from '../.artifacts/unit/src/game/scene.mjs';
import { GameSession } from '../.artifacts/unit/src/game/session.mjs';
import { pitchStep, TUNING } from '../.artifacts/unit/src/game/types.mjs';
import { carols } from '../.artifacts/unit/src/game/levels.mjs';

const notes = pitches => pitches.map((pitch,i) => ({id:`n${i}`,pitch,time:5+i,kind:'fly'}));
const steps = pitches => pitches.map(pitchStep);

test('ordinary melody uses E4–F5 treble, and true bass notes select bass/grand staff', () => {
  assert.deepEqual(staffLines(notationStaves(notes(['C4','F5']))[0]),steps(['E4','G4','B4','D5','F5']));
  const grand = notationStaves(notes(['G2','C5']));
  assert.deepEqual(grand.map(staff => staff.clef),['bass','treble']);
  assert.deepEqual(staffLines(grand[0]),steps(['G2','B2','D3','F3','A3']));
  assert.deepEqual(notationStaves(notes(['C3','G3'])).map(staff => staff.clef),['bass']);
  const high = notationStaves(notes(['C6','G6']));
  assert.equal(high[0].octave,1,'an octave-shifted treble must be explicitly identified');
});

test('ledger lines reach the note and never float above a note sitting just below treble', () => {
  const treble = notationStaves(notes(['C4','F5']));
  assert.deepEqual(ledgerLines(pitchStep('D4'),treble),[]);
  assert.deepEqual(ledgerLines(pitchStep('C4'),treble),steps(['C4']));
  assert.deepEqual(ledgerLines(pitchStep('A3'),treble),steps(['C4','A3']));
  assert.deepEqual(ledgerLines(pitchStep('G5'),treble),[]);
  assert.deepEqual(ledgerLines(pitchStep('B6'),treble),steps(['A5','C6','E6','G6','B6']));
  const grand = notationStaves(notes(['C2','C6']));
  assert.deepEqual(ledgerLines(pitchStep('C4'),grand),steps(['C4']));
  assert.deepEqual(ledgerLines(pitchStep('B3'),grand),[]);
  assert.deepEqual(ledgerLines(pitchStep('D4'),grand),[]);
});

test('all nine songs and narrow ranges fit their staves and targets inside the flight area', () => {
  const sets = [...carols.map(song => song.notes),notes(['C5']),notes(['C6','D6']),notes(['C2','C7'])];
  for(const source of sets) {
    const map = new MelodyMap(source);
    for(const step of [...map.staves.flatMap(staffLines),map.minStep,map.maxStep]) {
      const height = map.heightForStep(step);
      assert(height >= TUNING.flightTop && height <= TUNING.flightBottom);
    }
    const gap = map.heightForStep(map.minStep)-map.heightForStep(map.minStep+1);
    assert(gap>0);
    assert(Math.abs(map.heightForStep(map.minStep+1)-map.heightForStep(map.minStep+2)-gap)<1e-10);
  }
  const silent = carols.find(song => song.id==='silent-night');
  const map = new MelodyMap(silent.notes),staff = map.staves[0];
  assert.equal(staff.bottom,pitchStep('E4'));assert.equal(staff.top,pitchStep('F5'));
  assert(silent.notes.filter(note => pitchStep(note.pitch)>=staff.bottom && pitchStep(note.pitch)<=staff.top).length > silent.notes.length*.9);
});

test('glockenspiel handoffs use an explicit octave clef without changing any target height', () => {
  for(const song of carols) {
    const map = new MelodyMap(song.notes);
    for(const note of song.notes) {
      const before = map.height(note), staves = currentStaves(song.notes,note.time,song.bpm);
      for(const line of staves.flatMap(staffLines)) {
        const height = map.heightForStep(line);
        assert(height >= TUNING.flightTop - 1e-9 && height <= TUNING.flightBottom + 1e-9,`${song.id}: staff must fit`);
      }
      assert.equal(map.height(note),before);
    }
  }
  const carol = carols.find(song => song.id==='carol-of-the-bells');
  const glock = carol.notes.find(note => note.voices[0].program===9);
  const treble = currentStaves(carol.notes,glock.time,carol.bpm).find(staff => staff.clef==='treble');
  assert.equal(treble.octave,1);
});

test('Silent Night renders its staff at the same pitch projection as the noteheads on desktop and phone', () => {
  const level = carols.find(song => song.id==='silent-night');
  for(const [w,h] of [[1280,720],[390,844]]) {
    const scene = new GameScene(level,{}),game = new GameSession(level),lines=[],labels=[];
    scene.resize(w,h);scene.update(0,6,1,false);
    let move;
    const ctx = new Proxy({}, {get:(_target,key) => {
      if(key==='createLinearGradient'||key==='createRadialGradient')return ()=>({addColorStop(){}});
      if(key==='moveTo')return (x,y)=>{move=[x,y];};
      if(key==='lineTo')return (x,y)=>{if(move?.[0]===0 && x===w && move[1]===y)lines.push(y);};
      if(key==='fillText')return text=>labels.push(text);
      return ()=>{};
    }});
    scene.drawTiming(ctx,game,6,true);
    assert.deepEqual(lines,steps(['E4','G4','B4','D5','F5']).map(step => game.melody.heightForStep(step)*h));
    assert(labels.includes('Treble'));
  }
});
