// Production cache/retry checks in the disposable Chrome used by performance review.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
const target=await(await fetch('http://127.0.0.1:9335/json/new?about:blank',{method:'PUT'})).json();
const ws=new WebSocket(target.webSocketDebuggerUrl);
await new Promise(resolve=>ws.addEventListener('open',resolve,{once:true}));
let sequence=0;const pending=new Map(),requests=[],errors=[];
ws.addEventListener('message',event=>{
  const message=JSON.parse(event.data);
  if(message.method==='Network.requestWillBeSent'&&message.params.request.url.endsWith('/audio/GeneralUser-GS.sf2'))requests.push(message.params.request.url);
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
async function wait(state){
  for(let i=0;i<300;i++){
    if(await evaluate(`document.body.dataset.state===${JSON.stringify(state)}`))return;
    await new Promise(resolve=>setTimeout(resolve,100));
  }throw Error(`Expected ${state}`);
}
async function navigate(state='ready'){
  requests.length=0;await call('Page.navigate',{url:'http://127.0.0.1:4173/xmas-slay/'});await wait(state);
}
const clear=`for(const name of await caches.keys())if(name.startsWith('xmas-slay:audio:/xmas-slay/audio/:'))await caches.delete(name)`;
try{
  await call('Page.enable');await call('Runtime.enable');await call('Network.enable');
  await call('Network.setCacheDisabled',{cacheDisabled:true});
  await navigate();await evaluate(`(async()=>{${clear}})()`);
  await navigate();assert.equal(requests.length,1,'Cold bank loads once');
  await call('Network.setBlockedURLs',{urls:['*GeneralUser-GS.sf2*']});
  await navigate();assert.equal(requests.length,0,'Verified persistent bank needs no network');
  await evaluate(`(async()=>{const name=(await caches.keys()).find(n=>n.startsWith('xmas-slay:audio:/xmas-slay/audio/:'));const cache=await caches.open(name);await cache.put('/xmas-slay/audio/GeneralUser-GS.sf2',new Response('damaged'));})()`);
  await call('Network.setBlockedURLs',{urls:[]});
  await navigate();assert.equal(requests.length,1,'Corrupt bank downloads again');
  await evaluate(`(async()=>{${clear}})()`);
  await call('Network.setBlockedURLs',{urls:['*GeneralUser-GS.sf2*']});
  await navigate('error');await call('Network.setBlockedURLs',{urls:[]});
  await evaluate(`document.getElementById('single-open').click();document.getElementById('start').click()`);
  await wait('ready');
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  for(const [width,height] of [[1366,768],[390,844],[568,320]]){
    await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    await evaluate(`document.getElementById('song-back').click();document.getElementById('help-open').click()`);
    await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    const image=await call('Page.captureScreenshot',{format:'png'});
    await mkdir('.artifacts/audio-cache-review',{recursive:true});
    await writeFile(`.artifacts/audio-cache-review/reduced-${width}x${height}.png`,Buffer.from(image.data,'base64'));
    await evaluate(`document.getElementById('help-back').click();document.getElementById('single-open').click()`);
  }
  assert.deepEqual(errors,[]);
  const report={coldDownload:true,warmVisitWithoutNetwork:true,corruptCacheRecovery:true,failedDownloadRetry:true,reducedMotionLayouts:3};
  await writeFile('.artifacts/audio-cache-review/report.json',JSON.stringify(report,null,2));
  console.log(JSON.stringify(report));
}finally{
  await call('Network.setBlockedURLs',{urls:[]});
  await call('Emulation.setEmulatedMedia',{features:[]});
  await call('Page.close');ws.close();
}
