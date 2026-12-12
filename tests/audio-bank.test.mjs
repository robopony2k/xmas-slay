import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { AudioBank } from '../.artifacts/unit/src/game/audio-bank.mjs';

const data = new TextEncoder().encode('test instrument bytes').buffer;
const metadata = { file: 'bank.sf2', bytes: data.byteLength, sha256: createHash('sha256').update(new Uint8Array(data)).digest('hex') };
function fixture({ blocked = false, quota = false, crypto = webcrypto } = {}) {
  const stores = new Map(), calls = [];
  const storage = {
    async open(name) {
      if (blocked) throw Error('storage denied');
      if (!stores.has(name)) stores.set(name, new Map());
      const entries = stores.get(name);
      return { async match(key) { return entries.get(key)?.clone(); },
        async put(key,response) { if(quota) throw Error('quota'); entries.set(key,response.clone()); },
        async delete(key) { return entries.delete(key); } };
    },
    async keys() { return [...stores.keys()]; },
    async delete(key) { return stores.delete(key); },
  };
  const environment = { storage: () => storage, crypto: () => crypto,
    request: async url => { calls.push(url); return new Response(data.slice(0)); } };
  const bank = () => new AudioBank('/xmas-slay/audio/bank.sf2', metadata, environment);
  return { stores, calls, storage, environment, bank };
}

test('audio bytes load once concurrently and persist across loader instances', async () => {
  const f=fixture(), bank=f.bank(); const first=bank.load();
  assert.equal(first,bank.load()); assert.deepEqual(await first,data); assert.equal(f.calls.length,1);
  assert.deepEqual(await f.bank().load(),data); assert.equal(f.calls.length,1);
});
test('audio cache rejects corrupt bytes and removes only older caches for this game path', async () => {
  const f=fixture(); await f.bank().load();
  const current=[...f.stores.keys()][0];
  f.stores.get(current).set('/xmas-slay/audio/bank.sf2',new Response(new Uint8Array(data.byteLength)));
  const old=current.replace(metadata.sha256,'old');
  f.stores.set(old,new Map()); f.stores.set('another-game:audio',new Map());
  await f.bank().load(); assert.equal(f.calls.length,2);
  assert(!f.stores.has(old)); assert(f.stores.has('another-game:audio'));
});
test('blocked storage, quota failures, and missing Web Crypto leave network audio usable', async () => {
  for (const options of [{blocked:true},{quota:true},{crypto:undefined}]) {
    const f=fixture(options);
    if ('crypto' in options) f.environment.crypto=()=>undefined;
    assert.deepEqual(await f.bank().load(),data);
  }
});
test('failed, truncated and incorrect downloads clear the in-flight promise for retry', async () => {
  for (const response of [() => { throw Error('offline'); }, () => new Response('',{status:503}),
    () => new Response('short'), () => new Response(new Uint8Array(data.byteLength))]) {
    const f=fixture(), good=f.environment.request;
    f.environment.request=async()=>response(); const bank=f.bank();
    await assert.rejects(bank.load()); f.environment.request=good;
    assert.deepEqual(await bank.load(),data);
  }
});
test('a new audio digest does not reuse an older bank', async () => {
  const f=fixture();await f.bank().load();
  const next=new TextEncoder().encode('updated instruments!!').buffer;
  const meta={...metadata,bytes:next.byteLength,sha256:createHash('sha256').update(new Uint8Array(next)).digest('hex')};
  f.environment.request=async()=>new Response(next.slice(0));
  assert.deepEqual(await new AudioBank('/xmas-slay/audio/bank.sf2',meta,f.environment).load(),next);
  assert.equal(f.stores.size,1);
});
