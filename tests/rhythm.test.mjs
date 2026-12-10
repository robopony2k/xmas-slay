import test from 'node:test';
import assert from 'node:assert/strict';
import { OrchestraCore } from '../.artifacts/unit/src/game/orchestra-core.mjs';
import { carols } from '../.artifacts/unit/src/game/levels.mjs';
import { GameSession } from '../.artifacts/unit/src/game/session.mjs';
import { MelodyMap } from '../.artifacts/unit/src/game/melody.mjs';
import { GameScene } from '../.artifacts/unit/src/game/scene.mjs';

function recorder(sampleRate=1000) {
  const starts=[],stops=[]; let samples=0,clears=0;
  const core=new OrchestraCore({
    start:(note,channel,cents)=>starts.push({...note,channel,cents,wall:samples/sampleRate}),
    stop:(channel,midi)=>stops.push({channel,midi,wall:samples/sampleRate}),
    silence:()=>clears++,render:(_left,_right,_offset,length)=>samples+=length,
  },sampleRate);
  return {core,starts,stops,get time(){return samples/sampleRate;},get clears(){return clears;},
    render(length=10){core.render(new Float32Array(length),new Float32Array(length),samples/sampleRate);}};
}

for(const song of carols) test(`${song.title}: accompaniment plays completely at changing tempo with every lead missed`,()=>{
  const r=recorder(); r.core.setSong(song.backing.performance); r.core.sync(0,0,1,true);
  let position=0,rate=1;
  while(position<song.duration+.1){
    r.render(); position+=.01*rate;
    const next=position<20?.8:position<40?2:1.3;
    r.core.sync(position,r.time,next,true); rate=next;
  }
  const source=r.starts.filter(note=>note.channel!==48);
  assert.equal(source.length,song.backing.performance.notes.length);
  const expected=song.backing.performance.notes;
  source.forEach((note,i)=>{
    assert.equal(note.id,expected[i].id); assert.equal(note.program,expected[i].program);
    assert.equal(note.midi,expected[i].midi); assert.equal(note.velocity,expected[i].velocity);
    assert.equal(note.cents,0);
  });
  assert(!r.starts.some(note=>note.channel>=16 && note.channel<48),'all missed leads stay silent while the full arrangement continues');
});

test('lead note lengths follow source time across rates; pause silences and restores only held accompaniment',()=>{
  const r=recorder();
  const performance={duration:10,intro:0,bpm:120,tracks:[],notes:[
    {id:'bass',midi:40,program:42,channel:0,velocity:80,isDrum:false,time:0,duration:5},
    {id:'drum',midi:54,program:0,channel:9,velocity:60,isDrum:true,time:0,duration:5},
    {id:'later',midi:64,program:0,channel:1,velocity:90,isDrum:false,time:3,duration:1},
  ]};
  r.core.setSong(performance);r.core.sync(0,0,1,true);r.render();
  r.core.playLead([{midi:72,program:9,velocity:100,duration:1}],-25,.5,r.time);
  const hit=r.starts.at(-1);assert.equal(hit.velocity,50);assert.equal(hit.cents,-25);assert.equal(hit.channel,16);
  for(let i=0;i<19;i++)r.render();
  r.core.sync(.2,r.time,2,true);
  for(let i=0;i<41;i++)r.render();
  const released=r.stops.find(note=>note.channel===16);assert(released);
  assert(Math.abs(released.wall-.605)<.002,'only the remaining song-time duration is accelerated');
  r.core.sync(1.02,r.time,2,false);const before=r.starts.length;
  for(let i=0;i<100;i++)r.render();assert.equal(r.starts.length,before);
  r.core.sync(1.02,r.time,2,true);
  assert.equal(r.starts.at(-1).id,'bass','resume restores the held bass, not an old drum or played lead');
  const newSong={...performance,notes:[]};r.core.setSong(newSong);
  const cleared=r.starts.length;r.core.sync(0,r.time,1,true);
  for(let i=0;i<400;i++)r.render();assert.equal(r.starts.length,cleared,'old scheduled notes do not survive selection');
});

test('all nine melody-only charts can be completed and drawn on desktop and phone',()=>{
  const ctx=new Proxy({}, {get:(_target,key)=>key==='createLinearGradient'||key==='createRadialGradient'
    ?()=>({addColorStop(){}}):(...args)=>{for(const arg of args)if(typeof arg==='number')assert(Number.isFinite(arg),`${key}`);}});
  for(const song of carols){
    const game=new GameSession(song),map=new MelodyMap(song.notes),scene=new GameScene(song,{});
    for(const note of song.notes){
      const result=game.advance(note.time,map.height(note),1);
      assert.equal(result.length,1);assert.equal(result[0].judgment,'perfect');
    }
    game.finish();assert.equal(game.delivered,song.notes.length);assert.equal(game.misses,0);
    for(const [w,h]of [[1280,720],[390,844]]){scene.resize(w,h);scene.update(.016,20,1,true);scene.draw(ctx,new GameSession(song),20,true);}
  }
});
