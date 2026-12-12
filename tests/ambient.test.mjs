import test from 'node:test';
import assert from 'node:assert/strict';
import { twinkleLevel, windowLevel, chimneySmoke, drawChimneySmoke, drawFestiveLight } from '../.artifacts/unit/src/render/ambient.mjs';
import { drawWorkshop } from '../.artifacts/unit/src/game/workshop.mjs';
import { drawNorthPole } from '../.artifacts/unit/src/game/departure.mjs';
import { cottageShape, drawCottage } from '../.artifacts/unit/src/game/cottages.mjs';
import { GameScene } from '../.artifacts/unit/src/game/scene.mjs';
import { GameSession } from '../.artifacts/unit/src/game/session.mjs';
import { stageCarol } from '../.artifacts/unit/src/game/journey.mjs';
import { jingleBells } from '../.artifacts/unit/src/game/levels.mjs';
import { VillageSilhouetteLayer } from '../.artifacts/unit/src/render/layers.mjs';
import { ForegroundTreesLayer } from '../.artifacts/unit/src/render/layers/trees.mjs';
import { TUNING } from '../.artifacts/unit/src/game/types.mjs';

function record(draw, initialAlpha = 1) {
  const calls = [], stack = [], state = { globalAlpha: initialAlpha };
  const ctx = new Proxy(state, { get(target, key) {
    if (key in target) return target[key];
    if (key === 'createLinearGradient' || key === 'createRadialGradient') return (...args) => {
      const gradient = { args, stops: [] };
      Object.defineProperty(gradient, 'addColorStop', { value: (...stop) => gradient.stops.push(stop) });
      return gradient;
    };
    if (key === 'save') return () => stack.push({ ...state });
    if (key === 'restore') return () => {
      assert(stack.length > 0);
      const previous = stack.pop(); for (const k of Object.keys(state)) delete state[k]; Object.assign(state, previous);
    };
    return (...args) => {
      for (const value of args.flat()) if (typeof value === 'number') assert(Number.isFinite(value), key);
      calls.push([key, ...args, state.fillStyle, state.strokeStyle, state.globalAlpha]);
    };
  } });
  draw(ctx); assert.equal(stack.length, 0); assert.equal(state.globalAlpha, initialAlpha);
  return calls;
}

test('fairy lights fade independently and continuously while windows retain a quiet warm glow', () => {
  for (let seed = -12; seed <= 20; seed++) {
    const levels = [], windows = [];
    for (let frame = 0; frame < 1200; frame++) {
      const t = frame / 60, level = twinkleLevel(t, seed), indoor = windowLevel(t, seed);
      assert(level >= .18 && level <= 1); assert(indoor >= .815 && indoor <= .985);
      if (frame) assert(Math.abs(level - levels.at(-1)) < .06, 'no abrupt flashing');
      levels.push(level); windows.push(indoor);
    }
    assert(Math.max(...levels) - Math.min(...levels) > .55);
    assert(Math.max(...windows) - Math.min(...windows) > .08);
  }
  assert(new Set(Array.from({ length: 20 }, (_, i) => twinkleLevel(2.1, i))).size > 15);
  assert.notEqual(twinkleLevel(2.1, 4), twinkleLevel(2.1, 5));
});

test('procedural smoke rises, curls, expands and fades with invisible recycling and bounded cost', () => {
  const a = chimneySmoke(0, 1729), b = chimneySmoke(.1, 1729);
  assert.equal(a.length, 7); assert.equal(chimneySmoke(100000, -9).length, 7);
  let rising = 0;
  for (let i = 0; i < a.length; i++) {
    if (b[i].y < a[i].y) { rising++; assert(b[i].radius > a[i].radius); }
    assert.notEqual(a[i].x, b[i].x);
  }
  assert(rising >= 6);
  for (const time of [0, .1, 1, 4.6, 30, 100000]) for (const puff of chimneySmoke(time, 19)) {
    assert(puff.y <= 0 && puff.y >= -60); assert(puff.radius >= 2.3 && puff.radius < 14);
    assert(puff.opacity >= 0 && puff.opacity <= .18);
  }
  // Weighted visual moments stay continuous even when a particular puff wraps.
  const moment = t => chimneySmoke(t, 1729).reduce((sum, p) => sum + p.opacity * (p.x + p.y + p.radius), 0);
  for (let t = 0; t < 10; t += .002) assert(Math.abs(moment(t + 1e-6) - moment(t)) < .001);
  assert.deepEqual(chimneySmoke(3.4, 19), chimneySmoke(3.4, 19));
  assert.notDeepEqual(chimneySmoke(3.4, 19), chimneySmoke(3.4, 20));
});

test('ambient drawing respects inherited opacity and balances Canvas state', () => {
  for (const alpha of [.1, .5, 1]) {
    const calls = record(ctx => {
      drawFestiveLight(ctx, 10, 20, 2, '#efc780', 2, 7);
      drawChimneySmoke(ctx, 10, 20, 2, 7);
    }, alpha);
    assert(calls.every(call => call.at(-1) >= 0 && call.at(-1) <= alpha));
  }
});

const windowGlows = calls => calls.filter(call => call[0] === 'fill'
  && call[1]?.stops?.some(([, color]) => color === 'rgba(255,183,62,.48)'));
const christmasLights = calls => calls.filter(call => call[0] === 'fill' && call[1] === '#fff9e8');

test('waiting and active houses have dark windows and Christmas lights; delivery switches on only the windows', () => {
  for (const distant of [false, true]) {
    const cottage = cottageShape(19, distant ? .46 : 1);
    const draw = (delivered, active = false) => record(ctx => drawCottage(ctx, cottage, 19, delivered, active, distant, true, 2));
    const waiting = draw(false), active = draw(false, true), delivered = draw(true);
    assert.equal(windowGlows(waiting).length, 0);
    assert.equal(windowGlows(active).length, 0);
    assert.equal(windowGlows(delivered).length, cottage.stories * 2);
    assert(christmasLights(waiting).length > 0, 'Christmas bulbs are already lit');
    assert.deepEqual(christmasLights(active), christmasLights(waiting));
    assert.deepEqual(christmasLights(delivered), christmasLights(waiting));
  }
});

test('house windows light on successful present arrival, stay dark for misses and roofs, and reset for a new run', () => {
  const level = { id:'lights', title:'Lights', artist:'Test', audioUrl:'/test.mp3', duration:20,
    bpm:120, seed:19, notes:[{ id:'house', time:4, pitch:'C6', kind:'fly' }] };
  const scene = new GameScene(level, {}), note = level.notes[0];
  let session = new GameSession(level);
  scene.resize(1280,720);
  const draw = time => {
    scene.update(0,time,1,false);
    return record(ctx => scene.drawHouse(ctx,note,session,time));
  };
  assert.equal(windowGlows(draw(4)).length, 0);
  for (const judgment of ['miss','roof','perfect','good']) for (const contact of [4,4.7]) {
    session.resolved.set(note.id, { note, judgment, time:contact });
    const arrival = Math.max(contact + .2, note.time + TUNING.flightTime);
    assert.equal(windowGlows(draw(arrival - .01)).length, 0, 'windows wait for the gift');
    const success = judgment === 'perfect' || judgment === 'good';
    assert.equal(windowGlows(draw(arrival)).length > 0, success, judgment);
    assert.equal(windowGlows(draw(arrival + .1)).length > 0, success, 'delivered windows stay on');
  }
  session = new GameSession(level); scene.reset();
  assert.equal(windowGlows(draw(4)).length, 0);
});

test('workshop, polar scenes and near/far cottages all animate from the supplied clock', () => {
  const cottage = cottageShape(19, 1);
  const renderers = [
    (ctx,t) => drawWorkshop(ctx,t),
    (ctx,t) => drawNorthPole(ctx,390,844,0,1,true,t),
    (ctx,t) => drawNorthPole(ctx,1280,720,0,.4,false,t),
    ...[false,true].map(distant => (ctx,t) => drawCottage(ctx,cottage,19,false,false,distant,true,t)),
  ];
  for (const render of renderers) {
    const first = record(ctx => render(ctx,0));
    assert.notDeepEqual(first,record(ctx => render(ctx,1.3)));
    assert.deepEqual(first,record(ctx => render(ctx,0)), 'revisiting a time reproduces the same effects');
  }
});

test('game scenery effects freeze on pause, survive resize, reset, and animate on departure and return', () => {
  const level = stageCarol(jingleBells), session = new GameSession(level);
  for (const time of [0, 20, level.journey.legs.at(-1).end - .1]) {
    const scene = new GameScene(level, {}); scene.resize(1280,720);
    scene.update(.5,time,1,true);
    const clock = scene.elapsed, before = record(ctx => scene.draw(ctx,session,time,false));
    scene.update(10,time,1,false);
    assert.equal(scene.elapsed,clock);
    assert.deepEqual(before,record(ctx => scene.draw(ctx,session,time,false)));
    scene.resize(390,844); assert.equal(scene.elapsed,clock);
    scene.update(.5,time,2,true); assert.equal(scene.elapsed,1, 'tempo does not speed up scenery effects');
    scene.reset(); assert.equal(scene.elapsed,0);
  }
  for (const fps of [30,60,120]) {
    const scene = new GameScene(level, {}); scene.resize(390,844);
    for (let i=0;i<fps;i++) scene.update(1/fps,0,1,true);
    assert(Math.abs(scene.elapsed-1)<1e-12);
  }
});

test('the older village and decorated tree layers animate and freeze on a zero time step', () => {
  for (const layer of [new VillageSilhouetteLayer(1280,720), new ForegroundTreesLayer(1280,720,{ lights:{ chance:1 } })]) {
    const draw = () => record(ctx => layer.draw(ctx,{ x:0,y:0 }));
    const first = draw(); layer.update(.9); const next = draw();
    assert.notDeepEqual(first,next); layer.update(0); assert.deepEqual(next,draw());
  }
});
