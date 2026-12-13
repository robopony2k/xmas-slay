import { BaseLayer, Vector2 } from "./base";
import { clamp, mulberry32, noise1d, toRgba } from "./utils";
import { mouseWind } from "./wind";
import { snowContext } from "./snowState";
import type { SnowBody } from "../../game/snow-wake";
import { takeoffLift } from "../../game/flight";
import { SpiritPresentation, spiritTier, type SpiritTier, type SpiritCheer, type SpiritSource } from "../../game/spirit";
import { spiritBlendedPalette } from "../spirit-palette";
import { SpiritEffects, type SpiritEmitter } from "../spirit-effects";
import { deerGait, drawDeerArt, drawSleighArt, santaThrowArm, santaHandPoint, THROW_RELEASE_DELAY,
  type SantaArm, type TeamPalette } from "./team-art";

export type SantaOptions = {
  parallax?: number;
  minInterval?: number;
  maxInterval?: number;
  flightDurationMin?: number;
  flightDurationMax?: number;
  altitudeRange?: [number, number];
  scale?: number;
  bobAmplitude?: number;
  bobSpeed?: number;
  windScale?: number;
  windMaxOffset?: number;
  windDamping?: number;
  windRecentering?: number;
  mouseInfluenceRadius?: number;
  mouseInfluenceStrength?: number;
  sparkleRate?: number;
  sparkleLife?: number;
  sparkleDrift?: number;
  sparkleColor?: string;
  silhouetteColor?: string;
  presentIntervalMin?: number;
  presentIntervalMax?: number;
  presentChance?: number;
  presentGravity?: number;
  presentFlightTimeMin?: number;
  presentFlightTimeMax?: number;
  presentColor?: string;
  presentRibbonColor?: string;
};

type MoonOptions = {
  radius?: number;
  center?: { x: number; y: number };
};

export type ChimneyTarget = {
  x: number;
  y: number;
  radius: number;
  isGood: boolean;
};

export type LandingTarget = {
  x: number;
  y: number;
  radius: number;
};

export type PresentWake = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  front?: boolean;
};

export type PresentWakeProvider = {
  getPresentWakes(): PresentWake[];
};

export type ChimneyTargetProvider = {
  getChimneyTargets(): ChimneyTarget[];
  getLandingTargets?: () => LandingTarget[];
  triggerChimneySmoke?: (x: number, y: number) => void;
};

type Sparkle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
};

type Present = {
  x0: number;
  y0: number;
  vx: number;
  vy: number;
  age: number;
  flightTime: number;
  gravity: number;
  size: number;
  spin: number;
  spinSpeed: number;
  target: ChimneyTarget;
  diverted: boolean;
};

type FlightState = {
  direction: 1 | -1;
  progress: number;
  duration: number;
  altitudeFactor: number;
  wavePhase: number;
  scaleFactor: number;
};

type SleighPose = {
  x: number;
  y: number;
  angle: number;
  scale: number;
  direction: 1 | -1;
};

type ChainSegment = {
  x: number;
  y: number;
  px: number;
  py: number;
};

const DEFAULTS: Required<SantaOptions> = {
  parallax: 0.04,
  minInterval: 18,
  maxInterval: 30,
  flightDurationMin: 8,
  flightDurationMax: 12,
  altitudeRange: [0.12, 0.28],
  scale: 0.95,
  bobAmplitude: 10,
  bobSpeed: 0.7,
  windScale: 0.45,
  windMaxOffset: 70,
  windDamping: 2.4,
  windRecentering: 0.45,
  mouseInfluenceRadius: 160,
  mouseInfluenceStrength: 36,
  sparkleRate: 22,
  sparkleLife: 1.4,
  sparkleDrift: 12,
  sparkleColor: "rgba(255, 214, 153, 0.8)",
  silhouetteColor: "#070a12",
  presentIntervalMin: 1.6,
  presentIntervalMax: 2.8,
  presentChance: 0.9,
  presentGravity: 240,
  presentFlightTimeMin: 1.5,
  presentFlightTimeMax: 2.4,
  presentColor: "#9a5d46",
  presentRibbonColor: "#cbb47c",
};

const REINDEER_LAYOUT = [
  { x: 186, phase: .02, far: false, lead: true },
  { x: 170, phase: .16, far: true, lead: false },
  { x: 121, phase: .23, far: false, lead: false },
  { x: 105, phase: .37, far: true, lead: false },
  { x: 56, phase: .44, far: false, lead: false },
  { x: 40, phase: .58, far: true, lead: false },
];

const REINDEER_CHAIN = [...REINDEER_LAYOUT].sort((a, b) => b.x - a.x);
const HITCH_X = 20;
const SLEIGH_X = 0;

const GROUP_SPAN = 230;
// Lowest point of the runner's quadratic contact curve; resting hoof soles are at local y=17.
export const PLAYER_RUNNER_CLEARANCE = 20 / 3;
const PLAYER_HOOF_Y = 17;

/** Exact damped-spring step for a held target; stable even after a long frame. */
function settle(value: number, speed: number, target: number, dt: number, omega = 12, dampingRatio = .8): [number, number] {
  const damping = omega * dampingRatio, frequency = Math.sqrt(omega * omega - damping * damping);
  const offset = value - target, b = (speed + damping * offset) / frequency;
  const decay = Math.exp(-damping * dt), cos = Math.cos(frequency * dt), sin = Math.sin(frequency * dt);
  const next = decay * (offset * cos + b * sin);
  return [target + next, decay * (-offset * frequency * sin + b * frequency * cos) - damping * next];
}

function blendSanta(options?: SantaOptions): Required<SantaOptions> {
  const opts = options ?? {};
  const altitudeRange = opts.altitudeRange ?? DEFAULTS.altitudeRange;
  const minAlt = clamp(0.06, 0.7, Math.min(altitudeRange[0], altitudeRange[1]));
  const maxAlt = clamp(minAlt, 0.85, Math.max(altitudeRange[0], altitudeRange[1]));
  return {
    parallax: opts.parallax ?? DEFAULTS.parallax,
    minInterval: opts.minInterval ?? DEFAULTS.minInterval,
    maxInterval: opts.maxInterval ?? DEFAULTS.maxInterval,
    flightDurationMin: opts.flightDurationMin ?? DEFAULTS.flightDurationMin,
    flightDurationMax: opts.flightDurationMax ?? DEFAULTS.flightDurationMax,
    altitudeRange: [minAlt, maxAlt],
    scale: opts.scale ?? DEFAULTS.scale,
    bobAmplitude: opts.bobAmplitude ?? DEFAULTS.bobAmplitude,
    bobSpeed: opts.bobSpeed ?? DEFAULTS.bobSpeed,
    windScale: opts.windScale ?? DEFAULTS.windScale,
    windMaxOffset: opts.windMaxOffset ?? DEFAULTS.windMaxOffset,
    windDamping: opts.windDamping ?? DEFAULTS.windDamping,
    windRecentering: opts.windRecentering ?? DEFAULTS.windRecentering,
    mouseInfluenceRadius: opts.mouseInfluenceRadius ?? DEFAULTS.mouseInfluenceRadius,
    mouseInfluenceStrength: opts.mouseInfluenceStrength ?? DEFAULTS.mouseInfluenceStrength,
    sparkleRate: opts.sparkleRate ?? DEFAULTS.sparkleRate,
    sparkleLife: opts.sparkleLife ?? DEFAULTS.sparkleLife,
    sparkleDrift: opts.sparkleDrift ?? DEFAULTS.sparkleDrift,
    sparkleColor: opts.sparkleColor ?? DEFAULTS.sparkleColor,
    silhouetteColor: opts.silhouetteColor ?? DEFAULTS.silhouetteColor,
    presentIntervalMin: opts.presentIntervalMin ?? DEFAULTS.presentIntervalMin,
    presentIntervalMax: opts.presentIntervalMax ?? DEFAULTS.presentIntervalMax,
    presentChance: opts.presentChance ?? DEFAULTS.presentChance,
    presentGravity: opts.presentGravity ?? DEFAULTS.presentGravity,
    presentFlightTimeMin: opts.presentFlightTimeMin ?? DEFAULTS.presentFlightTimeMin,
    presentFlightTimeMax: opts.presentFlightTimeMax ?? DEFAULTS.presentFlightTimeMax,
    presentColor: opts.presentColor ?? DEFAULTS.presentColor,
    presentRibbonColor: opts.presentRibbonColor ?? DEFAULTS.presentRibbonColor,
  };
}

export class SantaSleighLayer extends BaseLayer {
  private readonly spiritEffects = new SpiritEffects();
  private readonly spiritPresentation = new SpiritPresentation();
  private playerSpiritTier: SpiritTier = 0;
  private playerSpiritReduced = false;
  private spiritReceiverX = 0;
  private readonly options: Required<SantaOptions>;
  private readonly moon: Required<MoonOptions>;
  private readonly rng: () => number;
  private time = 0;
  private animationTime = 0;
  private groundDistance = 0;
  private flight: FlightState | null = null;
  private pauseTimer = 0;
  private baseScale = 1;
  private chain: ChainSegment[] | null = null;
  private chainRest: number[] = [];
  private chainScale = 1;
  private sleighVelocity = { x: 0, y: 0 };
  private lastPosePos: Vector2 | null = null;
  private sparkles: Sparkle[] = [];
  private sparkleAccumulator = 0;
  private presents: Present[] = [];
  private dropTimer = 0;
  private pose: SleighPose | null = null;
  private playerGroundBlend = 0;
  private playerDeerLift: number[] = [];
  private playerTrail: { x: number; y: number; time: number }[] = [];
  private playerMode = false;
  private pitchSpeed = 0;
  private hatFlutter = 0;
  private hatSpeed = 0;
  private hatSample: { x: number; y: number; angle: number; vx: number; vy: number } | null = null;
  private presentationReset = true;
  private throwStart = -Infinity;
  private throwFrom: SantaArm = santaThrowArm(Infinity);
  private throwGold = false;
  private readonly targetProvider?: ChimneyTargetProvider;

  constructor(
    width: number,
    height: number,
    options?: SantaOptions,
    moon?: MoonOptions,
    targetProvider?: ChimneyTargetProvider,
    seed = 1457
  ) {
    super(width, height, options?.parallax ?? DEFAULTS.parallax);
    this.options = blendSanta(options);
    this.moon = {
      radius: moon?.radius ?? 70,
      center: moon?.center ?? { x: 0.72, y: 0.18 },
    };
    this.targetProvider = targetProvider;
    this.rng = mulberry32(seed);
    this.pauseTimer = this.pickInterval();
    this.updateScale();
  }

  update(dt: number): void {
    this.time += dt;
    this.animationTime = this.time;
    this.updateSparkles(dt);
    this.updatePresents(dt);
    if (!this.flight) {
      this.pauseTimer -= dt;
      if (this.pauseTimer <= 0) this.startFlight();
      return;
    }
    this.updateFlight(dt);
  }

  draw(ctx: CanvasRenderingContext2D, camera: Vector2): void {
    if (!this.pose && this.sparkles.length === 0 && this.presents.length === 0) return;
    const offset = this.parallaxOffset(camera);
    ctx.save();
    ctx.translate(-offset.x, -offset.y);
    this.drawSparkles(ctx);
    this.drawPresents(ctx);
    if (this.pose) {
      if (this.playerMode && this.spiritPresentation.aura) this.spiritEffects.drawAura(ctx, this.spiritPresentation.aura,
        this.getPlayerSpiritEmitters(), this.spiritReceiverX, this.width, this.height, this.time, this.playerSpiritReduced);
      this.drawSleigh(ctx, false);
      if (this.playerMode && this.spiritPresentation.aura) this.drawSpiritGlints(ctx);
      if (!this.playerMode && this.overlapsMoon()) {
        const cx = this.width * this.moon.center.x;
        const cy = this.height * this.moon.center.y;
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, this.moon.radius * 1.02, 0, Math.PI * 2);
        ctx.clip();
        this.drawSleigh(ctx, true);
        ctx.restore();
      }
    }
    ctx.restore();
  }


  public getPresentWakes(): PresentWake[] {
    const wakes: PresentWake[] = this.presents.map((p) => {
      const pos = this.getPresentPosition(p);
      return {
        x: pos.x,
        y: pos.y,
        vx: p.vx,
        vy: p.vy + p.gravity * p.age,
        size: p.size,
      };
    });
    if (this.pose) {
      const front = this.getSleighFront(this.pose);
      wakes.push({
        x: front.x,
        y: front.y,
        vx: this.sleighVelocity.x,
        vy: this.sleighVelocity.y,
        size: 10 * this.pose.scale,
        front: true,
      });
    }
    return wakes;
  }

  /** Real elapsed time drives path lag and settling; source-song time drives the shared gait.
   * Ground distance is snow travel in near-animal local units, for planted launch hooves. */
  public setPlayerPose(x: number, y: number, scale: number, velocity: Vector2, time: number, groundBlend = 0,
    animationTime = time, groundDistance = 0, launch?: { groundY: number; targetY: number; time: number }): void {
    this.spiritReceiverX = x + 200 * scale;
    const previousTime = this.time;
    if (time < previousTime || animationTime < this.animationTime || groundBlend === 1) this.resetPlayerThrow();
    const seek = animationTime !== this.animationTime && time === previousTime;
    const reset = this.presentationReset || !this.playerMode || time < previousTime || seek || this.pose?.scale !== scale;
    if (reset) { this.playerTrail = []; this.pitchSpeed = 0; }
    this.time = time;
    this.animationTime = animationTime;
    this.groundDistance = groundDistance;
    this.playerMode = true;
    this.presentationReset = false;
    this.playerGroundBlend = launch ? 1 - takeoffLift(launch.time, .75) : groundBlend;
    this.playerDeerLift = REINDEER_CHAIN.map((_, i) => launch ? takeoffLift(launch.time, Math.floor(i / 2) * .25) : 1 - groundBlend);
    const angle = clamp(-0.14, 0.14, velocity.y * 0.0005);
    this.sleighVelocity = velocity;
    const last = this.playerTrail.at(-1);
    if (groundBlend === 1 || (last && time < last.time)) this.playerTrail = [];
    if (groundBlend < 1 && (!last || time > last.time || this.playerTrail.length === 0)) {
      this.playerTrail.push({ x, y, time });
      while (this.playerTrail.length > 2 && this.playerTrail[1].time < time - 0.4) this.playerTrail.shift();
    }
    const points = [...REINDEER_CHAIN.map((r) => ({ x: r.x, y: -(PLAYER_HOOF_Y - PLAYER_RUNNER_CLEARANCE) * groundBlend })),
      { x: HITCH_X, y: Math.sin(angle) * HITCH_X * groundBlend }, { x: SLEIGH_X, y: 0 }];
    this.chain = [];
    for (const [i, p] of points.entries()) {
      // The lead stays authoritative. Each following animal, then the sleigh,
      // follows an older point on its path instead of sharing one rigid pose.
      const delay = i < 6 ? Math.floor(i / 2) * .08 : i === 6 ? .208 : .26;
      // As the team settles onto the snow, bring the lagging runners up to the contact point.
      const guide = groundBlend === 1 ? { x, y } : this.playerGuideAt(time - delay * (launch ? 1 : 1 - groundBlend));
      let px = guide.x + p.x * scale;
      let py = guide.y + p.y * scale;
      if (launch) {
        const lift = i < 6 ? this.playerDeerLift[i] : takeoffLift(launch.time, i === 6 ? .65 : .75);
        const clearance = i < 6 ? PLAYER_HOOF_Y : PLAYER_RUNNER_CLEARANCE;
        py = (launch.groundY - clearance * scale) * (1 - lift) + launch.targetY * lift;
      }
      if (i < 6 && i % 2 === 1) {
        // A pair shares one path sample: depth is a staging offset, never a loose link.
        px = this.chain[i - 1].x - 16 * scale;
        const lift = this.playerDeerLift[i];
        py = this.chain[i - 1].y + (-8 * lift + PLAYER_HOOF_Y * .1 * (1 - lift)) * scale;
      }
      else if (i > 0 && groundBlend < 1 && !launch) {
        const previousIndex = i <= 6 ? i - 2 : i - 1;
        const previous = this.chain[previousIndex];
        const rest = (points[previousIndex].x - p.x) * scale;
        // Keep harnesses bounded and facing forward, even on a sudden reversal.
        let dx = clamp(rest * 0.65, rest * 1.12, previous.x - px);
        let dy = clamp(-rest * 0.75, rest * 0.75, py - previous.y);
        const stretch = Math.max(1, Math.hypot(dx, dy) / (rest * 1.12));
        dx /= stretch; dy /= stretch;
        px = previous.x - dx; py = previous.y + dy;
      }
      this.chain.push({ x: px, y: py, px, py });
    }
    const sleigh = this.chain[this.chain.length - 1];
    const hitch = this.chain[this.chain.length - 2];
    const sleighLift = 1 - this.playerGroundBlend;
    const targetAngle = clamp(-0.28, 0.28, Math.atan2(hitch.y - sleigh.y, hitch.x - sleigh.x)) * sleighLift;
    let pitch = this.pose?.angle ?? targetAngle;
    if (reset || this.playerGroundBlend === 1) { pitch = targetAngle; this.pitchSpeed = 0; }
    else if (time > previousTime) [pitch, this.pitchSpeed] = settle(pitch, this.pitchSpeed, targetAngle, time - previousTime);
    this.pose = { x: sleigh.x, y: sleigh.y, angle: clamp(-.32, .32, pitch), scale, direction: 1 };
    this.updateHat(time - previousTime, reset);
  }

  private playerGuideAt(time: number): Vector2 {
    const trail = this.playerTrail;
    if (!trail.length) return { x: 0, y: 0 };
    for (let i = 1; i < trail.length; i++) {
      const a = trail[i - 1], b = trail[i];
      if (b.time >= time) {
        const t = clamp(0, 1, (time - a.time) / (b.time - a.time));
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      }
    }
    return trail[trail.length - 1];
  }

  public getPlayerDropOrigin(): Vector2 {
    if (!this.pose) return { x: 0, y: 0 };
    const { x, y, scale, angle, direction } = this.pose;
    const hand = santaHandPoint(this.getSantaMotion().lean, santaThrowArm(THROW_RELEASE_DELAY).hand);
    return { x: x + (Math.cos(angle) * hand.x * direction - Math.sin(angle) * hand.y) * scale,
      y: y + (Math.sin(angle) * hand.x * direction + Math.cos(angle) * hand.y) * scale };
  }

  /** Return the source-song release time; rapid contacts share the pending gesture. */
  public beginPlayerThrow(gold = false): number {
    if (this.animationTime >= this.throwStart + THROW_RELEASE_DELAY) {
      this.throwFrom = santaThrowArm(this.animationTime - this.throwStart, this.throwFrom);
      this.throwStart = this.animationTime;
      this.throwGold = gold;
    } else this.throwGold ||= gold;
    return this.throwStart + THROW_RELEASE_DELAY;
  }

  public resetPlayerThrow(): void {
    this.throwStart = -Infinity; this.throwFrom = santaThrowArm(Infinity); this.throwGold = false;
  }

  public resetPlayerPath(): void {
    this.playerTrail = []; this.pitchSpeed = 0; this.presentationReset = true;
    this.hatSample = null; this.hatFlutter = 0; this.hatSpeed = 0;
  }

  /** The distant travel shot uses the same articulated team, with a dark palette. */
  public drawPlayerSilhouette(ctx: CanvasRenderingContext2D): void { this.drawSleigh(ctx, true); }

  public prepareSpiritEffects(low: boolean): void { this.spiritEffects.prepare(low); }
  public setSpiritMultiplier(multiplier: number, reducedMotion = false, progress = 0, dt = 0): void {
    this.playerSpiritTier = spiritTier(multiplier); this.playerSpiritReduced = reducedMotion;
    this.spiritPresentation.update(dt, multiplier, progress);
  }
  public resetSpirit(): void { this.spiritPresentation.reset(); this.playerSpiritTier = 0; }
  public get spiritCharge(): number { return this.spiritPresentation.level; }
  /** The actual delayed sleigh pose, not Santa's hand or the lead receiver. */
  public getPlayerSpiritSource(): SpiritSource {
    const pose = this.pose;
    return pose ? { x: pose.x, y: pose.y, angle: pose.angle, scale: pose.scale }
      : { x: 0, y: 0, angle: 0, scale: 1 };
  }
  public getPlayerSpiritEmitters(): SpiritEmitter[] {
    if (!this.pose || !this.chain) return [];
    return [...REINDEER_CHAIN.map((_, i): SpiritEmitter => ({ ...this.getDeerPose(i), kind: i === 0 ? "lead" : "deer" })),
      { ...this.pose, kind: "santa" }];
  }
  public drawPlayerCheer(ctx: CanvasRenderingContext2D, cheer: SpiritCheer): void {
    if (!this.pose || !this.playerSpiritTier) return;
    this.spiritEffects.drawCheer(ctx, cheer, this.width, this.height, this.pose.scale, this.spiritReceiverX, this.playerSpiritReduced);
  }
  private drawSpiritGlints(ctx: CanvasRenderingContext2D): void {
    // No front glint: receiver and approach lane remain clear at every tier.
    ctx.save(); ctx.fillStyle = "#fff3c4";
    ctx.globalAlpha *= Math.min(1, this.spiritPresentation.aura);
    for (const i of [2, 4]) {
      const deer = this.getDeerPose(i), size = (1 + this.spiritPresentation.level * .45) * deer.scale;
      const x = deer.x + (Math.cos(deer.angle) * 6 + Math.sin(deer.angle) * 17) * deer.scale;
      const y = deer.y + (Math.sin(deer.angle) * 6 - Math.cos(deer.angle) * 17) * deer.scale;
      ctx.beginPath(); ctx.moveTo(x, y - size); ctx.lineTo(x + size * .22, y - size * .22);
      ctx.lineTo(x + size, y); ctx.lineTo(x + size * .22, y + size * .22); ctx.lineTo(x, y + size);
      ctx.lineTo(x - size * .22, y + size * .22); ctx.lineTo(x - size, y); ctx.lineTo(x - size * .22, y - size * .22);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  /** Follow the rendered team, including the sleigh's delayed climb and pitch. */
  public getPlayerSnowBodies(): SnowBody[] {
    if (!this.pose || !this.chain) return [];
    const { scale, angle, x, y } = this.pose;
    return [
      ...REINDEER_CHAIN.map((_, i) => {
        const deer = this.getDeerPose(i);
        return { x: deer.x + Math.sin(deer.angle) * deer.scale * 2,
          y: deer.y - Math.cos(deer.angle) * deer.scale * 2, radius: 18 * deer.scale };
      }),
      { x: x + Math.sin(angle) * 14 * scale, y: y - Math.cos(angle) * 14 * scale, radius: 35 * scale },
    ];
  }

  protected handleResize(): void {
    this.updateScale();
    this.presentationReset = true;
  }

  private updateScale(): void {
    const minDim = Math.min(this.width, this.height);
    this.baseScale = (minDim / 900) * this.options.scale;
  }

  private pickInterval(): number {
    const min = Math.max(6, this.options.minInterval);
    const max = Math.max(min, this.options.maxInterval);
    return min + this.rng() * (max - min);
  }

  private pickDuration(): number {
    const min = Math.max(4, this.options.flightDurationMin);
    const max = Math.max(min, this.options.flightDurationMax);
    return min + this.rng() * (max - min);
  }

  private pickDropInterval(): number {
    const min = Math.max(0.6, this.options.presentIntervalMin);
    const max = Math.max(min, this.options.presentIntervalMax);
    return min + this.rng() * (max - min);
  }

  private startFlight(): void {
    this.flight = {
      direction: this.rng() > 0.5 ? 1 : -1,
      progress: 0,
      duration: this.pickDuration(),
      altitudeFactor: this.pickAltitudeFactor(),
      wavePhase: this.rng() * Math.PI * 2,
      scaleFactor: 0.9 + this.rng() * 0.2,
    };
    this.chain = null;
    this.chainRest = [];
    this.chainScale = 1;
    this.lastPosePos = null;
    this.sleighVelocity = { x: 0, y: 0 };
    this.hatSample = null;
    this.dropTimer = this.pickDropInterval();
  }

  private pickAltitudeFactor(): number {
    const [minAlt, maxAlt] = this.options.altitudeRange;
    return minAlt + this.rng() * (maxAlt - minAlt);
  }

  private updateFlight(dt: number): void {
    if (!this.flight) return;
    this.flight.progress += dt / this.flight.duration;
    if (this.flight.progress >= 1) {
      this.flight = null;
      this.pose = null;
      this.chain = null;
      this.chainRest = [];
      this.chainScale = 1;
      this.lastPosePos = null;
      this.sleighVelocity = { x: 0, y: 0 };
      this.pauseTimer = this.pickInterval();
      return;
    }

    const scale = this.baseScale * this.flight.scaleFactor;
    const span = GROUP_SPAN * scale;
    const buffer = span * 1.2;
    const startX = this.flight.direction === 1 ? -buffer : this.width + buffer;
    const endX = this.flight.direction === 1 ? this.width + buffer : -buffer;
    let baseX = startX + (endX - startX) * this.flight.progress;

    const bobPhase = this.time * this.options.bobSpeed + this.flight.wavePhase;
    const bob = Math.sin(bobPhase) * this.options.bobAmplitude;
    const gallop =
      Math.sin(this.time * (this.options.bobSpeed * 1.35) + this.flight.wavePhase * 1.2) *
      this.options.bobAmplitude *
      0.45;
    const drift =
      Math.sin(this.time * 0.35 + this.flight.wavePhase * 2.2) *
      this.options.bobAmplitude *
      0.25;
    const swell =
      noise1d(this.time * 0.22 + this.flight.wavePhase) * this.options.bobAmplitude * 0.18;
    const swayX = Math.sin(this.time * 0.42 + this.flight.wavePhase * 0.8) * 8;
    const baseY = this.height * this.flight.altitudeFactor + bob + gallop + drift + swell;
    baseX += swayX;

    const guide = { x: baseX, y: baseY };
    const baseSpeed = Math.abs(endX - startX) / this.flight.duration;
    this.ensureChain(guide, scale, this.flight.direction);
    this.updateChain(guide, dt);

    if (this.chain) {
      const sleighIndex = this.chain.length - 1;
      const hitchIndex = this.chain.length - 2;
      const sleigh = this.chain[sleighIndex];
      const hitch = this.chain[hitchIndex];
      const dx = hitch.x - sleigh.x;
      const dy = hitch.y - sleigh.y;
      const fullAngle = Math.atan2(dy, dx);
      const angle = this.flight.direction === -1 ? fullAngle - Math.PI : fullAngle;
      this.pose = { x: sleigh.x, y: sleigh.y, angle, scale, direction: this.flight.direction };
      this.updateSleighVelocity(this.pose, baseSpeed, dt);
    } else {
      this.pose = { x: baseX, y: baseY, angle: 0, scale, direction: this.flight.direction };
      this.updateSleighVelocity(this.pose, baseSpeed, dt);
    }
    this.updateHat(dt);
    this.spawnSparkles(dt, this.pose);
    this.dropTimer -= dt;
    if (this.dropTimer <= 0) {
      let dropped = false;
      if (this.rng() < this.options.presentChance) {
        dropped = this.dropPresent(this.pose);
      }
      this.dropTimer = dropped ? this.pickDropInterval() : 0.6;
    }
  }

  private ensureChain(guide: Vector2, scale: number, direction: 1 | -1): void {
    if (this.chain && Math.abs(scale - this.chainScale) < 0.001) return;
    this.chainScale = scale;
    this.chainRest = [];
    for (let i = 0; i < REINDEER_CHAIN.length - 1; i++) {
      const base = (REINDEER_CHAIN[i].x - REINDEER_CHAIN[i + 1].x) * scale;
      const slack = 1 + i * 0.035;
      this.chainRest.push(base * slack);
    }
    const lastX = REINDEER_CHAIN[REINDEER_CHAIN.length - 1].x;
    const hitchDist = (lastX - HITCH_X) * scale;
    const hitchSlack = 1 + (REINDEER_CHAIN.length - 1) * 0.035;
    this.chainRest.push(hitchDist * hitchSlack);
    const sleighDist = (HITCH_X - SLEIGH_X) * scale;
    const sleighSlack = 1 + REINDEER_CHAIN.length * 0.035;
    this.chainRest.push(sleighDist * sleighSlack);

    const axisX = direction;
    const axisY = 0;
    this.chain = [];
    let x = guide.x;
    let y = guide.y;
    this.chain.push({ x, y, px: x, py: y });
    for (const rest of this.chainRest) {
      x -= axisX * rest;
      y -= axisY * rest;
      this.chain.push({ x, y, px: x, py: y });
    }
  }

  private updateChain(guide: Vector2, dt: number): void {
    if (!this.chain || this.chainRest.length === 0) return;
    const step = Math.min(0.05, dt);
    const drag = Math.exp(-step * this.options.windDamping);
    const windScale = this.options.windScale;
    const guidePull = 1.5 + this.options.windRecentering * 2.0;
    const anchor = 0.2 + this.options.windRecentering * 0.3;
    const pointer = mouseWind.getPointer?.();
    const radius = this.options.mouseInfluenceRadius;
    const maxWind = Math.max(40, this.options.windMaxOffset * 2.2);

    for (let i = 0; i < this.chain.length; i++) {
      const seg = this.chain[i];
      const vx = seg.x - seg.px;
      const vy = seg.y - seg.py;
      seg.px = seg.x;
      seg.py = seg.y;

      let nextX = seg.x + vx * drag;
      let nextY = seg.y + vy * drag;
      const wind = mouseWind.getWindAt(seg.x, seg.y);
      const windMag = Math.hypot(wind.x, wind.y) || 1;
      const windClamp = Math.min(maxWind, windMag);
      const windX = (wind.x / windMag) * windClamp;
      const windY = (wind.y / windMag) * windClamp;
      const windWeight = 0.45 + 0.55 * (i / Math.max(1, this.chain.length - 1));
      nextX += windX * windScale * windWeight * step;
      nextY += windY * windScale * windWeight * step;

      if (pointer) {
        const dx = seg.x - pointer.x;
        const dy = seg.y - pointer.y;
        const dist = Math.hypot(dx, dy);
        if (dist < radius) {
          const t = 1 - dist / Math.max(1, radius);
          const speed = mouseWind.getCurrentSpeed();
          const boost = 0.3 + Math.min(0.7, speed / 220);
          const push = this.options.mouseInfluenceStrength * t * boost * (i === 0 ? 1 : 0.35);
          const nx = dx / (dist || 1);
          const ny = dy / (dist || 1);
          nextX += nx * push * step;
          nextY += ny * push * step;
        }
      }

      if (i === 0) {
        const dx = guide.x - seg.x;
        const dy = guide.y - seg.y;
        nextX += dx * guidePull * step;
        nextY += dy * guidePull * step;
      }

      seg.x = nextX;
      seg.y = nextY;
    }

    const iterations = 3;
    const stiffness = 0.82;
    for (let iter = 0; iter < iterations; iter++) {
      const lead = this.chain[0];
      lead.x += (guide.x - lead.x) * anchor;
      lead.y += (guide.y - lead.y) * anchor;

      for (let i = 0; i < this.chain.length - 1; i++) {
        const a = this.chain[i];
        const b = this.chain[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 1;
        const diff = (dist - this.chainRest[i]) / dist;
        const adjust = diff * 0.5 * stiffness;
        const offsetX = dx * adjust;
        const offsetY = dy * adjust;
        a.x += offsetX;
        a.y += offsetY;
        b.x -= offsetX;
        b.y -= offsetY;
      }
    }

    const groundGuard = this.height * 0.78;
    for (const seg of this.chain) {
      if (seg.y > groundGuard) {
        seg.y = groundGuard;
        seg.py = seg.y;
      }
    }
  }

  private getChainAngle(dx: number, dy: number, direction: 1 | -1): number {
    const fullAngle = Math.atan2(dy, dx);
    const angle = direction === -1 ? fullAngle - Math.PI : fullAngle;
    return Math.atan2(Math.sin(angle), Math.cos(angle));
  }

  private getDropOrigin(pose: SleighPose): { x: number; y: number } {
    const localX = -18;
    const localY = -16;
    const cos = Math.cos(pose.angle);
    const sin = Math.sin(pose.angle);
    const scaledX = localX * pose.direction * pose.scale;
    const scaledY = localY * pose.scale;
    return {
      x: pose.x + scaledX * cos - scaledY * sin,
      y: pose.y + scaledX * sin + scaledY * cos,
    };
  }

  private getSleighFront(pose: SleighPose): { x: number; y: number } {
    const localX = 38;
    const localY = -6;
    const cos = Math.cos(pose.angle);
    const sin = Math.sin(pose.angle);
    const scaledX = localX * pose.direction * pose.scale;
    const scaledY = localY * pose.scale;
    return {
      x: pose.x + scaledX * cos - scaledY * sin,
      y: pose.y + scaledX * sin + scaledY * cos,
    };
  }

  private updateSleighVelocity(pose: SleighPose, baseSpeed: number, dt: number): void {
    if (this.lastPosePos) {
      const invDt = dt > 0 ? 1 / dt : 0;
      this.sleighVelocity.x = (pose.x - this.lastPosePos.x) * invDt;
      this.sleighVelocity.y = (pose.y - this.lastPosePos.y) * invDt;
    } else {
      this.sleighVelocity.x = baseSpeed * pose.direction;
      this.sleighVelocity.y = 0;
    }
    this.lastPosePos = { x: pose.x, y: pose.y };
  }

  private dropPresent(pose: SleighPose): boolean {
    const provider = this.targetProvider;
    if (!provider) return false;
    const targets = provider.getChimneyTargets().filter((t) => t.isGood);
    if (!targets.length) return false;
    if (this.presents.length > 6) return false;

    const origin = this.getDropOrigin(pose);
    const forward = pose.direction;
    const maxRange = this.width * 0.9 + 220;
    const candidates = targets
      .map((t) => {
        const dx = t.x - origin.x;
        const dy = t.y - origin.y;
        if (Math.abs(dx) > maxRange) return null;
        if (dy < 30) return null;
        const forwardScore = forward * dx;
        const penalty = forwardScore < 0 ? 520 : 0;
        return { target: t, score: Math.abs(dx) + penalty };
      })
      .filter((item): item is { target: ChimneyTarget; score: number } => item !== null);
    if (!candidates.length) return false;

    candidates.sort((a, b) => a.score - b.score);
    const pickFrom = candidates.slice(0, Math.min(4, candidates.length));
    const target = pickFrom[Math.floor(this.rng() * pickFrom.length)].target;
    const dx = target.x - origin.x;
    const dy = target.y - origin.y;
    const baseTime = Math.abs(dx) / 190 + 1.05;
    const jitter = (this.rng() - 0.5) * 0.25;
    const minTime = Math.max(0.6, this.options.presentFlightTimeMin);
    const maxTime = Math.max(minTime, this.options.presentFlightTimeMax);
    const t = clamp(minTime, maxTime, baseTime + jitter);
    const g = this.options.presentGravity;
    const vx = dx / t;
    const vy = (dy - 0.5 * g * t * t) / t;
    const size = (5.5 + this.rng() * 2.6) * pose.scale;
    this.presents.push({
      x0: origin.x,
      y0: origin.y,
      vx,
      vy,
      age: 0,
      flightTime: t,
      gravity: g,
      size,
      spin: this.rng() * Math.PI * 2,
      spinSpeed: (this.rng() - 0.5) * 4,
      target,
      diverted: false,
    });
    return true;
  }

  private spawnSparkles(dt: number, pose: SleighPose): void {
    const rate = Math.max(0, this.options.sparkleRate);
    if (rate === 0) return;
    this.sparkleAccumulator += dt * rate;
    const cos = Math.cos(pose.angle);
    const sin = Math.sin(pose.angle);
    while (this.sparkleAccumulator >= 1) {
      this.sparkleAccumulator -= 1;
      const localX = -26 + (this.rng() - 0.5) * 6;
      const localY = 6 + (this.rng() - 0.5) * 6;
      const scaledX = localX * pose.direction * pose.scale;
      const scaledY = localY * pose.scale;
      const px = pose.x + scaledX * cos - scaledY * sin;
      const py = pose.y + scaledX * sin + scaledY * cos;
      const speed = 14 + this.rng() * 18;
      const vx = -pose.direction * speed * cos + (this.rng() - 0.5) * 4;
      const vy = -pose.direction * speed * sin + (this.rng() - 0.5) * 4 + this.options.sparkleDrift;
      this.sparkles.push({
        x: px,
        y: py,
        vx,
        vy,
        age: 0,
        life: this.options.sparkleLife * (0.7 + this.rng() * 0.6),
        size: 1.2 + this.rng() * 1.2,
      });
    }
  }

  private updateSparkles(dt: number): void {
    for (let i = this.sparkles.length - 1; i >= 0; i--) {
      const s = this.sparkles[i];
      s.age += dt;
      if (s.age >= s.life) {
        this.sparkles.splice(i, 1);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= Math.exp(-dt * 1.6);
      s.vy *= Math.exp(-dt * 1.2);
    }
  }

  private getPresentPosition(p: Present, ageOverride?: number): Vector2 {
    const age = ageOverride ?? p.age;
    return {
      x: p.x0 + p.vx * age,
      y: p.y0 + p.vy * age + 0.5 * p.gravity * age * age,
    };
  }

  private divertPresent(p: Present, pos: Vector2, pointer: Vector2): void {
    const landingTargets = this.targetProvider?.getLandingTargets?.();
    if (!landingTargets || landingTargets.length === 0) return;

    let best = landingTargets[0];
    let bestScore = Infinity;
    for (const t of landingTargets) {
      const dx = t.x - pos.x;
      const dy = t.y - pos.y;
      const score = Math.abs(dx) + Math.abs(dy) * 0.7;
      if (score < bestScore) {
        bestScore = score;
        best = t;
      }
    }

    const wind = mouseWind.getWindAt(pos.x, pos.y);
    const pointerBias = clamp(-1, 1, (pos.x - pointer.x) / 80);
    const nudge =
      (this.rng() - 0.5) * best.radius * 0.7 +
      clamp(-best.radius, best.radius, wind.x * 0.2 + pointerBias * best.radius * 0.4);
    const targetX = best.x + nudge;
    const targetY = best.y - 3 - this.rng() * 6;
    const distance = Math.hypot(targetX - pos.x, targetY - pos.y);
    const baseTime = distance / 220 + 0.55;
    const t = clamp(0.6, 1.9, baseTime);
    const g = p.gravity;

    p.x0 = pos.x;
    p.y0 = pos.y;
    p.vx = (targetX - pos.x) / t;
    p.vy = (targetY - pos.y - 0.5 * g * t * t) / t;
    p.age = 0;
    p.flightTime = t;
    p.diverted = true;
    p.spinSpeed += (this.rng() - 0.5) * 2;
  }

  private updatePresents(dt: number): void {
    const pointer = mouseWind.getPointer?.();
    for (let i = this.presents.length - 1; i >= 0; i--) {
      const p = this.presents[i];
      const pos = this.getPresentPosition(p);
      if (!p.diverted && pointer) {
        const hoverRadius = Math.max(14, p.size * 1.6);
        if (Math.hypot(pos.x - pointer.x, pos.y - pointer.y) < hoverRadius) {
          this.divertPresent(p, pos, pointer);
        }
      }
      p.age += dt;
      if (p.age >= p.flightTime) {
        if (!p.diverted) {
          this.targetProvider?.triggerChimneySmoke?.(p.target.x, p.target.y);
        } else if (snowContext.puffQueue) {
          const endPos = this.getPresentPosition(p, p.flightTime);
          snowContext.puffQueue.push({ x: endPos.x, y: endPos.y, strength: 1 });
          if (snowContext.puffQueue.length > 40) {
            snowContext.puffQueue.splice(0, snowContext.puffQueue.length - 40);
          }
        }
        this.presents.splice(i, 1);
      }
    }
  }

  private drawPresents(ctx: CanvasRenderingContext2D): void {
    if (!this.presents.length) return;
    ctx.save();
    for (const p of this.presents) {
      const age = clamp(0, 1, p.age / p.flightTime);
      const { x, y } = this.getPresentPosition(p);
      const angle = p.spin + p.spinSpeed * p.age;
      const size = p.size;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.globalAlpha = 0.74 + (1 - age) * 0.2;
      ctx.shadowColor = toRgba(this.options.presentColor, 0.35);
      ctx.shadowBlur = size * 1.1;
      ctx.fillStyle = this.options.presentColor;
      ctx.fillRect(-size / 2, -size / 2, size, size);
      ctx.shadowBlur = 0;
      ctx.fillStyle = this.options.presentRibbonColor;
      ctx.fillRect(-size * 0.08, -size / 2, size * 0.16, size);
      ctx.fillRect(-size / 2, -size * 0.08, size, size * 0.16);
      ctx.restore();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  private drawSparkles(ctx: CanvasRenderingContext2D): void {
    if (!this.sparkles.length) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const s of this.sparkles) {
      const t = clamp(0, 1, 1 - s.age / s.life);
      ctx.fillStyle = toRgba(this.options.sparkleColor, 0.6 + t * 0.4);
      ctx.globalAlpha = t;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  private overlapsMoon(): boolean {
    if (!this.pose) return false;
    const cx = this.width * this.moon.center.x;
    const cy = this.height * this.moon.center.y;
    const dx = this.pose.x - cx;
    const dy = this.pose.y - cy;
    const groupRadius = GROUP_SPAN * 0.55 * this.pose.scale;
    const radius = this.moon.radius + groupRadius;
    return dx * dx + dy * dy < radius * radius;
  }

  /** Shared by the illustration, reins and snow: these are the actual visual poses. */
  private getDeerPose(index: number): SleighPose {
    const pose = this.pose!, chain = this.chain!, r = REINDEER_CHAIN[index];
    const nearIndex = index - index % 2, near = chain[nearIndex];
    const front = chain[nearIndex === 0 ? 2 : nearIndex - 2];
    const dx = nearIndex === 0 ? near.x - front.x : front.x - near.x;
    const dy = nearIndex === 0 ? near.y - front.y : front.y - near.y;
    const airborne = this.playerMode ? this.playerDeerLift[index] : 1 - this.playerGroundBlend;
    const gait = deerGait(this.animationTime, r.phase, airborne, this.groundDistance / (r.far ? .9 : 1));
    const angle = clamp(-.32, .32, this.getChainAngle(dx, dy, pose.direction)) * airborne + gait.pitch;
    const scale = pose.scale * (r.far ? .9 : 1);
    let x = near.x - (r.far ? 16 * pose.direction * pose.scale : 0);
    let y = near.y + (r.far ? -8 * airborne + PLAYER_HOOF_Y * .1 * (1 - airborne) : 0) * pose.scale + gait.bob * scale;
    if (r.lead && this.playerMode) {
      // Rotate about the nose, so expressive flight never moves the hit receiver.
      x = near.x + 14 * scale * (1 - Math.cos(angle));
      y = near.y - Math.sin(angle) * 14 * scale;
    }
    return { x, y, angle, scale, direction: pose.direction };
  }

  private drawSleigh(ctx: CanvasRenderingContext2D, silhouette: boolean): void {
    if (!this.pose || !this.chain) return;
    const palette = this.getPalette(silhouette), pose = this.pose;
    ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
    const drawDeer = (index: number) => {
      const r = REINDEER_CHAIN[index], deer = this.getDeerPose(index);
      ctx.save(); ctx.translate(deer.x, deer.y); ctx.rotate(deer.angle);
      ctx.scale(deer.direction * deer.scale, deer.scale);
      drawDeerArt(ctx, r.far ? this.getPalette(silhouette, true) : palette,
        deerGait(this.animationTime, r.phase, this.playerMode ? this.playerDeerLift[index] : 1 - this.playerGroundBlend,
          this.groundDistance / (r.far ? .9 : 1)), r.lead);
      ctx.restore();
    };
    // Far animals, their traces, then near animals: depth stays readable at small scales.
    for (const i of [5, 3, 1]) drawDeer(i);
    this.drawReins(ctx, palette, true);
    this.drawReins(ctx, palette, false);
    for (const i of [4, 2, 0]) drawDeer(i);
    ctx.save(); ctx.translate(pose.x, pose.y); ctx.rotate(pose.angle);
    ctx.scale(pose.direction * pose.scale, pose.scale);
    const { lean, flutter } = this.getSantaMotion();
    drawSleighArt(ctx, palette, lean, flutter, santaThrowArm(this.animationTime - this.throwStart, this.throwFrom), this.throwGold);
    ctx.restore(); ctx.restore();
  }

  private getSantaMotion(): { lean: number; flutter: number } {
    const airborne = 1 - this.playerGroundBlend;
    const lean = clamp(-.16, .16, -(this.pose?.angle ?? 0) * .35 - this.pitchSpeed * .055) * airborne;
    return { lean, flutter: this.hatFlutter };
  }

  /** Cloth inertia follows the delayed sleigh, using real time rather than song tempo. */
  private updateHat(dt: number, reset = false): void {
    if (!this.pose) return;
    const { x, y, angle, scale, direction } = this.pose, previous = this.hatSample;
    if (reset || !previous) {
      this.hatFlutter = 0; this.hatSpeed = 0;
      this.hatSample = { x, y, angle, vx: 0, vy: 0 };
      return;
    }
    if (dt <= 0) return;
    // Normalize by illustration scale, so phone and desktop cloth weigh the same.
    const vx = (x - previous.x) / (dt * scale), vy = (y - previous.y) / (dt * scale);
    const ax = clamp(-1800, 1800, (vx - previous.vx) / dt);
    const ay = clamp(-1800, 1800, (vy - previous.vy) / dt);
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const localY = -sin * vx + cos * vy, localAy = -sin * ax + cos * ay;
    const localAx = (cos * ax + sin * ay) * direction;
    const airflow = Math.max(0, this.sleighVelocity.x * direction / scale);
    const turn = (angle - previous.angle) * direction / dt;
    const target = clamp(-.55, .55, -airflow * .00028 - localY * .00075
      - localAx * .00018 - localAy * .00065 - turn * .3);
    [this.hatFlutter, this.hatSpeed] = settle(this.hatFlutter, this.hatSpeed, target, dt, 10, .48);
    this.hatFlutter = clamp(-.7, .7, this.hatFlutter);
    this.hatSample = { x, y, angle, vx, vy };
  }

  private getPalette(silhouette: boolean, far = false): TeamPalette {
    const source = spiritBlendedPalette(this.playerMode ? this.spiritPresentation.level : 0, far);
    if (!silhouette) return source;
    const palette = { ...source };
    for (const key of Object.keys(palette) as (keyof TeamPalette)[]) palette[key] = this.options.silhouetteColor;
    return palette;
  }

  private drawReins(ctx: CanvasRenderingContext2D, palette: TeamPalette, far: boolean): void {
    if (!this.pose) return;
    const { scale, direction, angle, x, y } = this.pose;
    // Both traces start on the front rail and pass through the breast-collar rings.
    let from = {
      x: x + Math.cos(angle) * 24 * scale * direction + Math.sin(angle) * 11 * scale,
      y: y + Math.sin(angle) * 24 * scale * direction - Math.cos(angle) * 11 * scale,
    };
    ctx.strokeStyle = palette.harness; ctx.lineWidth = (far ? .65 : .85) * scale;
    for (const index of far ? [5, 3, 1] : [4, 2, 0]) {
      const deer = this.getDeerPose(index);
      const to = {
        x: deer.x + (Math.cos(deer.angle) * 4 * direction - Math.sin(deer.angle) * .5) * deer.scale,
        y: deer.y + (Math.sin(deer.angle) * 4 * direction + Math.cos(deer.angle) * .5) * deer.scale,
      };
      const distance = Math.hypot(to.x - from.x, to.y - from.y);
      const tension = Math.min(1, Math.abs(to.y - from.y) / Math.max(1, distance * .4));
      const slack = Math.min(4 * scale, distance * .045) * (1 - tension * .95);
      ctx.beginPath(); ctx.moveTo(from.x, from.y);
      ctx.quadraticCurveTo((from.x + to.x) / 2, (from.y + to.y) / 2 + slack, to.x, to.y); ctx.stroke();
      from = to;
    }
  }
}
