// Run npm.cmd test first to compile the actual renderer used by the game.
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { GameScene } from '../.artifacts/unit/src/game/scene.mjs';
import { GameSession } from '../.artifacts/unit/src/game/session.mjs';
import { jingleBells } from '../.artifacts/unit/src/game/levels.mjs';
import { chapterDefinitions } from '../.artifacts/unit/src/game/campaign.mjs';
const { createCanvas } = createRequire(import.meta.url)('../.tools/notation-preview/node_modules/@napi-rs/canvas');
await mkdir('.artifacts', { recursive: true });
for (const [w, h, name] of [[1280, 720, 'desktop'], [390, 844, 'phone'], [568, 320, 'landscape']]) {
  const scene = new GameScene(jingleBells, {}), session = new GameSession(jingleBells);
  scene.resize(w, h); scene.setRegion(chapterDefinitions[0].scenery); scene.flight.begin();
  const canvas = createCanvas(w, h), ctx = canvas.getContext('2d');
  const panelW = Math.min(640, w), panelH = h * panelW / w, labelH = 28;
  const sheet = createCanvas(panelW * 3, (panelH + labelH) * 3), out = sheet.getContext('2d');
  const frames = [0, .7, 1, 1.5, 2, 2.7, 3, 3.4, 4];
  let time = 0;
  for (const [i, end] of frames.entries()) {
    while (time < end - 1e-9) {
      const dt = Math.min(1 / 60, end - time); time += dt;
      scene.flight.update(dt, time, 0, 0, true); scene.update(dt, time, 1, true);
    }
    scene.draw(ctx, session, time, true);
    const x = i % 3 * panelW, y = Math.floor(i / 3) * (panelH + labelH);
    out.drawImage(canvas, x, y, panelW, panelH);
    out.fillStyle = '#101f2b'; out.fillRect(x, y + panelH, panelW, labelH);
    out.fillStyle = '#f3deae'; out.font = '15px sans-serif'; out.fillText(`${end.toFixed(1)}s · ${scene.flight.phase}`, x + 10, y + panelH + 20);
  }
  await writeFile(`.artifacts/takeoff-${name}.png`, sheet.toBuffer('image/png'));
}
console.log('Rendered takeoff filmstrips for desktop, portrait phone and landscape phone.');
