import test from 'node:test';
import assert from 'node:assert/strict';
import { GameScene } from '../.artifacts/unit/src/game/scene.mjs';
import { GameSession } from '../.artifacts/unit/src/game/session.mjs';
import { carols } from '../.artifacts/unit/src/game/levels.mjs';
import { compileWorld, chapterAt } from '../.artifacts/unit/src/game/campaign.mjs';
import { stageWorld } from '../.artifacts/unit/src/game/journey.mjs';
import { routePosition, routeTime } from '../.artifacts/unit/src/game/flight.mjs';
import { flightLayout } from '../.artifacts/unit/src/game/steering.mjs';
import { currentStaves, notationStaves } from '../.artifacts/unit/src/game/notation.mjs';
import { GlowSprites } from '../.artifacts/unit/src/render/ambient.mjs';
import { TUNING } from '../.artifacts/unit/src/game/types.mjs';

test('indexed note windows match exhaustive projection during takeoff, backwards seeks, resize and borders', () => {
  const world=stageWorld(compileWorld());const level=world.level;
  const scene=new GameScene(level,{},undefined,n=>chapterAt(world,n.time).scenery);
  for(const [width,height] of [[1366,768],[390,844],[568,320]]) {
    scene.resize(width,height);
    const times=[0,.5,1,2,4,10,40,500,1100,500,40,0,...world.chapters.flatMap(c=>[c.start-.01,c.start,c.start+.01])];
    for(const time of times) {
      const houses=level.notes.filter(n=>{
        const x=scene.dropLine+(routePosition(n.time+TUNING.flightTime)-routePosition(time))*scene.units;
        return x>-200&&x<width+200;
      });
      assert.deepEqual(scene.visibleNotes(time),houses);
      const expected=level.notes.filter(n=>{const x=scene.noteX(n,time);return x>=-40&&x<=width+40;});
      assert.deepEqual(scene.notesInView(time,-40,width+40,flightLayout(width).cruise),expected);
      const session=new GameSession(level);
      for(const note of level.notes.slice(0,400)) session.resolved.set(note.id,{note,judgment:'miss'});
      const next=level.notes.find(n=>!session.resolved.has(n.id)&&n.time+session.difficulty.roof>=scene.encounterTime(time))??null;
      assert.equal(scene.nextTarget(session,time),next);
      const upcoming=level.notes.find(n=>!session.resolved.has(n.id)&&scene.noteX(n,time)>width+14);
      const entry=upcoming?routeTime(routePosition(upcoming.time)-(width+14-flightLayout(width).cruise)/scene.units):Infinity;
      const expectedUpcoming=entry-time<session.difficulty.notePreviewSeconds?upcoming:null;
      assert.equal(scene.upcomingNote(session,time)?.note??null,expectedUpcoming);
    }
  }
});
test('house geometry stays deterministic through full-world cache eviction and resize', () => {
  const world=stageWorld(compileWorld()),scene=new GameScene(world.level,{},undefined,n=>chapterAt(world,n.time).scenery);
  scene.resize(1366,768);const first=scene.house(world.level.notes[0],0);
  for(const note of world.level.notes) {
    scene.house(note,note.time);
    assert(scene.houseShapes.size<=256);
  }
  assert.deepEqual(scene.house(world.level.notes[0],0),first);
  scene.resize(390,844);assert.equal(scene.houseShapes.size,0);
  const phone=scene.house(world.level.notes[0],0);assert.notEqual(phone.width,first.width);
});
test('cached notation matches whole-segment clefs at handoffs, rests and reverse seeks', () => {
  for(const song of carols) for(const time of [...song.notes.map(n=>n.time),song.duration,0]) {
    let index=song.notes.findIndex(n=>n.time>=time-.05);if(index<0)index=song.notes.length-1;
    const program=song.notes[index].voices?.[0]?.program;let first=index,last=index+1;
    while(first>0&&song.notes[first-1].voices?.[0]?.program===program)first--;
    while(last<song.notes.length&&song.notes[last].voices?.[0]?.program===program)last++;
    assert.deepEqual(currentStaves(song.notes,time),notationStaves(song.notes.slice(first,last)));
  }
});
test('warm chart-window and notation queries visit a logarithmic fraction of the world chart', () => {
  const world=stageWorld(compileWorld());let visits=0;
  const notes=new Proxy(world.level.notes,{get(target,key){if(typeof key==='string'&&/^\d+$/.test(key))visits++;return Reflect.get(target,key);}});
  const scene=new GameScene({...world.level,notes},{});scene.resize(1366,768);
  currentStaves(notes,500);visits=0;
  const visible=scene.visibleNotes(500);currentStaves(notes,500);
  scene.upcomingNote(new GameSession(world.level),500);
  assert(visits<100+visible.length*2,`Unexpected full-chart work: ${visits} reads`);
});
test('light blooms reuse bounded sprites while preserving draw bounds', () => {
  let gradients=0;const calls=[];
  const sprites=new GlowSprites(()=>({getContext(){return {createRadialGradient(){gradients++;return {addColorStop(){}};},beginPath(){},arc(){},fill(){}};}}));
  const ctx={drawImage(...args){calls.push(args.slice(1));}};
  for(let i=0;i<120;i++)sprites.draw(ctx,'bulb','#efc780',1,2,30,40);
  assert.equal(gradients,1);assert.deepEqual(calls[0],[1,2,30,40]);
  for(let i=0;i<100;i++)sprites.draw(ctx,'bulb',`#${i.toString(16).padStart(6,'0')}`,1,2,30,40);
  assert(sprites.size<=32);
});
