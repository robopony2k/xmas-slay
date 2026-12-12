/** Presentation only: scoring remains owned by GameSession. */
export type SpiritTier = 0 | 1 | 2 | 3;
export function spiritTier(multiplier: number): SpiritTier {
  return multiplier >= 8 ? 3 : multiplier >= 4 ? 2 : multiplier >= 2 ? 1 : 0;
}
const bounded = (value: number, max = 3) => Number.isFinite(value) ? Math.max(0, Math.min(max, value)) : 0;
export function spiritValue(values: readonly number[], level: number): number {
  const value = bounded(level), from = Math.floor(value), to = Math.min(3, from + 1);
  return values[from] + (values[to] - values[from]) * (value - from);
}

/** The meter anticipates most of the next look; scoring still changes only at earned tiers. */
export class SpiritPresentation {
  level = 0;
  aura = 0;
  private earned: SpiritTier = 0;
  reset(): void { this.level = 0; this.aura = 0; this.earned = 0; }
  update(dt: number, multiplier: number, progress: number): void {
    const tier = spiritTier(multiplier), target = Math.min(3, tier + bounded(progress, 1) * .95);
    if (tier > this.earned) {
      this.level = Math.max(this.level, tier);
      // Onset occurs on this frame, including the first glow. Never wait for a tween.
      this.aura = Math.max(this.aura, tier === 1 ? .35 : tier);
    }
    this.earned = tier;
    const blend = -Math.expm1(-Math.max(0, dt) / .10);
    this.level += (target - this.level) * blend;
    this.aura += ((tier ? target : 0) - this.aura) * blend;
    if (Math.abs(this.level - target) < .0001) this.level = target;
    if (this.aura < .001) this.aura = 0;
  }
}
export type SpiritSource = { x: number; y: number; scale: number; angle: number };
export type CheerParticle = { x: number; y: number; vx: number; vy: number; age: number;
  lifetime: number; size: number; rotation: number; spin: number; star: boolean; mint: boolean };
export const CHEER_CAP = 48;
export const CHEER_REDUCED_CAP = 16;
export const CHEER_PARALLAX = .24; // The village plane receiving the cheer.
export const CHEER_LIFETIME = [0, 1.7, 2, 2.3] as const;
const POPULATION = [0, 14, 28, 48];

export function cheerLaunch(tier: number, index: number): { x: number; y: number } {
  const angle = (index * .61803398875 % 1) * Math.PI * 2;
  const speed = spiritValue([0, 25, 55, 100], tier) * (.75 + (index * .41421356237 % 1) * .5);
  return { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed };
}

/** Fixed pool, analytic drag/gravity, normalized positions survive viewport changes. */
export class SpiritCheer {
  readonly particles: CheerParticle[] = Array.from({ length: CHEER_CAP }, () => ({
    x: 0, y: 0, vx: 0, vy: 0, age: 0, lifetime: 0, size: 0, rotation: 0, spin: 0, star: false, mint: false,
  }));
  private accumulator = 0;
  private serial = 0;
  private cursor = 0;
  get count(): number { return this.particles.reduce((n, p) => n + Number(p.age < p.lifetime), 0); }

  reset(): void {
    for (const p of this.particles) p.lifetime = 0;
    this.accumulator = 0; this.serial = 0; this.cursor = 0;
  }

  update(dt: number, scrollDelta: number, source: SpiritSource, previous: SpiritSource,
    multiplier: number, width: number, height: number, emit: boolean, low: boolean,
    charge: number = spiritTier(multiplier)): void {
    const tier = spiritTier(multiplier), cap = low ? CHEER_REDUCED_CAP : CHEER_CAP;
    if (!tier) { this.reset(); return; }
    const power = Math.max(tier, bounded(charge));
    const lifetime = spiritValue(CHEER_LIFETIME, power);
    for (let i = cap; i < CHEER_CAP; i++) this.particles[i].lifetime = 0;
    if (dt <= 0) return;
    const gravity = 36 * source.scale / height;
    const scroll = scrollDelta * CHEER_PARALLAX / width;
    const advance = (p: CheerParticle, step: number, offset: number) => {
      const decay = Math.exp(-.7 * step), coast = (1 - decay) / .7;
      p.x += p.vx * coast - offset;
      p.y += p.vy * coast + gravity * ((p.age + step) ** 2 - p.age ** 2);
      p.vx *= decay; p.vy *= decay; p.age += step;
      if (p.x < -32 / width || p.x > 1 + 32 / width || p.y > 1 + 32 / height) p.lifetime = 0;
    };
    for (const p of this.particles) if (p.age < p.lifetime) advance(p, dt, scroll);
    if (!emit) { this.accumulator = 0; return; }
    const rate = Math.min(spiritValue(POPULATION, power), cap) / lifetime;
    const carry = this.accumulator, total = carry + dt * rate;
    const births = Math.floor(total + 1e-9);
    this.accumulator = Math.max(0, total - births);
    // Even a large resumed interval cannot allocate or emit an unbounded burst.
    this.serial += Math.max(0, births - cap);
    for (let i = Math.max(0, births - cap); i < births; i++) {
      const age = Math.max(0, dt - (i + 1 - carry) / rate), fraction = 1 - age / dt;
      const p = this.particles[this.cursor++ % cap], id = this.serial++;
      const launch = cheerLaunch(power, id), angle = previous.angle + (source.angle - previous.angle) * fraction;
      const scale = previous.scale + (source.scale - previous.scale) * fraction;
      const x = previous.x + (source.x - previous.x) * fraction;
      const y = previous.y + (source.y - previous.y) * fraction;
      p.x = (x + (-8 * Math.cos(angle) + 16 * Math.sin(angle)) * scale) / width;
      p.y = (y + (-8 * Math.sin(angle) - 16 * Math.cos(angle)) * scale) / height;
      p.vx = launch.x * scale / width; p.vy = launch.y * scale / height;
      p.age = 0; p.lifetime = lifetime; p.size = 1.6 + power * .12 + (id % 7) * .1;
      p.rotation = id * 1.37; p.spin = Math.sin(id * 2.4) * .7;
      p.star = id % 5 === 0; p.mint = id % 3 === 0;
      advance(p, age, scroll * (age / dt));
    }
  }
}
