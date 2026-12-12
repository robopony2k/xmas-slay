import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
const root = resolve('dist');
// Pages serves static files: the entry must reference Vite's built bundles,
// under the repository path, rather than the development /src entry points.
const entry = await readFile(resolve(root, 'index.html'), 'utf8');
const pageBase = '/xmas-slay/';
const entryAssets = [];
for (const [tag] of entry.matchAll(/<(?:script|link)\b[^>]*>/gi)) {
  const href = /\b(?:src|href)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
  if (!href || /^(?:data:|https?:|\/\/)/i.test(href)) continue;
  assert(href.startsWith(pageBase + 'assets/'), `Entry asset must use the Pages bundle path: ${href}`);
  const path = href.slice(pageBase.length).split(/[?#]/)[0];
  assert(!/\.tsx?$/.test(path), `Uncompiled TypeScript in release entry: ${href}`);
  assert((await stat(resolve(root, path))).isFile(), `Missing entry asset: ${href}`);
  entryAssets.push(path);
}
assert(entryAssets.some(path => path.endsWith('.js')), 'Release entry has no compiled JavaScript');
assert(entryAssets.some(path => path.endsWith('.css')), 'Release entry has no bundled CSS');
async function files(dir) {
  return (await Promise.all((await readdir(dir, { withFileTypes: true })).map(async item =>
    item.isDirectory() ? files(resolve(dir, item.name)) : [resolve(dir, item.name)]))).flat();
}
const shipped = await files(root);
for (const path of shipped) assert(!/\.(mp3|mid|musicxml)$|[\\/](catalog\.json|CHART_AUDIT\.md|MIDI_AUDIT\.md)$/.test(path), `Archived asset shipped: ${path}`);
const required = ['music/CREDITS.md', 'music/sheetsound-licence.html', 'maps/CREDITS.md', 'maps/world-land.svg',
  'audio/THIRD_PARTY.md', 'audio/GeneralUser-GS-LICENSE.txt', 'audio/GeneralUser-GS.sf2',
  ...['SpessaSynth-Apache-2.0', 'Tonejs-Midi-MIT', 'midi-file-MIT', 'array-flatten-MIT', 'fflate-MIT', 'stb-vorbis-Apache-2.0'].map(name => `audio/licenses/${name}.txt`)];
for (const path of required) assert((await stat(resolve(root, path))).size > 0, `Missing release notice or asset: ${path}`);
for (const path of required.filter(path => path.endsWith('.md'))) {
  const absolute = resolve(root, path), text = await readFile(absolute, 'utf8');
  for (const [, href] of text.matchAll(/\]\(([^)]+)\)/g)) {
    if (/^https?:|^#/.test(href)) continue;
    const target = resolve(dirname(absolute), href.split('#')[0]);
    assert(target.startsWith(root + '\\') || target.startsWith(root + '/'), `Notice link escapes release: ${href}`);
    assert((await stat(target)).isFile(), `Broken release notice link: ${path}: ${href}`);
  }
}
const license = await readFile(resolve(root, 'music/sheetsound-licence.html'), 'utf8');
assert(!/<script\b|<link\b|<iframe\b/i.test(license), 'Bundled license must work without website assets');
console.log(`Release verified: ${shipped.length} files, active assets and all notices present; archives excluded.`);
