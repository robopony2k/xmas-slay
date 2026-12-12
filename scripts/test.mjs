import ts from 'typescript';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Compile the real TypeScript modules to an ignored test artifact. No test framework dependency.
const compiled = new Set();
async function compile(relative) {
  if (compiled.has(relative)) return;
  compiled.add(relative);
  const source = await readFile(resolve(relative), 'utf8');
  const out = resolve('.artifacts/unit', relative.replace(/\.ts$/, '.mjs').replace(/\.json$/, '.mjs'));
  await mkdir(dirname(out), { recursive: true });
  if (relative.endsWith('.json')) { await writeFile(out, `export default ${source};`); return; }
  let js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  js = js.replace(/import workletUrl from ["'][^"']+\?worker&url["'];/, 'const workletUrl = "/test-orchestra-worklet.js";');
  js = js.replaceAll('import.meta.env.BASE_URL', '"/xmas-slay/"');
  const imports = [...js.matchAll(/from ["'](\.[^"']+)["']/g)];
  for (const match of imports) {
    const specifier = match[1];
    const dependency = resolve(dirname(relative), specifier + (specifier.endsWith('.json') ? '' : '.ts'));
    const cwd = resolve('.');
    await compile(dependency.slice(cwd.length + 1).replaceAll('\\', '/'));
    js = js.replaceAll(`from "${specifier}"`, `from "${specifier.replace(/\.json$/, '')}.mjs"`)
      .replaceAll(`from '${specifier}'`, `from '${specifier.replace(/\.json$/, '')}.mjs'`);
  }
  await writeFile(out, js);
}
for (const file of ['src/main.ts', 'src/game/orchestra-core.ts', 'src/game/soundfont-sink.ts', 'src/game/orchestra-worklet.ts']) await compile(file);
await import(pathToFileURL(resolve('tests/game.test.mjs')).href);
await import(pathToFileURL(resolve('tests/spirit.test.mjs')).href);
await import(pathToFileURL(resolve('tests/audio.test.mjs')).href);
await import(pathToFileURL(resolve('tests/audio-mix.test.mjs')).href);
await import(pathToFileURL(resolve('tests/audio-bank.test.mjs')).href);
await import(pathToFileURL(resolve('tests/score.test.mjs')).href);
await import(pathToFileURL(resolve('tests/carols.test.mjs')).href);
await import(pathToFileURL(resolve('tests/rhythm.test.mjs')).href);
await import(pathToFileURL(resolve('tests/ensembles.test.mjs')).href);
await import(pathToFileURL(resolve('tests/notation.test.mjs')).href);
await import(pathToFileURL(resolve('tests/arrangement.test.mjs')).href);
await import(pathToFileURL(resolve('tests/song-review.test.mjs')).href);
await import(pathToFileURL(resolve('tests/review-audio.test.mjs')).href);
await import(pathToFileURL(resolve('tests/campaign.test.mjs')).href);
await import(pathToFileURL(resolve('tests/journey.test.mjs')).href);
await import(pathToFileURL(resolve('tests/cottages.test.mjs')).href);
await import(pathToFileURL(resolve('tests/ambient.test.mjs')).href);
await import(pathToFileURL(resolve('tests/performance.test.mjs')).href);
await import(pathToFileURL(resolve('tests/vegetation.test.mjs')).href);
await import(pathToFileURL(resolve('tests/landmarks.test.mjs')).href);
await import(pathToFileURL(resolve('tests/app.test.mjs')).href);
await import(pathToFileURL(resolve('tests/menu.test.mjs')).href);
await import(pathToFileURL(resolve('tests/score-panel.test.mjs')).href);

await import(pathToFileURL(resolve('tests/difficulty.test.mjs')).href);
await import(pathToFileURL(resolve('tests/lootlocker-setup.test.mjs')).href);
