// Exercise the actual production AudioWorklet bundle in its minimal global scope.
// Also save short listening examples; no browser, server, or sound device needed.
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
const songs = JSON.parse(await readFile('src/game/levels/midi-carols.json','utf8'));
const file = (await readdir('dist/assets')).find(file => /^orchestra-worklet-.*\.js$/.test(file));
assert(file,'Run npm run build before rendering the production worklet');
const sampleRate = 22050, messages = [];
let Processor;
const scope = vm.createContext({ console, sampleRate, currentTime:0,
  AudioWorkletProcessor:class { port = {postMessage:message => messages.push(message)}; },
  registerProcessor:(_name,processor) => { Processor = processor; } });
vm.runInContext(await readFile(`dist/assets/${file}`,'utf8'),scope);
const processor = new Processor();
const send = data => processor.port.onmessage({data});
const bytes = await readFile('public/audio/GeneralUser-GS.sf2');
send({type:'init',bank:bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)});
assert.equal(messages.length,1); assert.equal(messages[0].type,'ready');
await mkdir('.artifacts/audio-review',{recursive:true});
let wall = 0;
const report = [];
function wav(samples) {
  const data = Buffer.alloc(44+samples.length*2);
  data.write('RIFF');data.writeUInt32LE(data.length-8,4);data.write('WAVEfmt ',8);
  data.writeUInt32LE(16,16);data.writeUInt16LE(1,20);data.writeUInt16LE(2,22);
  data.writeUInt32LE(sampleRate,24);data.writeUInt32LE(sampleRate*4,28);
  data.writeUInt16LE(4,32);data.writeUInt16LE(16,34);data.write('data',36);data.writeUInt32LE(samples.length*2,40);
  samples.forEach((sample,i) => data.writeInt16LE(Math.round(Math.max(-1,Math.min(1,sample)) * 32767),44+i*2));
  return data;
}
const sources = ['player','accompaniment','drums','countIn'];
const defaultMix = { master: { volume:.75, muted:false }, player:{volume:1,muted:false}, accompaniment:{volume:.45,muted:false}, drums:{volume:.35,muted:false}, countIn:{volume:.5,muted:false} };
const maximumMix = Object.fromEntries(['master',...sources].map(source=>[source,{volume:1,muted:false}]));
async function render(song, mode, save = false, maximum = false) {
  const master = maximum ? 1 : .75;
  send({type:'mix',mix: maximum ? maximumMix : defaultMix});
  send({type:'song',performance:song.backing.performance});
  send({type:'sync',position:0,contextTime:wall,rate:1,active:true});
  const seconds = mode==='miss' ? Math.min(song.score.duration,30) : song.score.duration;
  const frames = Math.ceil(seconds*sampleRate), capture = [];
  let index=0,energy=0,peak=0,clipped=0;
  for(let start=0;start<frames;start+=128) {
    scope.currentTime = wall;
    const position = start/sampleRate;
    while(index<song.notes.length && song.notes[index].time<=position+1e-9) {
      if(mode==='perfect') send({type:'lead',voices:song.notes[index].voices,cents:0,gain:1});
      index++;
    }
    const left=new Float32Array(128),right=new Float32Array(128);
    processor.process([],[[left,right]]);
    for(let i=0;i<128;i++) {
      assert(Number.isFinite(left[i]) && Number.isFinite(right[i]));
      peak=Math.max(peak,Math.abs(left[i]),Math.abs(right[i]));
      energy+=left[i]*left[i]+right[i]*right[i];
      if(Math.abs(left[i])>1||Math.abs(right[i])>1)clipped++;
      if(save && start+i<30*sampleRate) capture.push(left[i]*master,right[i]*master);
    }
    wall+=128/sampleRate;
  }
  send({type:'sync',position:seconds,contextTime:wall,rate:1,active:false});
  assert(energy>0,'arrangement must produce non-silent PCM');
  assert.equal(messages.filter(message=>message.type==='error').length,0);
  assert(peak*master<1,`${song.id} exceeds unity at ${maximum ? 'maximum' : 'default'} volume`);
  const summary={song:song.id,mode,mix:maximum?'maximum':'default',seconds,peakAtVolume:peak*master,rms:Math.sqrt(energy/(frames*2))*master,clippedAtUnity:clipped};
  report.push(summary);console.log(JSON.stringify(summary));
  if(save)await writeFile(`.artifacts/audio-review/${song.id}-${mode}.wav`,wav(capture));
}
for(const song of songs)await render(song,'perfect',song.id==='jingle-bells');
await render(songs[0],'miss',true);
for(const song of songs)await render(song,'perfect',false,true);

// Stress alternative playable setups with every pitched source in the player bus.
for (const song of songs) {
  const performance=song.backing.performance;
  const notes=[...song.notes, ...performance.notes.filter(note=>!note.isDrum).map(note=>({time:note.time,voices:[note]}))].sort((a,b)=>a.time-b.time);
  await render({...song,id:`${song.id}-all-pitched`,notes,backing:{...song.backing,performance:{...performance,notes:performance.notes.filter(note=>note.isDrum)}}},'perfect',false,true);
}

// Isolated production PCM checks also cover live changes on held notes/tails.
const isolation=[];
function fixture(source, volume, muted=false, live=false) {
  const mix=structuredClone(maximumMix); mix[source]={volume,muted}; send({type:'mix',mix});
  const note={id:'fixture',track:0,channel:source==='drums'?9:0,program:0,midi:source==='drums'?49:60,velocity:100,isDrum:source==='drums',time:0,duration:2};
  const performance={duration:2,intro:source==='countIn'?1.9:0,bpm:120,tracks:[],notes:source==='player'||source==='countIn'?[]:source==='drums'?[note,{...note,id:'next-drum',time:1}]:[note]};
  send({type:'song',performance});
  // Settle the gain ramp before sounding anything.
  for(let i=0;i<4;i++){scope.currentTime=wall;processor.process([],[[new Float32Array(128),new Float32Array(128)]]);wall+=128/sampleRate;}
  send({type:'sync',position:0,contextTime:wall,rate:1,active:true});
  scope.currentTime=wall;
  if(source==='player')send({type:'lead',voices:[{...note,duration:2}],cents:0,gain:1});
  const samples=[];let didMute=false,didUnmute=false;
  for(let frame=0;frame<sampleRate*1.5;frame+=128){
    const time=frame/sampleRate;scope.currentTime=wall;
    if(live && !didMute && time>=.3){mix[source].muted=true;send({type:'mix',mix:structuredClone(mix)});didMute=true;}
    if(live && !didUnmute && time>=.8){mix[source].muted=false;send({type:'mix',mix:structuredClone(mix)});didUnmute=true;}
    const left=new Float32Array(128),right=new Float32Array(128);processor.process([],[[left,right]]);
    samples.push(...left);wall+=128/sampleRate;
  }
  send({type:'sync',position:1.5,contextTime:wall,rate:1,active:false});
  assert.equal(messages.filter(message=>message.type==='error').length,0);
  return samples;
}
const energy=samples=>samples.reduce((sum,value)=>sum+value*value,0);
for(const source of sources){
  const full=fixture(source,1),half=fixture(source,.5),mute=fixture(source,.7,true),zero=fixture(source,0);
  assert(energy(full)>0,`${source} must be audible in isolation`);
  const ratio=Math.sqrt(energy(half)/energy(full));assert(Math.abs(ratio-.5)<.015,`${source}: post-synthesis gain ratio ${ratio}`);
  assert.equal(energy(mute),0,`${source}: mute must produce exact silence`);
  assert.equal(energy(zero),0,`${source}: zero must produce exact silence`);
  const live=fixture(source,1,false,true);
  assert.equal(energy(live.slice(Math.ceil(.33*sampleRate),Math.floor(.79*sampleRate))),0,`${source}: live mute must silence held notes and tails`);
  assert(energy(live.slice(Math.ceil(.85*sampleRate)))>0,`${source}: unmute must restore playback`);
  isolation.push({source,halfVolumeAmplitudeRatio:ratio,mutedEnergy:0,liveMutePassed:true});
}
await writeFile('.artifacts/audio-review/isolation.json',JSON.stringify(isolation,null,2)+'\n');
console.log(JSON.stringify({isolation}));
const startupMix=structuredClone(maximumMix);
for(const source of sources)startupMix[source].muted=true;
send({type:'init',bank:bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),mix:startupMix});
const startupNote={id:'startup',track:0,channel:0,program:0,midi:60,velocity:100,isDrum:false,time:0,duration:2};
send({type:'song',performance:{duration:2,intro:1,bpm:120,tracks:[],notes:[startupNote,{...startupNote,id:'startup-drum',channel:9,midi:49,isDrum:true}]}});
send({type:'sync',position:0,contextTime:wall,rate:1,active:true});
scope.currentTime=wall;send({type:'lead',voices:[startupNote],cents:0,gain:1});
for(let i=0;i<8;i++){
  scope.currentTime=wall;const left=new Float32Array(128),right=new Float32Array(128);
  processor.process([],[[left,right]]);assert.equal(energy(left)+energy(right),0,'saved mutes must be silent from the first sample');
  wall+=128/sampleRate;
}
console.log(JSON.stringify({savedMuteFromFirstSample:true}));
send({type:'destroy'});
await writeFile('.artifacts/audio-review/report.json',JSON.stringify(report,null,2)+'\n');
