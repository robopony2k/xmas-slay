// Run npm.cmd test first to compile the actual game renderer.
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { GameScene } from '../.artifacts/unit/src/game/scene.mjs';
import { GameSession } from '../.artifacts/unit/src/game/session.mjs';
import { compileWorld } from '../.artifacts/unit/src/game/campaign.mjs';
import { stageWorld } from '../.artifacts/unit/src/game/journey.mjs';
const { createCanvas } = createRequire(import.meta.url)('../.tools/notation-preview/node_modules/@napi-rs/canvas');
await mkdir('.artifacts', { recursive: true });
const world = stageWorld(compileWorld());
for (const [w, h, name] of [[1280, 720, 'desktop'], [390, 844, 'phone'], [568, 320, 'landscape']]) {
  for (const leg of [world.level.journey.legs[0], world.level.journey.legs[1], world.level.journey.legs.at(-1)]) {
    const scene = new GameScene(world.level, {}), session = new GameSession(world.level);
    scene.resize(w, h); scene.flight.begin();
    if (leg.kind !== 'departure') {
      Object.assign(scene.flight, { phase: 'airborne', groundBlend: 0, height: .43 });
      scene.setRegion(leg.from); scene.update(0, leg.start - .1, 1, false);
    }
    const canvas = createCanvas(w, h), ctx = canvas.getContext('2d');
    const panelW = Math.min(640, w), panelH = h * panelW / w, labelH = 28;
    const sheet = createCanvas(panelW * 3, (panelH + labelH) * 3), out = sheet.getContext('2d');
    const run = leg.kind === 'departure' ? 3 : 0;
    const frames = [0, run + 1.2, run + 2.1, run + 2.6, run + 2.9, run + 3.4, run + 4.2, run + 5.2, leg.end - leg.start];
    let time = leg.start;
    scene.update(0, time, 1, false);
    for (const [i, local] of frames.entries()) {
      const end = leg.start + local;
      while (time < end - 1e-9) {
        const dt = Math.min(1 / 60, end - time); time += dt;
        if (leg.kind === 'departure' && time <= 3) scene.flight.update(dt, time, 0, 0, true);
        scene.update(dt, time, 1, true);
      }
      scene.draw(ctx, session, time, true);
      const x = i % 3 * panelW, y = Math.floor(i / 3) * (panelH + labelH);
      out.drawImage(canvas, x, y, panelW, panelH);
      out.fillStyle = '#101f2b'; out.fillRect(x, y + panelH, panelW, labelH);
      out.fillStyle = '#f3deae'; out.font = '15px sans-serif'; out.fillText(`${leg.kind} · ${local.toFixed(1)}s`, x + 10, y + panelH + 20);
    }
    await writeFile(`.artifacts/journey-${leg.kind}-${name}.png`, sheet.toBuffer('image/png'));
  }
}
console.log('Rendered departure, regional travel and North Pole return at desktop, portrait and landscape sizes.');
