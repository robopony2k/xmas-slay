import type { SpiritTier, SpiritCheer } from "../game/spirit";
import { drawDeerArt, drawSleighArt, deerGait, type TeamPalette } from "./layers/team-art";

export type SpiritEmitter = { x: number; y: number; scale: number; angle: number;
  kind: "santa" | "deer" | "lead" };
type Kind = SpiritEmitter["kind"];
type CanvasFactory = (width: number, height: number) => HTMLCanvasElement | null;
const makeCanvas: CanvasFactory = (width, height) => {
  if (typeof document === "undefined" || !document.createElement) return null;
  const canvas = document.createElement("canvas");
  if (!canvas.getContext) return null;
  canvas.width = width; canvas.height = height; return canvas;
};
export function spiritPulse(time: number, emitter: number, band: number): number {
  return .68 + .24 * Math.sin(time * [3.9, 2.3, 1.37][band] + emitter * 1.73 + band * 2.19);
}

/** Small shared atlases per player. Blur occurs during preparation only, never during drawing. */
export class SpiritEffects {
  private masks = new Map<Kind, HTMLCanvasElement>();
  private glow = new Map<string, HTMLCanvasElement>();
  private energy = new Map<string, HTMLCanvasElement>();
  private glyphs = new Map<string, HTMLCanvasElement>();
  private low = false;
  constructor(private readonly createCanvas: CanvasFactory = makeCanvas) {}
  get cachedSprites(): number { return this.masks.size + this.glow.size + this.energy.size + this.glyphs.size; }

  prepare(low: boolean): void {
    if (low !== this.low) { this.low = low; this.energy.clear(); }
    for (const tier of [1, 2, 3] as const) for (const kind of ["santa", "deer", "lead"] as const) this.getGlow(tier, kind);
    for (const tier of [2, 3] as const) for (const kind of ["santa", "deer"] as const)
      for (let band = 0; band < 3; band++) this.getEnergy(tier, kind, band);
    for (const star of [false, true]) for (const mint of [false, true]) this.getGlyph(star, mint);
  }

  private getMask(kind: Kind): HTMLCanvasElement | null {
    if (this.masks.has(kind)) return this.masks.get(kind)!;
    const canvas = this.createCanvas(128, 128), c = canvas?.getContext("2d");
    if (!canvas || !c) return null;
    const white: TeamPalette = { sleigh: "#fff", sleighTrim: "#fff", runner: "#fff", santa: "#fff",
      beard: "#fff", bag: "#fff", reindeer: "#fff", antler: "#fff", harness: "#fff", nose: "#fff",
      shade: "#fff", light: "#fff", cream: "#fff", hoof: "#fff", skin: "#fff", rim: "#fff" };
    c.save(); c.translate(64, 80); c.lineCap = "round"; c.lineJoin = "round";
    if (kind === "santa") drawSleighArt(c, white, 0, 0);
    else {
      drawDeerArt(c, white, deerGait(0, 0, 1), kind === "lead");
      c.globalCompositeOperation = "destination-out"; c.fillStyle = "#fff"; c.fillRect(-32, 4, 65, 30);
    }
    c.restore(); this.masks.set(kind, canvas); return canvas;
  }

  private getGlow(tier: SpiritTier, kind: Kind): HTMLCanvasElement | null {
    const key = `${tier}/${kind}`;
    if (this.glow.has(key)) return this.glow.get(key)!;
    const mask = this.getMask(kind), canvas = this.createCanvas(128, 128), c = canvas?.getContext("2d");
    if (!mask || !canvas || !c) return null;
    // Tint the mask on the temporary surface, then bake its close halo into the result.
    const tinted = this.createCanvas(128, 128), tint = tinted?.getContext("2d");
    if (!tinted || !tint) return null;
    tint.drawImage(mask, 0, 0); tint.globalCompositeOperation = "source-in";
    tint.fillStyle = tier === 3 ? "#baffdf" : "#fff2bf"; tint.fillRect(0, 0, 128, 128);
    c.shadowColor = tier === 3 ? "#8effce" : "#ffe08a";
    c.shadowBlur = 5 + tier * 2; c.globalAlpha = .65; c.drawImage(tinted, 0, 0);
    c.shadowBlur = 2; c.globalAlpha = .85; c.drawImage(tinted, 0, 0);
    c.shadowBlur = 0; c.globalAlpha = 1;
    if (kind === "lead") {
      c.globalCompositeOperation = "destination-in";
      const fade = c.createLinearGradient(62, 0, 76, 0);
      fade.addColorStop(0, "#fff"); fade.addColorStop(1, "#ffffff00");
      c.fillStyle = fade; c.fillRect(0, 0, 128, 128);
    }
    this.glow.set(key, canvas); return canvas;
  }

  private getEnergy(tier: SpiritTier, kind: Kind, band: number): HTMLCanvasElement | null {
    const key = `${tier}/${kind === "santa" ? "santa" : "deer"}/${band}`;
    if (this.energy.has(key)) return this.energy.get(key)!;
    const canvas = this.createCanvas(160, 160), c = canvas?.getContext("2d");
    if (!canvas || !c) return null;
    c.translate(96, 110);
    const spread = [.8, 1.5, 2.6][band], opacity = [.70, .22, .075][band];
    const color = band === 0 ? (tier === 3 ? "240,255,246" : "255,251,224")
      : tier === 3 ? "180,255,220" : "255,244,194";
    const growth = 5 + tier * 4;
    const wedge = (x: number, y: number, length: number, lift: number, width: number) => {
      const tipX = x - length * spread, tipY = y - lift * spread;
      const fade = c.createLinearGradient(x, y, tipX, tipY);
      fade.addColorStop(0, `rgba(${color},${opacity})`);
      fade.addColorStop(.45, `rgba(${color},${opacity * (band === 0 ? .80 : .55)})`);
      fade.addColorStop(1, `rgba(${color},0)`); c.fillStyle = fade;
      c.beginPath(); c.moveTo(x + width * spread * .5, y + width * spread * .3);
      c.lineTo(tipX, tipY); c.lineTo(x - width * spread * .4, y - width * spread);
      c.closePath(); c.fill();
    };
    if (kind === "santa") {
      wedge(-13, -28, growth, growth + 4, 8); wedge(-22, -10, growth + 10, 5, 10);
      if (!this.low) wedge(-18, 3, growth + 13, -5, 7);
    } else {
      wedge(-7, -3, growth, growth + 2, 8);
      if (!this.low) wedge(-9, 3, growth + 3, -4, 6);
    }
    this.energy.set(key, canvas); return canvas;
  }

  private getGlyph(star: boolean, mint: boolean): HTMLCanvasElement | null {
    const key = `${star}/${mint}`;
    if (this.glyphs.has(key)) return this.glyphs.get(key)!;
    const canvas = this.createCanvas(32, 32), c = canvas?.getContext("2d");
    if (!canvas || !c) return null;
    c.translate(12, 20); c.fillStyle = c.strokeStyle = mint ? "#a5e5c4" : "#ead4a8";
    c.lineWidth = 1; c.lineCap = "round"; c.beginPath();
    if (star) {
      c.moveTo(0, -3); c.lineTo(.66, -.66); c.lineTo(3, 0); c.lineTo(.66, .66);
      c.lineTo(0, 3); c.lineTo(-.66, .66); c.lineTo(-3, 0); c.lineTo(-.66, -.66); c.closePath(); c.fill();
    } else {
      c.ellipse(0, 0, 2, 1.32, -.35, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.moveTo(1.6, 0); c.lineTo(1.6, -7.4); c.lineTo(4.2, -5.4); c.stroke();
    }
    this.glyphs.set(key, canvas); return canvas;
  }

  drawAura(ctx: CanvasRenderingContext2D, level: number, emitters: readonly SpiritEmitter[],
    receiverX: number, width: number, height: number, time: number, reduced: boolean): void {
    if (level <= 0 || !emitters.length) return;
    const lower = Math.max(1, Math.min(3, Math.floor(level))) as SpiritTier;
    const upper = Math.min(3, lower + 1) as SpiritTier;
    const mix = level < 1 ? 0 : Math.min(1, level - lower), strength = Math.min(1, level);
    const scale = emitters[0].scale;
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    ctx.beginPath(); ctx.rect(0, 0, Math.min(width, Math.max(0, receiverX - 10 * scale)), height); ctx.clip();
    for (const [index, emitter] of emitters.entries()) {
      ctx.save(); ctx.translate(emitter.x, emitter.y); ctx.rotate(emitter.angle);
      ctx.scale(emitter.scale, emitter.scale);
      // Crossfade only the two neighbouring cached looks. No canvas allocation or live blur.
      for (let pass = 0; pass < 2; pass++) {
        const tier = pass ? upper : lower, weight = strength * (pass ? mix : 1 - mix);
        if (weight <= 0) continue;
        if (tier > 1) for (let band = 2; band >= 0; band--) {
          ctx.globalAlpha = weight * (reduced ? .68 : spiritPulse(time, index, band));
          const sprite = this.getEnergy(tier, emitter.kind, band);
          if (sprite) ctx.drawImage(sprite, -96, -110);
        }
        ctx.globalAlpha = weight * (reduced ? .82 : .82 + .12 * Math.sin(time * 3.1 + index * 1.41));
        const glow = this.getGlow(tier, emitter.kind);
        if (glow) ctx.drawImage(glow, -64, -80);
      }
      ctx.restore();
    }
    ctx.restore();
  }

  drawCheer(ctx: CanvasRenderingContext2D, cheer: SpiritCheer, width: number, height: number,
    scale: number, receiverX: number, reduced: boolean): void {
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, Math.max(0, receiverX - 14 * scale), height); ctx.clip();
    for (const p of cheer.particles) {
      if (p.age >= p.lifetime) continue;
      const glyph = this.getGlyph(p.star, p.mint);
      if (!glyph) continue;
      ctx.save(); ctx.translate(p.x * width, p.y * height);
      ctx.rotate(reduced ? p.rotation : p.rotation + p.spin * p.age);
      const size = p.size * scale / 2; ctx.scale(size, size);
      ctx.globalAlpha = Math.min(.85, (p.lifetime - p.age) * 1.4);
      ctx.drawImage(glyph, -12, -20); ctx.restore();
    }
    ctx.restore();
  }
}
