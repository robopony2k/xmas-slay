// Isolated visual study. Characters and cottages come from the real game renderer.
export function cheerMotion(tier, index, age, speed) {
  if (!tier) return null;
  const angle = (index * .61803398875 % 1) * Math.PI * 2;
  const magnitude = [0, 25, 55, 100][tier] * (.75 + (index * .41421356237 % 1) * .5);
  const vx = Math.cos(angle) * magnitude, vy = Math.sin(angle) * magnitude;
  const coast = (1 - Math.exp(-.7 * age)) / .7;
  // Radial launch in world space; the flying sleigh then leaves the cheer behind.
  return { x: vx * coast - 70 * speed * age, y: vy * coast + 36 * age * age, vx, vy };
}
export function createSpiritStudy({ SantaSleighLayer, drawDeerArt, drawSleighArt, deerGait, cottageShape, drawCottage, createCanvas }) {
  const ink = '#ead4a8', mint = '#a5e5c4';
  const names = ['Cruise', 'Awakened', 'Super spirit', 'Christmas overdrive'];
  const notes = [0, 14, 28, 48];
  const layers = new Map(), atlas = new Map(), energyAtlas = new Map(), backgrounds = new Map();
  const chargedPalettes = new Map();
  const materialCharge = {
    reindeer: [0, .30, .70, .85], light: [0, .32, .72, .88],
    antler: [0, .72, .95, 1], cream: [0, .25, .65, .90],
    harness: [0, .35, .80, .90], runner: [0, .55, .90, 1],
    sleighTrim: [0, .60, .95, 1], rim: [0, .45, .85, 1],
    sleigh: [0, .10, .30, .58], santa: [0, .08, .20, .38],
    bag: [0, .13, .40, .65], shade: [0, .08, .22, .38],
    beard: [0, .25, .60, .90], skin: [0, .04, .08, .12],
    nose: [0, .03, .08, .15], hoof: [0, 0, 0, 0],
  };
  function mixColor(from, to, amount) {
    return '#' + [1, 3, 5].map(offset => Math.round(
      parseInt(from.slice(offset, offset + 2), 16) * (1 - amount) +
      parseInt(to.slice(offset, offset + 2), 16) * amount,
    ).toString(16).padStart(2, '0')).join('');
  }
  // Concept-only adapter for the existing palette method. Production renderer is untouched.
  // Cache each material palette once; the normal character draw count stays the same.
  class SpiritStudyLayer extends SantaSleighLayer {
    spiritTier = 0;
    spiritEmitters() {
      return [...Array.from({ length: 6 }, (_, index) => ({ ...this.getDeerPose(index), kind: index === 0 ? 'lead' : 'deer' })),
        { ...this.pose, kind: 'santa' }];
    }
    getPalette(silhouette, far = false) {
      const tier = this.spiritTier;
      if (silhouette || !tier) return super.getPalette(silhouette, far);
      const key = `${tier}/${far}`;
      if (!chargedPalettes.has(key)) {
        const source = super.getPalette(false, far), palette = {};
        for (const [material, color] of Object.entries(source)) {
          const accent = ['antler', 'runner', 'sleighTrim', 'rim', 'beard', 'cream'].includes(material);
          const target = tier === 3 ? (accent ? '#effff5' : '#baffdc') : (accent ? '#fff9dd' : '#ffe7a0');
          palette[material] = mixColor(color, target, materialCharge[material][tier] * (far ? .88 : 1));
        }
        chargedPalettes.set(key, palette);
      }
      return chargedPalettes.get(key);
    }
  }
  const fract = v => v - Math.floor(v);
  const hash = n => fract(Math.sin(n * 12.9898 + 78.233) * 43758.5453);
  function text(ctx, value, x, y, size = 16, color = ink) {
    ctx.fillStyle = color; ctx.font = `${size}px sans-serif`; ctx.fillText(value, x, y);
  }
  function star(ctx, x, y, size) {
    ctx.beginPath(); ctx.moveTo(x, y - size); ctx.lineTo(x + size * .22, y - size * .22);
    ctx.lineTo(x + size, y); ctx.lineTo(x + size * .22, y + size * .22);
    ctx.lineTo(x, y + size); ctx.lineTo(x - size * .22, y + size * .22);
    ctx.lineTo(x - size, y); ctx.lineTo(x - size * .22, y - size * .22); ctx.closePath(); ctx.fill();
  }
  // Glow is baked FROM the actual character alpha, so it meets the emitter's edge.
  // Small local sprites follow each articulated pose; there is no enclosing bubble.
  function aura(tier, frame, low, kind) {
    const key = `${tier}/${frame}/${low}/${kind}`;
    if (atlas.has(key)) return atlas.get(key);
    const canvas = createCanvas(128, 128), c = canvas.getContext('2d');
    const mask = createCanvas(128, 128), m = mask.getContext('2d');
    const white = Object.fromEntries(Object.keys(materialCharge).map(key => [key, '#ffffff']));
    m.save(); m.translate(64, 80); m.lineCap = 'round'; m.lineJoin = 'round';
    if (kind === 'santa') drawSleighArt(m, white, 0, 0);
    else {
      drawDeerArt(m, white, deerGait(frame / 4 * Math.PI * 2 / 6.2, 0, 1), kind === 'lead');
      // Cached limbs would leave ghost hooves between live animation poses.
      // Keep emission attached to the stable torso and antlers instead.
      m.save(); m.globalCompositeOperation = 'destination-out';
      m.fillStyle = '#fff'; m.fillRect(-32, 4, 65, 30); m.restore();
    }
    m.restore();
    m.globalCompositeOperation = 'source-in';
    m.fillStyle = tier === 3 ? '#baffdf' : '#fff2bf'; m.fillRect(0, 0, 128, 128);
    c.shadowColor = tier === 3 ? '#8effce' : '#ffe08a';
    c.shadowBlur = 5 + tier * 2; c.globalAlpha = .65; c.drawImage(mask, 0, 0);
    c.shadowBlur = 2; c.globalAlpha = .85; c.drawImage(mask, 0, 0);
    c.shadowBlur = 0; c.globalAlpha = 1;
    if (kind === 'lead') {
      // Fade out BEFORE the lead muzzle. The targeting corridor is never a bloom source.
      c.globalCompositeOperation = 'destination-in';
      const fade = c.createLinearGradient(62, 0, 76, 0);
      fade.addColorStop(0, '#fff'); fade.addColorStop(1, '#ffffff00');
      c.fillStyle = fade; c.fillRect(0, 0, 128, 128);
    }
    atlas.set(key, canvas); return canvas;
  }
  // Three translucent energy bands, cached separately so their pulses can drift.
  // Scale changes the geometry around the rooted emission point, not its position.
  function energy(tier, low, kind, band) {
    const key = `${tier}/${low}/${kind}/${band}`;
    if (energyAtlas.has(key)) return energyAtlas.get(key);
    const canvas = createCanvas(160, 160), c = canvas.getContext('2d');
    c.translate(96, 110);
    const spread = [.8, 1.5, 2.6][band], opacity = [.70, .22, .075][band];
    const color = band === 0 ? (tier === 3 ? '240,255,246' : '255,251,224')
      : tier === 3 ? '180,255,220' : '255,244,194';
    const growth = 5 + tier * 4;
    function wedge(x, y, length, lift, width) {
      const tipX = x - length * spread, tipY = y - lift * spread;
      const fade = c.createLinearGradient(x, y, tipX, tipY);
      fade.addColorStop(0, `rgba(${color},${opacity})`);
      fade.addColorStop(.45, `rgba(${color},${opacity * (band === 0 ? .80 : .55)})`);
      fade.addColorStop(1, `rgba(${color},0)`);
      c.fillStyle = fade;
      c.beginPath(); c.moveTo(x + width * spread * .5, y + width * spread * .3);
      c.lineTo(tipX, tipY); c.lineTo(x - width * spread * .4, y - width * spread);
      c.closePath(); c.fill();
    }
    if (kind === 'santa') {
      wedge(-13, -28, growth, growth + 4, 8);
      wedge(-22, -10, growth + 10, 5, 10);
      if (!low) wedge(-18, 3, growth + 13, -5, 7);
    } else {
      wedge(-7, -3, growth, growth + 2, 8);
      if (!low) wedge(-9, 3, growth + 3, -4, 6);
    }
    energyAtlas.set(key, canvas); return canvas;
  }
  function background(width, height) {
    const key = `${width}/${height}`;
    if (backgrounds.has(key)) return backgrounds.get(key);
    const canvas = createCanvas(width, height), c = canvas.getContext('2d');
    const sky = c.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, '#081321'); sky.addColorStop(1, '#19384b');
    c.fillStyle = sky; c.fillRect(0, 0, width, height);
    for (let i = 0; i < 48; i++) {
      c.fillStyle = '#b8cbd155'; c.fillRect(hash(i + 8) * width, hash(i + 71) * height * .7, 1.2, 1.2);
    }
    for (let band = 0; band < 3; band++) {
      c.fillStyle = ['#102b41', '#15364a', '#17434e'][band];
      for (let i = 0; i < 24; i++) {
        const x = i * width / 22 - 12, y = height * (.67 + band * .055), h = 24 + hash(i + band * 33) * 38;
        c.beginPath(); c.moveTo(x, y - h); c.lineTo(x - h * .4, y); c.lineTo(x + h * .4, y); c.fill();
      }
    }
    c.fillStyle = '#2d4753'; c.fillRect(0, height - 37, width, 37);
    for (let i = 0; i < 7; i++) {
      const shape = cottageShape(401 + i * 131, .42);
      c.save(); c.translate(47 + i * (width - 80) / 6, height - 37);
      drawCottage(c, shape, i, false, false, false, true); c.restore();
    }
    backgrounds.set(key, canvas); return canvas;
  }
  function panel(ctx, x, y, width, height, tier, time, speed, low, scale = 1.8, labels = true) {
    ctx.save(); ctx.translate(x, y); ctx.beginPath(); ctx.rect(0, 0, width, height); ctx.clip();
    ctx.drawImage(background(width, height), 0, 0);
    const px = width * .36, py = height * .53;
    const key = `${x}/${y}/${scale}`, layer = layers.get(key) ?? new SpiritStudyLayer(width, height, { sparkleRate: 0 });
    layers.set(key, layer);
    layer.spiritTier = tier;
    layer.setPlayerPose(px, py, scale, { x: 400 * speed, y: 0 }, time, 0, time * speed);
    const bodies = layer.getPlayerSnowBodies();
    const emitters = tier ? layer.spiritEmitters() : [];
    const frame = Math.floor(time * 6.2 / (Math.PI * 2) * 4) % 4;
    const receiverX = px + 200 * scale;
    if (tier) {
      // Anchor each glow to its emitter. Pulsing opacity cannot create an air gap.
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.beginPath(); ctx.rect(0, 0, receiverX - 10 * scale, height); ctx.clip();
      for (const [index, emitter] of emitters.entries()) {
        ctx.save(); ctx.translate(emitter.x, emitter.y); ctx.rotate(emitter.angle);
        ctx.scale(emitter.scale, emitter.scale);
        if (tier > 1) for (let band = 2; band >= 0; band--) {
          const phase = index * 1.73 + band * 2.19;
          ctx.globalAlpha = .68 + .24 * Math.sin(time * [3.9, 2.3, 1.37][band] + phase);
          ctx.drawImage(energy(tier, low, emitter.kind, band), -96, -110);
        }
        ctx.globalAlpha = .82 + .12 * Math.sin(time * 3.1 + index * 1.41);
        ctx.drawImage(aura(tier, frame, low, emitter.kind), -64, -80);
        ctx.restore();
      }
      ctx.restore();
    }
    const count = Math.min(notes[tier], low ? 16 : 48);
    // Every particle starts at the sleigh, never at a reindeer or along the traces.
    const source = emitters.at(-1);
    const lifetime = [0, 1.7, 2, 2.3][tier];
    for (let i = 0; i < count; i++) {
      const age = fract(time / lifetime + i / count) * lifetime;
      const motion = cheerMotion(tier, i, age, speed);
      const sx = source.x + (-8 * Math.cos(source.angle) + 16 * Math.sin(source.angle)) * source.scale;
      const sy = source.y + (-8 * Math.sin(source.angle) - 16 * Math.cos(source.angle)) * source.scale;
      const nx = sx + motion.x * source.scale;
      const ny = sy + motion.y * source.scale;
      if (ny > height - 38 || nx < -8) continue;
      ctx.save(); ctx.translate(nx, ny); ctx.rotate(Math.sin(time * 1.4 + i) * .27);
      ctx.globalAlpha = Math.min(.85, (lifetime - age) * 1.4);
      ctx.strokeStyle = i % 3 ? ink : mint; ctx.fillStyle = ctx.strokeStyle;
      const size = scale * (1.6 + tier * .12 + hash(i + 32) * .7);
      if (i % 5 === 0) star(ctx, 0, 0, size * 1.5);
      else {
        ctx.lineWidth = Math.max(.9, scale * .65); ctx.beginPath(); ctx.ellipse(0, 0, size, size * .66, -.35, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(size * .8, 0); ctx.lineTo(size * .8, -size * 3.7);
        ctx.lineTo(size * 2.1, -size * 2.7); ctx.stroke();
      }
      ctx.restore();
    }
    // Cheap receipt of cheer near the houses; illustrative, not a new delivery rule.
    for (let i = 0; i < tier * 2; i++) {
      ctx.globalAlpha = .25 + .45 * Math.max(0, Math.sin(time * 2 - i));
      ctx.fillStyle = mint; star(ctx, 47 + i * (width - 80) / 6, height - 88 - (i % 2) * 11, 3);
    }
    ctx.globalAlpha = 1;
    layer.draw(ctx, { x: 0, y: 0 });
    if (tier) {
      // Small antler glints remain when decorative particles are reduced.
      for (let i = 2; i < 6; i += 2) {
        const b = bodies[i]; ctx.fillStyle = '#fff3c4';
        star(ctx, b.x + 6 * scale, b.y - 17 * scale, (1 + tier * .45) * scale);
      }
    }
    // The receiver stays isolated from every aura sprite, in addition to the incoming note.
    ctx.strokeStyle = '#d7bf8380'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(receiverX, py, 9, 15, 0, 0, Math.PI * 2); ctx.stroke();
    const tx = Math.min(width - 45, px + 235 * scale), ty = py + 12;
    ctx.strokeStyle = '#e5f0d4'; ctx.fillStyle = '#e5f0d4'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.ellipse(tx, ty, 6, 4, -.35, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(tx + 5, ty); ctx.lineTo(tx + 5, ty - 26); ctx.stroke();
    if (labels) {
      ctx.fillStyle = '#081321d9'; ctx.fillRect(0, 0, width, 58);
      text(ctx, `${2 ** tier}×`, 22, 42, 30);
      text(ctx, names[tier], 88, 41, 20);
      text(ctx, ['Cruise / no spirit emission', 'Sleigh releases a gentle musical wake', 'Stronger radial cheer / layered translucent energy', 'Full radial cheer / drifting layered energy'][tier], 22, height - 12, 13, '#b8cbd1');
    }
    ctx.strokeStyle = '#49616d'; ctx.lineWidth = 1; ctx.strokeRect(.5, .5, width - 1, height - 1);
    ctx.restore();
  }
  function draw(ctx, time = 1.7, speed = 1, low = false) {
    ctx.fillStyle = '#080f1d'; ctx.fillRect(0, 0, 1600, 1160);
    text(ctx, 'XMAS SPIRIT / POWER STUDY', 32, 45, 29);
    text(ctx, 'Three drifting energy layers. Cheer launches from the sleigh and is left behind as it flies.', 33, 73, 17, '#b8cbd1');
    for (let tier = 0; tier < 4; tier++) panel(ctx, 24 + tier % 2 * 788, 96 + Math.floor(tier / 2) * 360, 764, 340, tier, time, speed, low);
    text(ctx, 'SAME 8× POWER / DIFFERENT SPEED', 32, 849, 19);
    panel(ctx, 24, 869, 764, 225, 3, time, .8, low, 1.05, false);
    panel(ctx, 812, 869, 764, 225, 3, time, 2, low, 1.05, false);
    text(ctx, '0.8× speed: a compact falling wake', 45, 896, 16);
    text(ctx, '2× speed: a longer swept-back wake', 833, 896, 16);
    text(ctx, `${low ? 'REDUCED DETAIL: 16' : 'STANDARD DETAIL: 48'} falling motes maximum per team. Same power silhouettes in both modes. Proposed budgets, not device benchmarks.`, 32, 1135, 16, '#b8cbd1');
  }
  // Warm the bounded aura atlas once, outside the animation loop.
  for (let tier = 1; tier <= 3; tier++) for (let frame = 0; frame < 4; frame++) for (const low of [false, true]) for (const kind of ['santa', 'deer', 'lead']) aura(tier, frame, low, kind);
  return { draw };
}
