// Run against a localhost Vite dev server and disposable headless Chrome on 9335.
// Browser CPU submission timings are not a physical-phone FPS qualification.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
const label = process.argv[2] ?? 'after';
assert(/^[a-z0-9-]+$/i.test(label));
const origin = process.env.REVIEW_ORIGIN ?? 'http://127.0.0.1:5182/xmas-slay/';
const target = await (await fetch('http://127.0.0.1:9335/json/new?about:blank', { method: 'PUT' })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }));
let sequence = 0;
const pending = new Map(), errors = [];
ws.addEventListener('message', event => {
  const message = JSON.parse(event.data);
  if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails);
  if (!message.id) return;
  const handler = pending.get(message.id); pending.delete(message.id);
  if (handler) message.error ? handler.reject(message.error) : handler.resolve(message.result);
});
const call = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++sequence; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async expression => {
  const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
};
await mkdir('.artifacts/performance-review', { recursive: true });
try {
  await call('Page.enable'); await call('Runtime.enable');
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.__review = {active:false, gradients:0, layouts:0, mutations:0};
    const gradient = CanvasRenderingContext2D.prototype.createRadialGradient;
    CanvasRenderingContext2D.prototype.createRadialGradient = function(...args) {
      if (window.__review.active) window.__review.gradients++;
      return gradient.apply(this,args);
    };
    const bounds = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function(...args) {
      if (window.__review.active) window.__review.layouts++;
      return bounds.apply(this,args);
    };
    new MutationObserver(items => {if(window.__review.active) window.__review.mutations+=items.length;})
      .observe(document,{subtree:true,attributes:true,characterData:true,childList:true});
  ` });
  const report = [];
  for (const [width, height] of [[1366,768], [390,844], [568,320]]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await call('Page.navigate', { url: origin });
    let ready = false;
    for (let i=0; i<300; i++) {
      if (await evaluate('document.body.dataset.state === "ready"')) {ready=true; break;}
      await new Promise(resolve => setTimeout(resolve,100));
    }
    assert(ready,'App must load');
    await evaluate('document.getElementById("world-open").click()');
    await new Promise(resolve => setTimeout(resolve,300));
    const idle = await evaluate(`new Promise(resolve => {
      Object.assign(window.__review,{active:true,gradients:0,layouts:0,mutations:0});
      let frames=0,last=performance.now(); const intervals=[];
      function sample(now) {intervals.push(now-last);last=now;if(++frames<120) requestAnimationFrame(sample);
        else {window.__review.active=false;intervals.sort((a,b)=>a-b);resolve({...window.__review,
          median:intervals[60],p95:intervals[114]});}}
      requestAnimationFrame(sample);
    })`);
    const scene = await evaluate(`(async () => {
      const {GameScene}=await import(${JSON.stringify(origin+'src/game/scene.ts')});
      const {GameSession}=await import(${JSON.stringify(origin+'src/game/session.ts')});
      const {compileWorld,chapterAt}=await import(${JSON.stringify(origin+'src/game/campaign.ts')});
      const {stageWorld}=await import(${JSON.stringify(origin+'src/game/journey.ts')});
      const world=stageWorld(compileWorld()); let visits=0;
      const level={...world.level,notes:new Proxy(world.level.notes,{get(target,key){
        if(typeof key==='string' && /^\\d+$/.test(key)) visits++;return Reflect.get(target,key);}})};
      const scene=new GameScene(level,{},undefined,note=>chapterAt(world,note.time).scenery);
      const session=new GameSession(level); scene.resize(${width},${height});
      scene.flight.phase='airborne'; scene.flight.groundBlend=0; scene.flight.height=.5;
      const canvas=document.createElement('canvas');canvas.width=${width};canvas.height=${height};
      const ctx=canvas.getContext('2d'); const times=[];let countedVisits=0,gradients=0;
      const samples=[40,220,500,800,1100];
      for(const start of samples) {
        scene.setRegion(chapterAt(world,start).scenery);
        for(let frame=0;frame<80;frame++) {
          const time=start+frame/60;scene.update(0,time,1,false);visits=0;
          Object.assign(window.__review,{active:true,gradients:0});const begin=performance.now();
          scene.draw(ctx,session,time,true);const elapsed=performance.now()-begin;
          window.__review.active=false;
          if(frame>=20) {times.push(elapsed);countedVisits+=visits;gradients+=window.__review.gradients;}
        }
      }
      const image=canvas.toDataURL('image/png').split(',')[1];
      const {ambientGlows}=await import(${JSON.stringify(origin+'src/render/ambient.ts')});
      let glowDifference=null;
      if(ambientGlows) {
        const spritePixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
        const create=ambientGlows.create, saved=new Map(ambientGlows.sprites);
        try {
          ambientGlows.create=()=>null;ambientGlows.sprites.clear();
          scene.draw(ctx,session,1100+79/60,true);
          const vectorPixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
          let difference=0,max=0;
          for(let i=0;i<spritePixels.length;i++) {
            const delta=Math.abs(spritePixels[i]-vectorPixels[i]);difference+=delta;max=Math.max(max,delta);
          }
          glowDifference={meanChannelDifference:difference/spritePixels.length,maxChannelDifference:max};
        } finally {ambientGlows.create=create;ambientGlows.sprites=saved;}
      }
      let pathDifference=null;
      const pathFactory=window.Path2D;
      if(pathFactory) {
        scene.draw(ctx,session,1100+79/60,true);
        const cached=ctx.getImageData(0,0,canvas.width,canvas.height).data;
        try {
          window.Path2D=undefined;scene.draw(ctx,session,1100+79/60,true);
          const vector=ctx.getImageData(0,0,canvas.width,canvas.height).data;
          let difference=0,max=0;
          for(let i=0;i<cached.length;i++){const d=Math.abs(cached[i]-vector[i]);difference+=d;max=Math.max(max,d);}
          pathDifference={meanChannelDifference:difference/cached.length,maxChannelDifference:max};
        } finally {window.Path2D=pathFactory;}
      }
      times.sort((a,b)=>a-b);return {image,glowDifference,pathDifference,frames:times.length,targets:level.notes.length,
        median:times[Math.floor(times.length*.5)],p95:times[Math.floor(times.length*.95)],
        chartVisitsPerFrame:countedVisits/times.length,radialGradientsPerFrame:gradients/times.length};
    })()`);
    const {image,...metrics}=scene;
    await writeFile(`.artifacts/performance-review/${label}-scene-${width}x${height}.png`,Buffer.from(image,'base64'));
    if(metrics.glowDifference) assert(metrics.glowDifference.meanChannelDifference<1,'Cached glow must remain visually close to vector bloom');
    if(metrics.pathDifference) assert(metrics.pathDifference.meanChannelDifference<.01,'Compiled tree paths must preserve the original artwork');
    report.push({width,height,idle,scene:metrics});
    const screenshot=await call('Page.captureScreenshot',{format:'png'});
    await writeFile(`.artifacts/performance-review/${label}-${width}x${height}.png`,Buffer.from(screenshot.data,'base64'));
  }
  assert.equal(errors.length,0,JSON.stringify(errors));
  await writeFile(`.artifacts/performance-review/${label}.json`,JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
} finally {
  await call('Page.close'); ws.close();
}
