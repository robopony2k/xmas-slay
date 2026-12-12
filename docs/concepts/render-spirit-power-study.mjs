// Run from the repository root: node docs/concepts/render-spirit-power-study.mjs
import ts from 'typescript';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { createSpiritStudy, cheerMotion } from './spirit-power-study.mjs';
const { createCanvas } = createRequire(import.meta.url)('../../.tools/notation-preview/node_modules/@napi-rs/canvas');
const compiled=new Set(), root=resolve('.artifacts/spirit-study');
async function compile(file){
  if(compiled.has(file))return;compiled.add(file);
  const source=await readFile(file,'utf8');
  let js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
  for(const match of [...js.matchAll(/from ["'](\.[^"']+)["']/g)]){
    const spec=match[1];await compile(resolve(dirname(file),spec+'.ts'));
    js=js.replaceAll(`from "${spec}"`,`from "${spec}.mjs"`).replaceAll(`from '${spec}'`,`from '${spec}.mjs'`);
  }
  const out=resolve(root,relative(resolve('.'),file).replace(/\.ts$/,'.mjs'));
  await mkdir(dirname(out),{recursive:true});await writeFile(out,js);
}
await compile(resolve('src/render/layers/santa.ts'));await compile(resolve('src/game/cottages.ts'));
const {SantaSleighLayer}=await import(pathToFileURL(resolve(root,'src/render/layers/santa.mjs')));
const {drawDeerArt,drawSleighArt,deerGait}=await import(pathToFileURL(resolve(root,'src/render/layers/team-art.mjs')));
const {cottageShape,drawCottage}=await import(pathToFileURL(resolve(root,'src/game/cottages.mjs')));
const study=createSpiritStudy({SantaSleighLayer,drawDeerArt,drawSleighArt,deerGait,cottageShape,drawCottage,createCanvas});
assert.equal(cheerMotion(0,0,1,1),null,'Cruise has no emitted cheer');
for(const tier of [1,2,3]) {
  const launch=Array.from({length:48},(_,i)=>cheerMotion(tier,i,0,1));
  assert.ok(launch.every(p=>p.x===0&&p.y===0),'All trajectories begin at their sleigh source');
  for(const axis of ['vx','vy']) assert.ok(launch.some(p=>p[axis]>0)&&launch.some(p=>p[axis]<0),'Launch covers every direction');
  const trail=Array.from({length:48},(_,i)=>cheerMotion(tier,i,1.2,1));
  assert.ok(trail.reduce((sum,p)=>sum+p.x,0)<0,'Flight leaves cheer behind');
}
assert.ok(Math.hypot(cheerMotion(3,5,0,1).vx,cheerMotion(3,5,0,1).vy)>Math.hypot(cheerMotion(2,5,0,1).vx,cheerMotion(2,5,0,1).vy),'Higher tiers launch faster');
assert.ok(cheerMotion(3,5,1,2).x<cheerMotion(3,5,1,.8).x,'Faster flight leaves a longer rearward wake');
for(const low of [false,true]){
  const canvas=createCanvas(1600,1160);study.draw(canvas.getContext('2d'),1.7,1,low);
  await writeFile(`docs/concepts/spirit-power-${low?'reduced':'standard'}-v8.png`,canvas.toBuffer('image/png'));
}
console.log('Rendered both concept sheets. Verified zero cruise emission, common sleigh source, radial launch, rising ejection speed and rearward flight drift.');
