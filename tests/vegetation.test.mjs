import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { Vegetation, DEFAULT_VEGETATION, REGIONAL_VEGETATION, vegetationFor,
  TREE_HEIGHT_RANGES, VILLAGE_COTTAGE_HEIGHT, vegetationPalettes, drawVegetationTree } from '../.artifacts/unit/src/game/vegetation.mjs';
import { chapterDefinitions } from '../.artifacts/unit/src/game/campaign.mjs';
import { GameScene } from '../.artifacts/unit/src/game/scene.mjs';
import { jingleBells } from '../.artifacts/unit/src/game/levels.mjs';

const snapshot = trees => JSON.parse(JSON.stringify(trees));
const sample = (vegetation, layer, left = 0, right = 4000) => [...vegetation.visibleTrees(layer, left, right)];

test('tree geometry and identities survive scrolling, cache eviction, and returning to a region', () => {
  const a = new Vegetation(71), b = new Vegetation(71);
  const original = sample(a, 2), expected = snapshot(original);
  assert.deepEqual(snapshot(sample(b, 2)), expected);
  const overlap = sample(a, 2, 100, 500);
  for (const tree of overlap) assert.strictEqual(tree, original.find(t => t.id === tree.id), 'visible overlap reuses geometry');
  for (let x = 10000; x < 50000; x += 1000) sample(a, 1, x, x + 600);
  assert(a.cells.size <= 96, 'long flights keep a bounded geometry cache');
  assert.deepEqual(snapshot(sample(a, 2)), expected, 'evicted cells regenerate identically');
  a.setProfile(REGIONAL_VEGETATION.oceania); sample(a, 2);
  a.setProfile(DEFAULT_VEGETATION);
  assert.deepEqual(snapshot(sample(a, 2)), expected);
  assert.notDeepEqual(snapshot(sample(new Vegetation(72), 2)), expected);
});

test('all chapters use the planned mixtures with smaller distant trees and bounded mature specimens', () => {
  for (const chapter of chapterDefinitions) {
    const profile = vegetationFor(chapter.scenery);
    assert.strictEqual(profile, REGIONAL_VEGETATION[chapter.id]);
    const vegetation = new Vegetation(29, profile), kinds = new Map();
    for (let layer = 0; layer < 3; layer++) {
      const trees = sample(vegetation, layer, -3000, 9000);
      for (const tree of trees) {
        const ratio = tree.height / VILLAGE_COTTAGE_HEIGHT, [min, max] = TREE_HEIGHT_RANGES[layer];
        assert(ratio >= min - 1e-8 && ratio <= (tree.mature ? 1.6 : max) + 1e-8, `${chapter.id}: ${ratio}`);
        assert(profile.mix.some(entry => entry.kind === tree.kind));
        assert(tree.width > 0 && Number.isFinite(tree.width));
        if (layer === 2) kinds.set(tree.kind, (kinds.get(tree.kind) ?? 0) + 1);
        for (const path of [...tree.geometry.foliage.map(s => s.path), ...tree.geometry.branches.map(b => b.path), ...tree.geometry.snow]) {
          for (const command of path) for (let i = 1; i < command.length; i++) {
            assert(Number.isFinite(command[i]));
            if (i % 2 === 0) assert(command[i] >= -1 - 1e-8 && command[i] < .1, 'geometry stays within its specified height');
          }
        }
      }
      assert(new Set(trees.map(t => t.id)).size === trees.length);
      assert(trees.filter(t => t.mature).length / trees.length < .10);
    }
    const total = [...kinds.values()].reduce((a, b) => a + b, 0);
    for (const entry of profile.mix) assert(Math.abs((kinds.get(entry.kind) ?? 0) / total - entry.weight / 100) < .08,
      `${chapter.id}: ${entry.kind} is represented at its intended frequency`);
  }
  assert.strictEqual(vegetationFor(null), DEFAULT_VEGETATION);
  for (const kind of ['pine', 'round', 'acacia', 'palm']) {
    const profile = vegetationFor({ trees: kind });
    assert(profile.mix.some(entry => entry.kind === kind), 'legacy scenery selectors remain supported');
  }
});

test('groves have clearings, irregular spacing, and three distinct pine variants', () => {
  const forest = sample(new Vegetation(3), 2, 0, 10000);
  const savanna = sample(new Vegetation(3, REGIONAL_VEGETATION['east-south-africa']), 2, 0, 10000);
  const gaps = trees => trees.slice(1).map((tree, i) => tree.worldX - trees[i].worldX - (tree.width + trees[i].width) / 2);
  for (const trees of [forest, savanna]) {
    const spacing = gaps(trees);
    assert(spacing.some(gap => gap > 25), 'clear ground separates groves');
    assert(spacing.some(gap => gap < 0), 'some crowns overlap within groves');
    assert(new Set(spacing.map(gap => Math.round(gap))).size > 15, 'spacing is not a repeating row');
  }
  assert(forest.length > savanna.length, 'pine regions retain a fuller woodland character');
  const pines = forest.filter(t => t.kind === 'pine');
  assert.equal(new Set(pines.map(t => t.variant)).size, 3);
  assert(new Set(pines.map(t => JSON.stringify(t.geometry))).size === pines.length, 'individual silhouettes vary');
  const coverage = trees => {
    const intervals = trees.map(tree => [Math.max(0, tree.worldX - tree.width / 2), Math.min(10000, tree.worldX + tree.width / 2)])
      .sort((a, b) => a[0] - b[0]);
    let covered = 0, end = 0;
    for (const [left, right] of intervals) { covered += Math.max(0, right - Math.max(end, left)); end = Math.max(end, right); }
    return covered / 10000;
  };
  assert(coverage(forest) >= .50 && coverage(forest) <= .65, 'forest crowns leave substantial clearings');
  assert(coverage(savanna) >= .15 && coverage(savanna) <= .30, 'savanna remains open ground with scattered groves');
});

test('tree roots follow the rendered terrain and cottage scale at every chapter, viewport, and flight phase', () => {
  const ctx = new Proxy({}, { get: () => () => {} });
  const scene = new GameScene(jingleBells, {});
  const geometryById = new Map();
  for (const chapter of chapterDefinitions) {
    scene.setRegion(chapter.scenery);
    for (const [w, h] of [[390, 844], [568, 320], [1280, 720], [1920, 1080]]) {
      scene.resize(w, h);
      for (const time of [0, 1.5, 12, 90]) {
        scene.flight.reset(); scene.flight.begin(); scene.flight.update(0, time, 0, 0, true);
        scene.update(0, time, 1, false);
        let count = 0;
        scene.tree = (_ctx, x, y, tree) => {
          count++;
          const offset = scene.scroll * [.08, .15, .20][tree.layer];
          const left = Math.floor(x / 20) * 20, t = (x - left) / 20;
          const surface = scene.landscapeGroundY(left + offset, tree.layer) * (1 - t)
            + scene.landscapeGroundY(left + 20 + offset, tree.layer) * t;
          assert(Math.abs(y - surface - .4 * scene.houseScale) < 1e-7);
          assert(tree.height * scene.houseScale <= VILLAGE_COTTAGE_HEIGHT * scene.houseScale * 1.6 + 1e-8);
          const key = `${chapter.id}/${tree.id}`;
          const normalized = JSON.stringify(tree.geometry);
          if (geometryById.has(key)) assert.equal(normalized, geometryById.get(key), 'resizing retains tree shape');
          else geometryById.set(key, normalized);
        };
        scene.drawLandscape(ctx);
        assert(count > 0);
      }
    }
  }
});

test('all seven families draw finite paths; warm regions and the far band receive no snow accents', () => {
  const palette = vegetationPalettes(null)[2];
  for (const kind of ['pine', 'palm', 'acacia', 'round', 'eucalyptus', 'cypress', 'bare']) {
    const tree = sample(new Vegetation(14, { coverage: .35, mix: [{ kind, weight: 100 }] }), 2)[0];
    let fills = 0;
    const ctx = new Proxy({}, { get: (_obj, name) => (...args) => {
      assert(args.every(value => typeof value !== 'number' || Number.isFinite(value)));
      if (name === 'fill') fills++;
    }});
    drawVegetationTree(ctx, tree, 80, 90, .55, palette, false);
    const warmFills = fills; fills = 0;
    drawVegetationTree(ctx, tree, 80, 90, .55, palette, true);
    assert(fills >= warmFills);
    if (kind === 'palm' || kind === 'acacia' || kind === 'eucalyptus') assert.equal(fills, warmFills);
    fills = 0;
    drawVegetationTree(ctx, { ...tree, layer: 0 }, 80, 90, .55, palette, true);
    assert.equal(fills, warmFills);
  }
});

test('the silent scenery study renders its gallery and supports pause, resize, seeds, takeoff and real world borders', async t => {
  const html = await readFile('docs/scenery-preview.html', 'utf8');
  const frames = [], elements = new Map();
  const gradient = { addColorStop() {} };
  const ctx = new Proxy({}, { get: (obj, name) => obj[name] ?? ((...args) => {
    assert(args.every(value => typeof value !== 'number' || Number.isFinite(value)), `${String(name)} has finite geometry`);
    if (name === 'createLinearGradient' || name === 'createRadialGradient') return gradient;
  }) });
  class Element {
    value = ''; textContent = ''; children = []; options = []; attributes = {};
    width = 1280; height = 720;
    getContext() { return ctx; }
    add(option) { this.options.push(option); }
    get selectedOptions() { return [this.options.find(option => option.value === this.value)]; }
    setAttribute(key, value) { this.attributes[key] = value; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
  }
  for (const [, id] of html.matchAll(/\bid="([^"]+)"/g)) elements.set(id, new Element());
  const chapter = elements.get('chapter');
  chapter.options = [{ value: 'standalone', text: 'Standalone carol' }, { value: 'world', text: 'World route' }];
  chapter.value = 'standalone'; elements.get('size').value = '1280,720';
  elements.get('seed').value = '14'; elements.get('tempo').value = '1';
  const globals = { document: { getElementById: id => elements.get(id), createElement: () => new Element() },
    matchMedia: () => ({ matches: false }), requestAnimationFrame: callback => frames.push(callback),
    Option: class { constructor(text, value) { this.text = text; this.value = value; } } };
  for (const [name, value] of Object.entries(globals)) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
    t.after(() => descriptor ? Object.defineProperty(globalThis, name, descriptor) : delete globalThis[name]);
  }
  const source = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
    .replaceAll(/'\.\.\/src\/([^']+)\.ts'/g, (_match, file) => JSON.stringify(pathToFileURL(resolve(`.artifacts/unit/src/${file}.mjs`)).href));
  await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  assert.equal(elements.get('gallery').children.length, 12);
  assert.equal(chapter.options.length, 14);
  const initial = elements.get('status').textContent;
  elements.get('pause').onclick();
  assert.equal(elements.get('pause').textContent, 'Play');
  frames.shift()(performance.now() + 100);
  assert.equal(elements.get('status').textContent, initial, 'paused preview holds its flight time');
  for (const definition of chapterDefinitions) { chapter.value = definition.id; chapter.onchange(); }
  elements.get('size').value = '390,844'; elements.get('size').onchange();
  assert.equal(elements.get('scene').width, 390); assert.equal(elements.get('scene').height, 844);
  elements.get('seed').value = '22'; elements.get('seed').onchange();
  elements.get('takeoff').onclick();
  assert(elements.get('status').textContent.includes('0.0 s'));
  assert(elements.get('status').textContent.includes('takeoff'));
  elements.get('border').onclick();
  assert.equal(chapter.value, 'world');
  assert(elements.get('status').textContent.includes('Pacific & Oceania'));
  const before = Number(elements.get('seek').value);
  elements.get('seek').value = String(before + 1); elements.get('seek').oninput();
  assert(elements.get('status').textContent.includes('East & Southeast Asia'), 'crosses the real first chapter boundary');
  elements.get('tempo').value = '2'; elements.get('tempo').onchange();
});
