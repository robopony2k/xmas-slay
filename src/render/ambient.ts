// Stateless scenery effects use the caller's animation clock. Stable object seeds
// keep them independent of frame rate, camera position, culling and resize.
const tau = Math.PI * 2;
const fract = (value: number) => value - Math.floor(value);
function unit(seed: number, salt: number): number {
  let n = (seed | 0) ^ Math.imul(salt + 1, 0x9e3779b1);
  n = Math.imul(n ^ n >>> 16, 0x21f0aaad);
  n = Math.imul(n ^ n >>> 15, 0x735a2d97);
  return ((n ^ n >>> 15) >>> 0) / 4294967296;
}

/** Independent, smooth fairy-light fades, with occasional brighter twinkles. */
export function twinkleLevel(time: number, seed: number): number {
  const phase = unit(seed, 0) * tau;
  const wave = .5 + .5 * Math.sin(time * (.95 + unit(seed, 1) * 1.4) + phase);
  const shimmer = .5 + .5 * Math.sin(time * 3.1 + phase * 2.7);
  return .18 + .68 * wave * wave + .14 * shimmer ** 8;
}

/** Indoor light stays warm and readable rather than switching the room off. */
export function windowLevel(time: number, seed: number): number {
  const phase = unit(seed, 2) * tau;
  return .90 + .06 * Math.sin(time * (.6 + unit(seed, 3) * .5) + phase)
    + .025 * Math.sin(time * 2.3 + phase * 1.9);
}

export function lightColor(hex: string, intensity: number): string {
  return `rgb(${[1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * intensity)).join(",")})`;
}

/** Preserve the lamp's hue, but separate emitted light from painted scenery. */
function emissionChannels(hex: string): number[] {
  const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const low = Math.min(...rgb), range = Math.max(...rgb) - low;
  return range < 12 ? [255, 245, 218] : rgb.map(c => Math.round(28 + (c - low) / range * 227));
}

type CanvasFactory = () => HTMLCanvasElement | null;
/** Normalized bloom sprites; animation stays in the caller's alpha and glints. */
export class GlowSprites {
  private readonly sprites = new Map<string, HTMLCanvasElement>();
  constructor(private readonly create: CanvasFactory = () =>
    typeof HTMLCanvasElement === "undefined" ? null : document.createElement("canvas")) {}
  get size(): number { return this.sprites.size; }
  draw(ctx: CanvasRenderingContext2D, kind: "bulb" | "window", color: string,
    x: number, y: number, width: number, height: number): boolean {
    const key = `${kind}/${color}`;
    let sprite = this.sprites.get(key);
    if (!sprite) {
      const canvas = this.create();
      if (!canvas) return false;
      canvas.width = canvas.height = 128;
      const ink = canvas.getContext("2d");
      if (!ink) return false;
      const gradient = ink.createRadialGradient(64, 64, 0, 64, 64, 64);
      if (kind === "window") {
        gradient.addColorStop(0, "rgba(255,183,62,.48)");
        gradient.addColorStop(.35, "rgba(255,169,44,.25)");
        gradient.addColorStop(.65, "rgba(255,157,36,.075)");
        gradient.addColorStop(1, "rgba(255,157,36,0)");
      } else {
        const rgb = emissionChannels(color).join(",");
        for (const [stop, alpha] of [[0,.85],[.12,.64],[.3,.22],[.6,.055],[1,0]])
          gradient.addColorStop(stop, `rgba(${rgb},${alpha})`);
      }
      ink.fillStyle = gradient; ink.beginPath(); ink.arc(64, 64, 64, 0, tau); ink.fill();
      sprite = canvas; this.sprites.set(key, sprite);
      if (this.sprites.size > 32) this.sprites.delete(this.sprites.keys().next().value!);
    }
    ctx.drawImage(sprite, x, y, width, height); return true;
  }
}
export const ambientGlows = new GlowSprites();

/** Additive bloom lights the surface beneath it; the hot core and glint read
 * as a light source even when a small bulb is viewed at gameplay scale. */
export function drawFestiveLight(ctx: CanvasRenderingContext2D, x: number, y: number,
  radius: number, color: string, time: number, seed: number, strength = 1): void {
  const level = Math.min(1, twinkleLevel(time, seed) * strength);
  const alpha = typeof ctx.globalAlpha === "number" ? ctx.globalAlpha : 1;
  const rgb = emissionChannels(color), hue = `rgb(${rgb.join(",")})`;
  const rgba = (a: number) => `rgba(${rgb.join(",")},${a})`;
  ctx.save();
  ctx.fillStyle = hue; ctx.globalAlpha = alpha * (.25 + level * .75);
  ctx.beginPath(); ctx.arc(x, y, radius, 0, tau); ctx.fill();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = alpha * level ** 1.4;
  if (!ambientGlows.draw(ctx, "bulb", color, x - radius * 9, y - radius * 9, radius * 18, radius * 18)) {
    const bloom = ctx.createRadialGradient(x, y, 0, x, y, radius * 9);
    bloom.addColorStop(0, rgba(.85)); bloom.addColorStop(.12, rgba(.64));
    bloom.addColorStop(.3, rgba(.22)); bloom.addColorStop(.6, rgba(.055)); bloom.addColorStop(1, rgba(0));
    ctx.fillStyle = bloom; ctx.beginPath(); ctx.arc(x, y, radius * 9, 0, tau); ctx.fill();
  }
  ctx.fillStyle = hue; ctx.globalAlpha = alpha * level;
  ctx.beginPath(); ctx.arc(x, y, radius * .85, 0, tau); ctx.fill();
  ctx.fillStyle = "#fff9e8"; ctx.globalAlpha = alpha * level ** .7;
  ctx.beginPath(); ctx.arc(x, y, radius * .52, 0, tau); ctx.fill();
  // A tapered, white glint appears at the bright crest of each bulb's cycle.
  ctx.globalAlpha = alpha * Math.max(0, (level - .48) / .52) ** 2;
  for (const [dx, dy] of [[radius * 3.1, radius * .22], [radius * .22, radius * 4.1]]) {
    ctx.beginPath(); ctx.moveTo(x - dx, y); ctx.lineTo(x, y - dy);
    ctx.lineTo(x + dx, y); ctx.lineTo(x, y + dy); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

/** Warm light spills out of a window onto its frame, wall and nearby snow. */
export function drawWindowGlow(ctx: CanvasRenderingContext2D, x: number, y: number,
  width: number, height: number, intensity: number, strength = 1): void {
  const alpha = typeof ctx.globalAlpha === "number" ? ctx.globalAlpha : 1;
  ctx.save(); ctx.translate(x + width / 2, y + height / 2);
  ctx.scale(width * 1.3, height * 1.05);
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = alpha * Math.min(1, intensity * strength);
  if (!ambientGlows.draw(ctx, "window", "", -1, -1, 2, 2)) {
    const bloom = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    bloom.addColorStop(0, "rgba(255,183,62,.48)");
    bloom.addColorStop(.35, "rgba(255,169,44,.25)");
    bloom.addColorStop(.65, "rgba(255,157,36,.075)");
    bloom.addColorStop(1, "rgba(255,157,36,0)");
    ctx.fillStyle = bloom; ctx.beginPath(); ctx.arc(0, 0, 1, 0, tau); ctx.fill();
  }
  ctx.restore();
}

export type SmokeSample = { x: number; y: number; radius: number; opacity: number };
export function chimneySmoke(time: number, seed: number, count = 7): SmokeSample[] {
  const life = 4.6, phase = unit(seed, 4);
  return Array.from({ length: count }, (_, i) => {
    const progress = fract(time / life + i / count + phase), age = progress * life;
    const curl = unit(seed, i + 5) * tau;
    const breeze = 9 + 5 * Math.sin((time - age) * .37 + phase * tau);
    return {
      x: breeze * progress ** 1.3 + Math.sin(progress * 5 + curl) * progress * 5,
      y: -progress * (50 + unit(seed, i + 15) * 9),
      radius: 2.3 + progress * (8 + unit(seed, i + 25) * 3),
      // Both ends are invisible, so recycling cannot pop at the chimney or sky.
      opacity: .18 * Math.sin(Math.PI * progress) ** 2 * (1 - progress * .45),
    };
  });
}

export function drawChimneySmoke(ctx: CanvasRenderingContext2D, x: number, y: number,
  time: number, seed: number, size = 1, opacity = 1, count = 7, color = "#c9dde1"): void {
  const alpha = typeof ctx.globalAlpha === "number" ? ctx.globalAlpha : 1;
  ctx.save(); ctx.fillStyle = color;
  for (const puff of chimneySmoke(time, seed, count)) {
    ctx.globalAlpha = alpha * puff.opacity * opacity;
    ctx.beginPath();
    ctx.ellipse(x + puff.x * size, y + puff.y * size,
      puff.radius * size, puff.radius * size * .8, -.2, 0, tau); ctx.fill();
  }
  ctx.restore();
}
