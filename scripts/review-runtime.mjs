// Full production animation and trusted pointer-event measurements, including raster/presentation delays.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
const label=process.argv[2]??'runtime',origin=process.argv[3]??'http://127.0.0.1:4173/xmas-slay/';
assert(/^[a-z0-9-]+$/i.test(label));
const target=await(await fetch('http://127.0.0.1:9335/json/new?about:blank',{method:'PUT'})).json();
const ws=new WebSocket(target.webSocketDebuggerUrl);
await new Promise(resolve=>ws.addEventListener('open',resolve,{once:true}));
let sequence=0;const pending=new Map(),errors=[];
ws.addEventListener('message',event=>{
  const message=JSON.parse(event.data);
  if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails);
  if(!message.id)return;const handler=pending.get(message.id);pending.delete(message.id);
  message.error?handler.reject(message.error):handler.resolve(message.result);
});
const call=(method,params={})=>new Promise((resolve,reject)=>{
  const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));
});
const evaluate=async expression=>{
  const result=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});
  if(result.exceptionDetails)throw Error(JSON.stringify(result.exceptionDetails));return result.result.value;
};
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function wait(state){
  for(let i=0;i<300;i++){if(await evaluate(`document.body?.dataset.state===${JSON.stringify(state)}`))return;await delay(100);}
  throw Error(`Expected ${state}: ${await evaluate('document.body?.dataset.state')}`);
}
const click=id=>evaluate(`document.getElementById(${JSON.stringify(id)}).click()`);
const report=[];
let chart=null;
if(process.env.RUNTIME_HITS){
  const {carols}=await import('../.artifacts/unit/src/game/levels.mjs');
  const {arrangeSong,defaultSelection}=await import('../.artifacts/unit/src/game/arrangement.mjs');
  const {stageCarol}=await import('../.artifacts/unit/src/game/journey.mjs');
  const {MelodyMap}=await import('../.artifacts/unit/src/game/melody.mjs');
  const song=carols.find(c=>c.id==='jingle-bells'),level=stageCarol(arrangeSong(song,defaultSelection(song))),map=new MelodyMap(level.notes);
  chart={duration:level.duration,notes:level.notes.map(n=>({time:n.time,height:map.height(n)}))};
}
try{
  await call('Page.enable');await call('Runtime.enable');await call('Profiler.enable');
  await call('Emulation.setCPUThrottlingRate',{rate:Number(process.env.RUNTIME_CPU??1)});
  await call('Page.addScriptToEvaluateOnNewDocument',{source:`
    ${process.env.RUNTIME_VECTOR_GLOWS ? 'window.HTMLCanvasElement=undefined;' : ''}
    window.__audioOffset=0;
    const Audio=window.AudioContext;window.AudioContext=class extends Audio {get currentTime(){return super.currentTime+window.__audioOffset;}};
    window.__runtime={active:false,frames:[],cpu:[],inputs:[],longFrames:[],last:0};
    window.__chart=${JSON.stringify(chart)};
    const raf=window.requestAnimationFrame;
    let mainCallback=null;
    window.requestAnimationFrame=function(callback){
      if(!mainCallback)mainCallback=callback;
      if(callback!==mainCallback)return raf.call(window,callback);
      return raf.call(window,time=>{
      const stats=window.__runtime,begin=performance.now();
      if(window.__chart&&document.body?.dataset.state==='playing'){
        const time=parseFloat(document.getElementById('song-progress-fill').style.width)/100*window.__chart.duration;
        const note=window.__chart.notes.find(n=>n.time>=time-.02);
        if(note){const scale=Math.max(.65,Math.min(1.3,innerWidth/1050));
          window.__aim={x:innerWidth*.23+200*scale,y:note.height*innerHeight};
          document.getElementById('scene').dispatchEvent(new PointerEvent('pointermove',{...window.__aim,clientX:window.__aim.x,clientY:window.__aim.y,pointerType:'mouse'}));
        }
      }
      if(stats.active&&stats.last)stats.frames.push(time-stats.last);
      if(stats.active)stats.last=time;
      callback(time);if(stats.active)stats.cpu.push(performance.now()-begin);
    });};
    new PerformanceObserver(list=>{if(window.__runtime.active)for(const e of list.getEntries())
      window.__runtime.inputs.push({name:e.name,duration:e.duration,interaction:e.interactionId,
        inputDelay:e.processingStart-e.startTime,handler:e.processingEnd-e.processingStart});
    }).observe({type:'event',buffered:true,durationThreshold:16});
    if(PerformanceObserver.supportedEntryTypes.includes('long-animation-frame'))
      new PerformanceObserver(list=>{if(window.__runtime.active)for(const e of list.getEntries())
        window.__runtime.longFrames.push({duration:e.duration,blocking:e.blockingDuration,render:e.renderStart,style:e.styleAndLayoutStart});
      }).observe({type:'long-animation-frame',buffered:true});
  `});
  const cases=process.env.RUNTIME_QUICK?[[2446,1821,Number(process.env.RUNTIME_DPR??1)]]:[[1366,768,1],[2446,1821,1],[2446,1821,2]];
  for(const [width,height,dpr]of cases){
    await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:dpr,mobile:false});
    await call('Page.navigate',{url:origin});await wait('ready');
    await click('single-open');await click('song-difficulty-normal');await wait('ready');
    await click('start');await wait('takeoff');await evaluate('window.__audioOffset=70');await wait('playing');await delay(1000);
    if(chart)await delay(12000);
    await evaluate(`window.__runtime={active:true,frames:[],cpu:[],inputs:[],longFrames:[],last:0}`);
    await call('Profiler.start');
    for(let i=0;i<12;i++){
      const aim=chart?await evaluate('window.__aim'):null;
      const x=aim?.x??width*(.35+(i%3)*.08),y=aim?.y??height*(.35+(i%4)*.05);
      await call('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});
      await call('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});
      await call('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});await delay(150);
    }
    await delay(300);
    const {profile}=await call('Profiler.stop');
    const active=await evaluate(`(()=>{window.__runtime.active=false;return window.__runtime})()`);
    await click('pause');await wait('paused');
    await evaluate(`window.__runtime={active:true,frames:[],cpu:[],inputs:[],longFrames:[],last:0}`);await delay(1200);
    const paused=await evaluate(`(()=>{window.__runtime.active=false;return window.__runtime})()`);
    const geometry=await evaluate(`({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,canvasWidth:document.getElementById('scene').width,canvasHeight:document.getElementById('scene').height,deliveries:document.getElementById('deliveries').textContent,spirit:document.getElementById('multiplier').textContent,bundle:[...document.scripts].map(s=>s.src)})`);
    const summary=stats=>{const percentiles=values=>{const a=[...values].sort((a,b)=>a-b);return {count:a.length,median:a[Math.floor(a.length*.5)]??0,p95:a[Math.floor(a.length*.95)]??0,max:a.at(-1)??0};};return {frames:percentiles(stats.frames),cpu:percentiles(stats.cpu),pointer:stats.inputs.filter(e=>e.interaction),longFrames:stats.longFrames};};
    const hitCounts=new Map();for(const id of profile.samples??[])hitCounts.set(id,(hitCounts.get(id)??0)+1);
    const hotspots=profile.nodes.map(n=>({name:n.callFrame.functionName,url:n.callFrame.url,column:n.callFrame.columnNumber,hits:hitCounts.get(n.id)??0})).sort((a,b)=>b.hits-a.hits).slice(0,12);
    const result={geometry,active:summary(active),paused:summary(paused),hotspots};report.push(result);
    await mkdir('.artifacts/runtime-review',{recursive:true});
    await writeFile(`.artifacts/runtime-review/${label}-${width}-${dpr}.cpuprofile`,JSON.stringify(profile));
    console.log(JSON.stringify(result));
  }
  assert.deepEqual(errors,[]);await writeFile(`.artifacts/runtime-review/${label}.json`,JSON.stringify(report,null,2));
}finally{await call('Page.close');ws.close();}
