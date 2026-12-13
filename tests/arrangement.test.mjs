import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { carols } from '../.artifacts/unit/src/game/levels.mjs';
import { arrangeSong, challengeFor, challengeFromKey, sourceNotes, DEFAULT_SELECTION, InstrumentPreferences, defaultSelection, defaultChallenge } from '../.artifacts/unit/src/game/arrangement.mjs';
import { PersonalScores, SCORE_STORAGE_KEY, SCORE_VERSION } from '../.artifacts/unit/src/game/personal-scores.mjs';
import { Leaderboards, periods, boardKey } from '../.artifacts/unit/src/game/leaderboards.mjs';
import { difficultyIds } from '../.artifacts/unit/src/game/difficulty.mjs';
import { OrchestraCore } from '../.artifacts/unit/src/game/orchestra-core.mjs';
import { GameScene } from '../.artifacts/unit/src/game/scene.mjs';
import { GameSession } from '../.artifacts/unit/src/game/session.mjs';

const storage = () => { const data=new Map();return {getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),data}; };

test('every pitched part can replace the melody, preserving every source note exactly once',()=>{
  const ctx=new Proxy({}, {get:(_target,key)=>key==='createLinearGradient'||key==='createRadialGradient'
    ?()=>({addColorStop(){}}):(...args)=>{for(const arg of args)if(typeof arg==='number')assert(Number.isFinite(arg));}});
  for(const song of carols){
    const all=sourceNotes(song);
    assert.equal(all.length,song.score.sourceNotes);
    const tracks=song.backing.performance.tracks.filter(track=>!track.isDrum);
    const selections=[...tracks.map(track=>({lead:false,tracks:[track.id]})),
      {lead:true,tracks:tracks.slice(0,3).map(track=>track.id)}, {lead:false,tracks:tracks.map(track=>track.id)}];
    for(const selection of selections){
      const arranged=arrangeSong(song,selection), automatic=arranged.backing.performance.notes;
      const voices=arranged.notes.flatMap(note=>note.voices.map(voice=>({...voice,time:note.time})));
      const ids=[...voices.map(voice=>voice.sourceId),...automatic.map(note=>note.id)];
      assert.equal(ids.length,all.length);assert.equal(new Set(ids).size,all.length);
      assert.deepEqual(new Set(ids),new Set(all.map(note=>note.id)));
      for(const voice of voices){
        const original=all.find(note=>note.id===voice.sourceId);
        for(const field of ['midi','velocity','program','channel','track','duration','pitch','time'])assert.equal(voice[field],original[field]);
        assert(!original.isDrum);
      }
      assert(automatic.filter(note=>note.isDrum).length===all.filter(note=>note.isDrum).length,'all drum notes remain automatic');
      for(const track of selection.tracks)assert(!automatic.some(note=>note.track===track),'chosen part cannot leak through the automatic bus');
      const game=new GameSession(arranged);
      for(const note of arranged.notes)game.advance(note.time,game.melody.height(note));
      game.finish();assert.equal(game.delivered,arranged.notes.length);assert.equal(game.misses,0);
      const scene=new GameScene(arranged,{});
      for(const [w,h]of [[1280,720],[390,844]]){scene.resize(w,h);scene.update(.016,20,1,true);scene.draw(ctx,new GameSession(arranged),20,true);}
    }
    assert.equal(song.notes.length,song.score.groups,'building arrangements must not change the default source');
  }
});

test('setup identities are canonical, distinct, edition-specific, and reject empty or drum selections',()=>{
  const allKeys=new Set();
  for(const song of carols){
    const tracks=song.backing.performance.tracks.filter(track=>!track.isDrum).map(track=>track.id);
    for(let mask=0;mask<2**tracks.length;mask++)for(const lead of [false,true]){
      const selected=tracks.filter((_,i)=>(mask&2**i)!==0);
      if(!lead&&!selected.length)continue;
      const challenge=challengeFor(song,{lead,tracks:selected});
      assert(!allKeys.has(challenge.key));allKeys.add(challenge.key);
      assert.equal(challengeFor(song,{lead,tracks:[...selected].reverse().concat(selected)}).key,challenge.key);
      assert.deepEqual(challengeFromKey(carols,challenge.key),challenge);
    }
    assert.throws(()=>arrangeSong(song,{lead:false,tracks:[]}),/at least one/);
    const drum=song.backing.performance.tracks.find(track=>track.isDrum);
    if(drum)assert.throws(()=>arrangeSong(song,{lead:true,tracks:[drum.id]}),/pitched/);
    const old=challengeFor({...song,score:{...song.score,sha256:'0'.repeat(64)}},DEFAULT_SELECTION);
    assert.equal(challengeFromKey(carols,old.key),null);
    const standard=arrangeSong(song,DEFAULT_SELECTION);
    assert.equal(challengeFromKey(carols,standard.challenge.key.replace(`-${SCORE_VERSION}-`, '-v2-')), null, 'pre-return-pickup rules must use separate scores');
    assert.equal(standard.notes,song.notes);assert.equal(standard.backing,song.backing);
  }
});

test('instrument preferences persist per song and safely reject damaged or obsolete settings',()=>{
  const saved=storage(),preferences=new InstrumentPreferences(saved),a=carols[0],b=carols[1];
  const selection={lead:false,tracks:[3,4]};preferences.save(a,selection);
  assert.deepEqual(new InstrumentPreferences(saved).load(a),selection);
  assert.deepEqual(preferences.load(b),DEFAULT_SELECTION);
  assert.deepEqual(preferences.load({...a,score:{...a.score,sha256:'different'}}),DEFAULT_SELECTION);
  saved.setItem(`xmas-slay:instruments:${a.id}`,'{broken');assert.deepEqual(preferences.load(a),DEFAULT_SELECTION);
  assert.doesNotThrow(()=>new InstrumentPreferences({getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}}).save(a,selection));
});

test('personal bests are isolated per setup, survive reload, and preserve other tabs and older saves',()=>{
  const saved=storage(),a=challengeFor(carols[0],DEFAULT_SELECTION),b=challengeFor(carols[0],{lead:false,tracks:[3]});
  saved.setItem('xmas-slay:scores:v1',JSON.stringify({version:'v1',bests:{'jingle-bells':99999}}));
  const valid=key=>challengeFromKey(carols,key)!==null;
  const scores=new PersonalScores([],saved,valid);
  assert.equal(scores.best(a.key),null);scores.record(a.key,100);scores.record(b.key,900);
  assert.equal(scores.best(a.key),100);assert.equal(scores.best(b.key),900);assert.equal(scores.record(a.key,50),false);
  assert.equal(scores.record('jingle-bells',100000),false);
  const other=new PersonalScores([],saved,valid);other.record(a.key,300);scores.record(b.key,1000);
  const reload=new PersonalScores([],saved,valid);
  assert.equal(reload.best(a.key),300);assert.equal(reload.best(b.key),1000);assert.equal(reload.completed,2);
  assert(saved.getItem('xmas-slay:scores:v1').includes('99999'));
  assert.equal(JSON.parse(saved.getItem(SCORE_STORAGE_KEY)).version,SCORE_VERSION);
});

test('leaderboard reads and submissions use only the completed setup on all five periods',async()=>{
  const config={gameKey:'test',gameVersion:'1',developmentMode:true,boardPrefix:'test'},calls=[];
  const request=async(url,options)=>{calls.push({url,options});return {ok:true,json:async()=>
    url.includes('/session/')?{session_token:'token',player_identifier:'guest'}:url.includes('/list?')?{items:[]}:{success:true}};};
  const now=Date.UTC(2026,11,9,1),online=new Leaderboards(config,request,storage(),()=>now);
  const a=challengeFor(carols[0],defaultSelection(carols[0])),b=challengeFor(carols[0],{lead:false,tracks:[4]});
  const run={levelId:a.key,score:12345,completedAt:now,submitted:new Set()};
  await online.top(a.key,'all-time');await online.top(b.key,'all-time');
  const pending=online.submit(run,'Flyer');
  run.levelId=b.key;run.score=999999; // The already completed snapshot must not change mid-request.
  await pending;
  const submits=calls.filter(call=>call.url.endsWith('/submit'));
  assert.equal(submits.length,5);
  for(const period of periods){
    const call=submits.find(call=>call.url.includes(encodeURIComponent(boardKey(config,a.key,period))));
    assert(call);assert.deepEqual(JSON.parse(call.options.body),{score:12345});
    const requestedKey = new URL(call.url).pathname.split('/')[3];
    assert.match(requestedKey, /^[a-z0-9_.]+$/, 'submitted keys obey the live API character restrictions');
    assert.notEqual(boardKey(config,a.key,period),boardKey(config,b.key,period));
  }
  assert.equal(run.submitted.size,5);
  run.levelId=a.key; run.score=12345;
  const before=calls.length;await online.submit(run,'Flyer');
  assert.equal(calls.slice(before).filter(call=>call.url.endsWith('/submit')).length,0,'retry cannot resubmit completed boards');
});

test('native browser fetch retains the Window receiver through login, reading, naming and submission', async t => {
  const config = { gameKey: 'test', gameVersion: '1', developmentMode: true, boardPrefix: 'test' };
  const calls = [];
  // Node fetch and arrow-function mocks tolerate an arbitrary receiver; Chrome
  // does not. Reproduce the actual exception captured in the published game.
  t.mock.method(globalThis, 'fetch', async function (url, options) {
    if (this !== globalThis) throw new TypeError("Failed to execute 'fetch' on 'Window': Illegal invocation");
    calls.push({ url, options });
    const body = url.includes('/session/') ? { session_token: 'token', player_identifier: 'guest' }
      : url.includes('/list?') ? { items: null, pagination: { total: 0 } }
      : url.endsWith('/player/name') ? { name: 'Flyer' } : { rank: 1, score: 12345 };
    return new Response(JSON.stringify(body), { status: 200 });
  });
  const now = Date.UTC(2026, 11, 13, 3);
  const online = new Leaderboards(config, undefined, storage(), () => now);
  const challenge = challengeFor(carols[0], defaultSelection(carols[0]));
  const run = Object.freeze({ levelId: challenge.key, score: 12345, completedAt: now, submitted: new Set() });
  assert.deepEqual(await online.top(challenge.key, 'all-time'), []);
  assert.deepEqual(await online.submit(run, 'Flyer'), { failed: 0, expired: 0 });
  assert.equal(run.submitted.size, 5);
  assert.equal(calls.filter(call => call.url.endsWith('/submit')).length, 5);
  assert.equal(calls.find(call => call.url.endsWith('/player/name')).options.method, 'PATCH');
  assert.equal(calls.length, 8, 'one login, one read, one name save and five score writes');
});

test('all released board keys are valid and distinct without changing local challenge identities', () => {
  const config = { boardPrefix: 'xmas-slay-v1' }, keys = new Set();
  for (const song of carols) for (const difficulty of difficultyIds) {
    const challenge = challengeFor(song, defaultSelection(song), difficulty);
    assert.equal(challengeFromKey(carols, challenge.key).key, challenge.key);
    for (const period of periods) {
      const key = boardKey(config, challenge.key, period);
      assert.match(key, /^[a-z0-9_.]+$/);
      assert(key.startsWith('xmas_slay_v1_'));
      assert(!keys.has(key), `${song.id} ${difficulty} ${period} must have its own board`);
      keys.add(key);
    }
  }
  assert.equal(keys.size, carols.length * difficultyIds.length * periods.length);
  assert.equal(boardKey(config, 'jingle-bells-v3', 'all-time'), 'xmas_slay_v1_jingle_bells_v3_all_time');
  assert.throws(() => boardKey(config, 'Invalid ID', 'today'), /Leaderboard keys require/);
});

test('game rankings accept the captured empty-board response without accepting an invalid list', async () => {
  const empty = JSON.parse(await readFile(new URL('./fixtures/lootlocker-empty-leaderboard.json', import.meta.url), 'utf8'));
  const config = { gameKey: 'test', gameVersion: '1', developmentMode: true, boardPrefix: 'test' };
  const challenge = challengeFor(carols[0], defaultSelection(carols[0]));
  let payload = empty;
  const request = async url => ({ ok: true, json: async () => url.includes('/session/')
    ? { session_token: 'token', player_identifier: 'guest' } : payload });
  const online = new Leaderboards(config, request, storage());
  assert.deepEqual(await online.top(challenge.key, 'today'), []);
  payload = { items: [{ rank: 1, score: 500, player: { name: 'Flyer' } }], pagination: { total: 1 } };
  assert.deepEqual(await online.top(challenge.key, 'today'), [{ rank: 1, score: 500, name: 'Flyer' }]);
  payload = { items: null, pagination: { total: 1 } };
  await assert.rejects(online.top(challenge.key, 'today'), /invalid list/);
});

test('missed selected piano stays silent while unselected parts and drums continue',()=>{
  const base=carols[0],song=arrangeSong(base,{lead:false,tracks:[3]}),played=[];
  const core=new OrchestraCore({start:(note,channel)=>played.push({...note,channel}),stop(){},silence(){},render(){}},1000);
  core.setSong(song.backing.performance);core.sync(0,0,1,true);
  for(let time=0;time<12;time+=.01)core.render(new Float32Array(10),new Float32Array(10),time);
  assert(!played.some(note=>note.channel>=16 && note.channel<48));assert(!played.some(note=>note.track===3));
  assert(played.some(note=>note.isDrum && note.channel===9));
  core.playLead(song.notes[0].voices,0,1,12);
  assert(played.filter(note=>note.channel>=16 && note.channel<48).every(note=>note.program===0));
});
