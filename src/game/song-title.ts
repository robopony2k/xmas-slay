import { mulberry32 } from "../render/layers/utils";
import type { JourneyLeg } from "./journey";

/** The camera has settled 1.2 seconds before the approach ends and audio begins. */
export function songTitleStart(leg: JourneyLeg | undefined): number {
  return leg ? leg.end - 1.2 : 0;
}

type TitleFlake = { x: number; y: number; delay: number; vx: number; vy: number;
  size: number; phase: number; spin: number };
const clamp = (value: number) => Math.max(0, Math.min(1, value));

/** Source-time animation: pauses, retries and tempo changes follow the music. */
export class SongTitle {
  private mask?: HTMLCanvasElement;
  private surface?: HTMLCanvasElement;
  private flakes: TitleFlake[] = [];
  private width = 0;
  private height = 0;
  private cell = 5;

  constructor(readonly title: string, private readonly seed: number, readonly start = 0) {}

  private prepare(width: number, height: number): void {
    this.width = width; this.height = height;
    const mask = document.createElement("canvas"), ctx = mask.getContext("2d")!;
    const maxWidth = Math.min(860, width * .86);
    let fontSize = Math.min(64, width * .075, height * .095);
    const font = () => `${fontSize}px Georgia, "Times New Roman", serif`;
    ctx.font = font();
    // Prefer two balanced lines on phones to shrinking a long carol into tiny type.
    let lines = [this.title];
    if (ctx.measureText(this.title).width > maxWidth) {
      const words = this.title.split(/\s+/);
      let difference = Infinity;
      for (let i = 1; i < words.length; i++) {
        const candidate = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
        const widths = candidate.map(line => ctx.measureText(line).width);
        const next = Math.max(...widths);
        if (next < difference) { difference = next; lines = candidate; }
      }
      fontSize *= Math.min(1, maxWidth / Math.max(...lines.map(line => ctx.measureText(line).width)));
    }
    mask.width = Math.ceil(maxWidth + 16);
    mask.height = Math.ceil(fontSize * 1.3 * lines.length + 16);
    ctx.font = font(); ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    lines.forEach((line, i) => ctx.fillText(line, mask.width / 2, 8 + fontSize * 1.3 * (i + .5)));
    this.mask = mask;
    this.surface = document.createElement("canvas");
    this.surface.width = mask.width; this.surface.height = mask.height;
    const pixels = ctx.getImageData(0, 0, mask.width, mask.height).data;
    const random = mulberry32(this.seed + 1207);
    this.cell = Math.max(3, Math.round(fontSize / 11));
    this.flakes = [];
    for (let y = 0; y < mask.height; y += this.cell) {
      for (let x = 0; x < mask.width; x += this.cell) {
        // Each flake begins on actual white ink, including thin serifs.
        let inkX = -1, inkY = -1;
        for (let sy = y; sy < Math.min(y + this.cell, mask.height) && inkX < 0; sy++) {
          for (let sx = x; sx < Math.min(x + this.cell, mask.width); sx++) {
            if (pixels[(sy * mask.width + sx) * 4 + 3] > 0) { inkX = sx; inkY = sy; break; }
          }
        }
        if (inkX < 0) continue;
        this.flakes.push({ x: inkX, y: inkY, delay: 1.9 + x / mask.width * .85 + random() * .5,
          vx: -18 - random() * 36, vy: 16 + random() * 28,
          size: 1.3 + random() * 1.8, phase: random() * Math.PI * 2, spin: (random() - .5) * 1.5 });
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D, width: number, height: number, songTime: number,
    reducedMotion = false, clearanceTop = 0): void {
    const age = songTime - this.start;
    if (age < 0 || age >= 5.8) return;
    if (!this.mask || this.width !== width || this.height !== height) this.prepare(width, height);
    const mask = this.mask!, surface = this.surface!, ink = surface.getContext("2d")!;
    const left = (width - mask.width) / 2;
    // Below the score HUD, above the flight staff and the departing sleigh.
    const centerY = height < 500 ? height * .46 : Math.max(height * .24, Math.min(200, height * .32));
    const top = Math.max(centerY - mask.height / 2, clearanceTop);
    ctx.save();
    ctx.globalAlpha = reducedMotion ? clamp((4 - age) / .8) : clamp(age / .3);
    if (reducedMotion) {
      ctx.drawImage(mask, left, top); ctx.restore(); return;
    }
    ink.clearRect(0, 0, surface.width, surface.height); ink.drawImage(mask, 0, 0);
    for (const flake of this.flakes) {
      if (age < flake.delay) continue;
      ink.clearRect(Math.floor(flake.x / this.cell) * this.cell,
        Math.floor(flake.y / this.cell) * this.cell, this.cell, this.cell);
    }
    ctx.shadowColor = "#071725"; ctx.shadowBlur = 8;
    ctx.drawImage(surface, left, top); ctx.shadowBlur = 0;
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = .9;
    for (const flake of this.flakes) {
      const t = age - flake.delay;
      if (t < 0 || t >= 2.5) continue;
      const x = left + flake.x + flake.vx * t + Math.sin(t * 2 + flake.phase) * 10 * t;
      const y = top + flake.y + flake.vy * t + 9 * t * t;
      ctx.globalAlpha = clamp(age / .3) * clamp((2.5 - t) / 1.2);
      ctx.save(); ctx.translate(x, y); ctx.rotate(flake.phase + flake.spin * t);
      ctx.beginPath();
      for (let arm = 0; arm < 6; arm++) {
        const angle = arm * Math.PI / 3, r = flake.size;
        const dx = Math.cos(angle), dy = Math.sin(angle);
        ctx.moveTo(0, 0); ctx.lineTo(dx * r, dy * r);
        ctx.moveTo(dx * r * .55 - dy * r * .3, dy * r * .55 + dx * r * .3);
        ctx.lineTo(dx * r * .55, dy * r * .55);
        ctx.lineTo(dx * r * .55 + dy * r * .3, dy * r * .55 - dx * r * .3);
      }
      ctx.stroke(); ctx.restore();
    }
    ctx.restore();
  }
}
