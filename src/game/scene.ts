import { GradientSkyLayer, MoonLayer, StarfieldLayer, CloudsLayer, type SceneOptions } from "../render/layers";
import { mixSkyColor, nightSkyColor } from "../render/sky";
import { cottageShape, cottageBase, drawCottage } from "./cottages";
import { SantaSleighLayer, PLAYER_RUNNER_CLEARANCE } from "../render/layers/santa";
import { mulberry32 } from "../render/layers/utils";
import type { GameSession } from "./session";
import { notePitches, pitchStep, TUNING, type Delivery, type LevelDefinition, type Note } from "./types";
import { FlightController, routePosition, routeTime } from "./flight";
import { MelodyMap } from "./melody";
import { flightLayout, flightProjection, leadPosition, pointerTempo, type FlightViewport } from "./steering";
import { currentStaves, ledgerLines, staffLines } from "./notation";
import { driftSnow, prepareSnowWakes, preparedSnowWakeVelocity, type SnowBody, type SnowWake } from "./snow-wake";
import { SpiritCheer } from "./spirit";
import type { Scenery } from "./campaign";
import { drawLandmarks } from "./landmarks";
import { departureOpacity, drawNorthPole } from "./departure";
import { easeJourney, journeyAt, journeyFrame, type JourneyLeg } from "./journey";
import { Vegetation, vegetationFor, vegetationPalettes, drawVegetationTree, TREE_PARALLAX,
  type VegetationTree } from "./vegetation";

type Flake = { x: number; y: number; size: number; depth: number; phase: number; vx: number; vy: number };
type Gift = { result: Delivery; startTime: number; endTime: number; startX: number; startY: number; released: boolean; landed: boolean };
type Burst = { x: number; y: number; age: number; good: boolean; accent: boolean };
type NoteFlake = { route: number; height: number; vx: number; vy: number; size: number;
  angle: number; spin: number; age: number; lifetime: number;
  drift: { vx: number; vy: number }; offsetX: number; offsetY: number };
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
const mod = (n: number, m: number) => (n % m + m) % m;

/** Positions are source-song coordinates; resizing only changes their projection. */
export class GameScene {
  private w = 1280;
  private h = 720;
  private projection = flightProjection(this.w, this.h);
  private sky!: GradientSkyLayer;
  private moon!: MoonLayer;
  private stars!: StarfieldLayer;
  private clouds!: CloudsLayer;
  private santa!: SantaSleighLayer;
  private flakes: Flake[] = [];
  private gifts: Gift[] = [];
  private bursts: Burst[] = [];
  private scroll = 0;
  private units = 480;
  private elapsed = 0;
  private santaX = 0;
  private santaY = 0;
  private velocityY = 0;
  private previousTime = 0;
  private playbackRate = 1;
  private noteFlakes: NoteFlake[] = [];
  private region: Scenery | null = null;
  private landmarkTransition: { start: number; from: Scenery | null } | null = null;
  private vegetation: Vegetation;
  private treePalettes = vegetationPalettes(null);
  private travelLeg: JourneyLeg | null = null;
  private travelOrigin = { x: .23, y: .5 };
  private tinySanta!: SantaSleighLayer;
  private readonly spiritCheer = new SpiritCheer();
  private spiritLowDetail = false;
  private readonly noteIndices = new Map<Note, number>();
  private readonly houseShapes = new Map<string, ReturnType<typeof cottageShape>>();

  /** Explicit source-time border and outgoing region also make seeks reproducible. */
  setRegion(region: Scenery | null, transition?: { start: number; from: Scenery | null }): void {
    if (transition) this.landmarkTransition = transition;
    if (this.region === region) return;
    this.region = region;
    this.houseShapes.clear();
    this.landmarkTransition = transition ?? null;
    this.vegetation.setProfile(vegetationFor(region));
    this.treePalettes = vegetationPalettes(region);
  }

  constructor(private readonly level: LevelDefinition, private readonly options: SceneOptions,
    readonly flight = new FlightController(new MelodyMap(level.notes)),
    private readonly houseRegion?: (note: Note) => Scenery | null) {
    this.vegetation = new Vegetation(level.seed);
    level.notes.forEach((note, index) => this.noteIndices.set(note, index));
  }

  resize(width: number, height: number, viewport?: FlightViewport): void {
    this.houseShapes.clear();
    for (const flake of this.noteFlakes) {
      flake.drift.vx *= width / this.w; flake.drift.vy *= height / this.h;
    }
    this.w = width; this.h = height;
    this.projection = flightProjection(width, height, viewport);
    // At least 90 px between rapid melody notes on a desktop; mobile scales the world down.
    const minGap = this.level.notes.reduce((min, n, i, all) =>
      i ? Math.min(min, n.time - all[i - 1].time) : min, 0.5);
    this.units = Math.max(420, 88 / minGap) * Math.min(1, width / 1000) * this.projection.scaleX;
    this.scroll = routePosition(this.previousTime) * this.units;
    this.sky = new GradientSkyLayer(width, height);
    // Keep the moon subdued behind flight and notation, including on narrow screens.
    this.moon = new MoonLayer(width, height, { ...this.options.moon,
      radius: Math.min(38, height * 0.05, width * 0.075), center: { x: 0.14, y: 0.14 },
      bodyLight: "#81909b", bodyDark: "#617686",
      glowInner: "rgba(175, 195, 210, 0.14)", glowMid: "rgba(175, 195, 210, 0.045)",
      glowOuter: "rgba(175, 195, 210, 0)" });
    this.stars = new StarfieldLayer(width, height, { density: 0.00012, maxHeightFactor: 0.8 });
    this.clouds = new CloudsLayer(width, height, { ...this.options.clouds, seed: this.level.seed + 51 });
    if (this.santa) this.santa.resize(width, height);
    else this.santa = new SantaSleighLayer(width, height, { sparkleRate: 0 });
    this.spiritLowDetail = width * height < 600_000 || (typeof navigator !== "undefined" && navigator.hardwareConcurrency <= 4);
    this.santa.prepareSpiritEffects(this.spiritLowDetail);
    if (this.tinySanta) this.tinySanta.resize(width, height);
    else this.tinySanta = new SantaSleighLayer(width, height, { sparkleRate: 0 });
    const random = mulberry32(this.level.seed + 24);
    this.flakes = Array.from({ length: Math.min(600, Math.max(120, Math.floor(width * height / 2400))) }, () => ({
      x: random() * width, y: random() * height, size: 0.7 + random() * 1.5,
      depth: 0.18 + random() * 1.1, phase: random() * Math.PI * 2, vx: 0, vy: 0,
    }));
    this.updateSanta(0, 1);
  }

  reset(): void {
    this.gifts = []; this.bursts = []; this.scroll = 0; this.previousTime = 0;
    this.elapsed = 0; this.noteFlakes = [];
    this.playbackRate = 1;
    this.spiritCheer.reset(); this.santa.resetSpirit();
    this.landmarkTransition = null;
    this.travelLeg = null;
    this.santa.resetPlayerPath();
    this.santa.resetPlayerThrow();
    this.clouds.reset();
    for (const flake of this.flakes) { flake.vx = 0; flake.vy = 0; }
    this.updateSanta(0, 1);
  }

  update(dt: number, songTime: number, rate: number, active: boolean, multiplier = 1, reducedMotion = false, tierProgress = 0): void {
    const step = active ? dt : 0;
    this.playbackRate = rate;
    const previousBodies = this.santa.getPlayerSnowBodies();
    const previousSpiritSource = this.santa.getPlayerSpiritSource();
    this.elapsed += step;
    const distance = (routePosition(songTime) - routePosition(this.previousTime)) * this.units;
    this.previousTime = songTime;
    this.scroll = routePosition(songTime) * this.units;
    this.updateSanta(step, rate);
    this.santa.setSpiritMultiplier(multiplier, reducedMotion, tierProgress, step);
    this.spiritCheer.update(step, distance, this.santa.getPlayerSpiritSource(), previousSpiritSource,
      multiplier, this.w, this.h, !this.travelLeg && this.flight.phase === "airborne", this.spiritLowDetail || reducedMotion,
      this.santa.spiritCharge);
    this.stars.update(step);
    this.clouds.update(step);
    this.updateSnow(step, distance, previousBodies);
    for (const burst of this.bursts) { burst.age += step; burst.x -= distance; }
    this.bursts = this.bursts.filter((b) => b.age < 1.1);
    for (const gift of this.gifts) {
      if (!gift.released && songTime >= gift.startTime) {
        // Sample the extended throwing hand after the sleigh has moved into this frame.
        const origin = this.santa.getPlayerDropOrigin();
        gift.startX = origin.x / this.w; gift.startY = origin.y / this.h; gift.released = true;
      }
      if (!gift.landed && songTime >= gift.endTime) {
        gift.landed = true;
        const target = this.giftEnd(gift, songTime);
        this.bursts.push({ ...target, age: 0, good: this.isSuccess(gift.result), accent: gift.result.note?.kind === "accent" });
      }
    }
    this.gifts = this.gifts.filter((g) => songTime < g.endTime + 0.1);
    this.noteFlakes = this.noteFlakes.filter((flake) => flake.age < flake.lifetime && this.noteFlakePosition(flake).y < this.h + 20);
  }

  private updateSnow(dt: number, distance: number, previousBodies: SnowBody[]): void {
    if (dt <= 0) return;
    const wakes: SnowWake[] = this.santa.getPlayerSnowBodies().map((body, i) => {
      const previous = previousBodies[i] ?? body;
      return { ...body, previousX: previous.x, previousY: previous.y,
        vx: (distance + body.x - previous.x) / dt, vy: (body.y - previous.y) / dt };
    });
    // Sweep both the particles and the trailing team, so fast crossings cannot skip the wake.
    const steps = Math.ceil(dt * 120), step = dt / steps, scrollStep = distance / steps;
    for (let i = 0; i < steps; i++) {
      const blend = (i + 0.5) / steps, time = this.elapsed - dt + (i + 0.5) * step;
      const prepared = prepareSnowWakes(wakes, blend);
      for (const f of this.flakes) {
        const target = preparedSnowWakeVelocity(prepared, f.x - scrollStep * f.depth / 2, f.y, time);
        // Distant parallax snow receives a softer disturbance than nearby flakes.
        const depth = clamp(f.depth, 0.2, 1);
        const drift = driftSnow(f, { x: target.x * depth, y: target.y * depth }, step);
        f.x = mod(f.x - scrollStep * f.depth + Math.sin(time + f.phase) * 10 * step + drift.x, this.w);
        f.y = mod(f.y + (24 + f.depth * 28) * step + drift.y, this.h);
      }
      for (const f of this.noteFlakes) {
        const position = this.noteFlakePosition(f, this.scroll - distance + (i + 0.5) * scrollStep, f.age + step / 2);
        const drift = driftSnow(f.drift, preparedSnowWakeVelocity(prepared, position.x, position.y, time), step);
        f.offsetX += drift.x / this.w; f.offsetY += drift.y / this.h;
        f.age += step;
      }
    }
  }

  addDrop(result: Delivery): void {
    if (result.judgment === "miss") return;
    const startTime = this.santa.beginPlayerThrow(result.note?.kind === "accent");
    this.gifts.push({ result, startTime,
      endTime: Math.max(startTime + .2, (result.note?.time ?? result.time) + TUNING.flightTime),
      startX: 0, startY: 0, released: false, landed: false });
    if (result.note && this.isSuccess(result)) {
      const accent = result.note.kind === "accent";
      const random = mulberry32(this.level.seed + (this.noteIndices.get(result.note) ?? -1) * 997);
      const count = accent ? 56 : 22;
      // Collecting any voice clears the whole chord, so every drawn head gets a burst.
      for (const height of this.flight.melody.heights(result.note)) {
        for (let i = 0; i < count; i++) {
          const angle = i * Math.PI * 2 / count;
          const speed = (35 + random() * 95) * (accent ? 1.6 : 1);
          this.noteFlakes.push({ route: routePosition(result.note.time), height,
            vx: Math.cos(angle) * speed / this.w, vy: Math.max(-175, Math.sin(angle) * speed - 45) / this.h,
            size: (2 + random() * 2.5) * (accent ? 1.4 : 1), angle: random() * Math.PI, spin: (random() - 0.5) * 3,
            age: 0, lifetime: 1.8 + random() * 0.7,
            drift: { vx: 0, vy: 0 }, offsetX: 0, offsetY: 0 });
        }
      }
    }
  }

  get santaScale(): number { return flightLayout(this.w).scale; }
  get pixelsPerAltitude(): number { return this.projection.pixelsPerAltitude; }
  altitudeAt(y: number): number { return (y - this.projection.offsetY) / this.pixelsPerAltitude; }
  tempoAt(x: number): number { return pointerTempo((x - this.projection.left) / this.projection.scaleX, this.w); }
  private altitudeY(height: number): number { return this.projection.offsetY + height * this.pixelsPerAltitude; }
  private flightX(x: number): number { return this.projection.left + x * this.projection.scaleX; }
  private get cruiseX(): number { return this.flightX(flightLayout(this.w).cruise); }
  get dropLine(): number { return this.flightX(this.w * 0.23); }
  get receiverX(): number { return this.santaX + 200 * this.santaScale; }

  /** Moving the lead closes the gap to fixed world notes; it never pushes them away. */
  encounterTime(songTime: number): number {
    if (this.flight.phase !== "airborne") return songTime;
    const offset = this.flightX(leadPosition(this.flight.horizontal, this.w)) - this.cruiseX;
    return routeTime(routePosition(songTime) + offset / this.units);
  }

  private noteX(note: Note, time: number): number {
    return this.cruiseX + (routePosition(note.time) - routePosition(time)) * this.units;
  }
  private updateSanta(_dt: number, rate: number): void {
    const leg = journeyAt(this.level.journey, this.previousTime)
      ?? this.level.journey?.legs.find(candidate => candidate.kind === "return" && this.previousTime >= candidate.end) ?? null;
    if (leg !== this.travelLeg) {
      this.spiritCheer.reset();
      if (leg) this.travelOrigin = { x: this.santaX / this.w, y: this.santaY / this.h };
      else if (this.travelLeg) {
        this.flight.phase = "airborne"; this.flight.groundBlend = 0;
        this.flight.height = this.travelLeg.arrivalHeight; this.flight.horizontal = 0; this.flight.velocity = 0;
        this.santa.resetPlayerPath();
      }
      this.travelLeg = leg;
    }
    if (leg) {
      const frame = journeyFrame(leg, this.previousTime);
      this.setRegion(frame.destination ? leg.to : leg.from, frame.destination
        ? { start: leg.start + (leg.kind === "departure" ? 3 : 0) + 2.2, from: leg.from } : undefined);
      if (!frame.launch) { this.updateTravelSanta(leg, frame, rate); return; }
    }
    const launchOffset = this.flight.phase === "airborne" ? 0 : (1 - this.flight.takeoffProgress) * this.w * 0.055;
    const airborne = this.flight.phase === "airborne";
    const blend = this.flight.groundBlend;
    const groundY = this.h * .88;
    const takeoffTarget = airborne ? undefined : this.altitudeY(this.flight.melody.height(this.level.notes[0]));
    this.santaX = this.flightX(leadPosition(this.flight.horizontal, this.w)) - 200 * this.santaScale - launchOffset;
    this.santaY = takeoffTarget === undefined ? this.altitudeY(this.flight.height) :
      (groundY - PLAYER_RUNNER_CLEARANCE * this.santaScale) * blend + takeoffTarget * (1 - blend);
    this.velocityY = this.flight.velocity * (airborne ? this.pixelsPerAltitude : this.h);
    this.santa?.setPlayerPose(this.santaX, this.santaY, this.santaScale,
      { x: this.units * rate, y: this.velocityY }, this.elapsed, this.flight.groundBlend, this.previousTime,
      this.flight.phase === "takeoff"
        ? (routePosition(this.previousTime) * this.units + this.flight.takeoffProgress * this.w * .055) / this.santaScale : 0,
      takeoffTarget !== undefined ? { groundY,
        targetY: takeoffTarget,
        time: this.flight.phase === "grounded" ? 0 : this.previousTime } : undefined);
  }

  private updateTravelSanta(leg: JourneyLeg, frame: ReturnType<typeof journeyFrame>, rate: number): void {
    const scale = this.santaScale;
    const cruise = this.cruiseX - 200 * scale;
    const originX = leg.kind === "departure" ? cruise : this.travelOrigin.x * this.w;
    const originY = leg.kind === "departure" ? this.altitudeY(leg.arrivalHeight) : this.travelOrigin.y * this.h;
    let x = originX + frame.climb * this.w * .16;
    let y = originY + (-this.h * .32 - originY) * frame.climb;
    let ground = 0;
    let velocity = { x: this.units, y: -280 };
    if (frame.destination) {
      const startX = -230 * scale, startY = -this.h * .2;
      if (leg.kind === "return") {
        // A single glide that flattens out as the team approaches the snow.
        const remaining = 1 - frame.landing;
        const dx = cruise + this.w * .055 - startX;
        const dy = this.h * leg.arrivalHeight - PLAYER_RUNNER_CLEARANCE * scale - startY;
        x = startX + dx * (1 - remaining ** 2);
        y = startY + dy * (1 - remaining ** 3);
        ground = easeJourney((frame.landing - .7) / .3);
        const speed = rate / frame.approachDuration;
        velocity = { x: 2 * dx * remaining * speed, y: 3 * dy * remaining ** 2 * speed };
      } else {
        x = startX + (cruise - startX) * frame.entry;
        y = startY + (this.altitudeY(leg.arrivalHeight) - startY) * frame.entry;
        velocity.y = 120;
      }
    }
    this.santaX = x; this.santaY = y;
    this.santa.setPlayerPose(x, y, scale, velocity, this.elapsed, ground, this.previousTime);
    if (frame.flyby !== null) {
      const tinyScale = clamp(Math.min(this.w / 1280, this.h / 720) * .17, .12, .22);
      // The entire team crosses the moon near the middle of the distant shot.
      const tinyX = -250 * tinyScale + frame.flyby * (this.w + 500 * tinyScale);
      this.tinySanta.setPlayerPose(tinyX, this.h * .36, tinyScale, { x: 800, y: 0 },
        this.elapsed, 0, this.previousTime);
    }
  }

  draw(ctx: CanvasRenderingContext2D, session: GameSession, songTime: number, playing: boolean): void {
    if (this.travelLeg) { this.drawTravel(ctx, session, songTime); return; }
    const camera = { x: 0, y: 0 };
    if (this.region) {
      const sky = ctx.createLinearGradient(0, 0, 0, this.h);
      sky.addColorStop(0, nightSkyColor(this.region.sky)); sky.addColorStop(1, nightSkyColor(this.region.horizon));
      ctx.fillStyle = sky; ctx.fillRect(0, 0, this.w, this.h);
    } else this.sky.draw(ctx, camera);
    const starCamera = { x: this.scroll * .25, y: 0 };
    this.stars.draw(ctx, starCamera);
    this.moon.draw(ctx, camera);
    this.drawClouds(ctx);
    this.drawLandmarkBackground(ctx, songTime);
    this.drawLandscape(ctx);
    this.drawVillage(ctx);
    const nextTarget = this.nextTarget(session, songTime);
    for (const note of this.visibleNotes(songTime)) this.drawHouse(ctx, note, session, songTime, nextTarget);
    // Snow covers the foundations along the same profile used to place them.
    this.drawGround(ctx);
    const departure = this.level.journey ? 0 : departureOpacity(songTime);
    drawNorthPole(ctx, this.w, this.h, this.scroll, departure, true, this.elapsed);
    // Keep celestial details visible over the polar departure sky too.
    if (departure > 0) {
      ctx.save(); ctx.globalAlpha = departure;
      this.stars.draw(ctx, starCamera);
      this.moon.draw(ctx, camera);
      ctx.restore();
    }
    this.drawLaunch(ctx, songTime);
    this.drawFlakes(ctx, false);
    const inset = this.projection.scaleX < 1;
    if (inset) {
      ctx.save(); ctx.beginPath();
      ctx.rect(this.projection.left, 0, this.projection.right - this.projection.left, this.h);
      ctx.clip();
    }
    this.santa.drawPlayerCheer(ctx, this.spiritCheer);
    this.santa.draw(ctx, camera);
    this.drawTiming(ctx, session, songTime, playing);
    this.drawNoteFlakes(ctx);
    for (const gift of this.gifts) this.drawGift(ctx, gift, songTime);
    for (const burst of this.bursts) this.drawBurst(ctx, burst);
    if (inset) ctx.restore();
    this.drawFlakes(ctx, true);
  }

  private drawTravel(ctx: CanvasRenderingContext2D, session: GameSession, time: number): void {
    const leg = this.travelLeg!, frame = journeyFrame(leg, time), offset = frame.camera * this.h * 1.16;
    const polar = frame.destination ? leg.kind === "return" : leg.kind === "departure";
    const camera = { x: 0, y: 0 };
    const sky = ctx.createLinearGradient(0, 0, 0, this.h);
    const upperTop = nightSkyColor("#040b19"), upperBottom = nightSkyColor("#17384e");
    const top = mixSkyColor(nightSkyColor(polar ? "#071725" : this.region?.sky ?? "#040a17"), upperTop, frame.camera);
    const bottom = mixSkyColor(nightSkyColor(polar ? "#8ca8b0" : this.region?.horizon ?? "#0a233b"), upperBottom, frame.camera);
    const middle = polar ? mixSkyColor(nightSkyColor("#224656"), mixSkyColor(upperTop, upperBottom, .65), frame.camera)
      : mixSkyColor(top, bottom, .65);
    sky.addColorStop(0, top); sky.addColorStop(.65, middle); sky.addColorStop(1, bottom);
    ctx.fillStyle = sky; ctx.fillRect(0, 0, this.w, this.h);
    this.stars.draw(ctx, { x: this.scroll * .25, y: -offset });
    const radius = Math.min(38, this.h * .05, this.w * .075);
    const zoom = 1 + frame.camera * (Math.min(92, this.w * .16, this.h * .13) / radius - 1);
    const moonX = this.w * (.14 + .38 * frame.camera), moonY = this.h * (.14 + .22 * frame.camera);
    ctx.save(); ctx.translate(moonX - this.w * .14 * zoom, moonY - this.h * .14 * zoom); ctx.scale(zoom, zoom);
    this.moon.draw(ctx, camera); ctx.restore();
    // High clouds keep their place across the regional cut and lag behind the ground pan.
    const cloudOffset = offset * .32;
    ctx.save(); ctx.translate(0, cloudOffset);
    ctx.globalAlpha = (1 - frame.camera * .72) * (polar ? .55 + frame.camera * .45 : 1);
    this.clouds.draw(ctx, { x: this.scroll, y: 0 }, y => {
      const fraction = y + cloudOffset / this.h;
      return fraction <= .65 ? mixSkyColor(top, middle, fraction / .65)
        : mixSkyColor(middle, bottom, (fraction - .65) / .35);
    });
    ctx.restore();
    ctx.save(); ctx.translate(0, offset);
    if (polar) {
      const polarScroll = leg.kind === "departure" ? Math.min(this.scroll, routePosition(4.4) * this.units) : 0;
      drawNorthPole(ctx, this.w, this.h, polarScroll, 1, false, this.elapsed);
      if (frame.launch) this.drawLaunch(ctx, frame.local);
    } else {
      this.drawLandmarkBackground(ctx, time);
      this.drawLandscape(ctx); this.drawVillage(ctx);
      const nextTarget = this.nextTarget(session, time);
      for (const note of this.visibleNotes(time)) this.drawHouse(ctx, note, session, time, nextTarget);
      this.drawGround(ctx);
    }
    ctx.restore();
    if (frame.flyby !== null) this.tinySanta.drawPlayerSilhouette(ctx);
    else if (frame.launch || frame.t < 1.4 || frame.destination && frame.t >= 4.5) this.santa.draw(ctx, camera);
    if (polar && frame.camera < .1) {
      ctx.save(); ctx.globalAlpha = 1 - frame.camera * 10; this.drawFlakes(ctx, true); ctx.restore();
    }
  }

  private visibleNotes(time: number): readonly Note[] {
    return this.notesInView(time, -200, this.w + 200, this.dropLine, TUNING.flightTime).filter((n) => {
      const x = this.dropLine + (routePosition(n.time + TUNING.flightTime) - routePosition(time)) * this.units;
      return x > -200 && x < this.w + 200;
    });
  }
  /** Search projected positions directly, including the nonlinear ground run. */
  private noteBound(time: number, edge: number, origin: number, delay = 0, afterEdge = false): number {
    const notes = this.level.notes, scroll = routePosition(time);
    let low = 0, high = notes.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      const x = origin + (routePosition(notes[middle].time + delay) - scroll) * this.units;
      if (x < edge || afterEdge && x === edge) low = middle + 1; else high = middle;
    }
    return low;
  }
  private notesInView(time: number, left: number, right: number, origin: number, delay = 0): readonly Note[] {
    return this.level.notes.slice(this.noteBound(time, left, origin, delay), this.noteBound(time, right, origin, delay, true));
  }
  private nextTarget(session: GameSession, time: number): Note | null {
    const notes = session.level.notes, encounter = this.encounterTime(time);
    let low = 0, high = notes.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (notes[middle].time + session.difficulty.roof < encounter) low = middle + 1; else high = middle;
    }
    for (let i = low; i < notes.length; i++) if (!session.resolved.has(notes[i].id)) return notes[i];
    return null;
  }
  private cachedHouse(key: string, seed: number, scale: number, houses?: Parameters<typeof cottageShape>[2]) {
    let shape = this.houseShapes.get(key);
    if (shape) this.houseShapes.delete(key);
    else shape = cottageShape(seed, scale, houses);
    this.houseShapes.set(key, shape);
    if (this.houseShapes.size > 256) this.houseShapes.delete(this.houseShapes.keys().next().value!);
    return shape;
  }
  private house(note: Note, time: number) {
    const index = this.noteIndices.get(note) ?? -1;
    const region = this.houseRegion ? this.houseRegion(note) : this.region;
    const shape = this.cachedHouse(`note/${index}`, this.level.seed + index * 71, this.houseScale, region?.houses);
    const worldX = this.dropLine + routePosition(note.time + TUNING.flightTime) * this.units;
    const ground = cottageBase(worldX, shape, (x) => this.groundY(x));
    const x = worldX - routePosition(time) * this.units;
    return { ...shape, x, y: ground + shape.receiver.y, ground, index, snow: region?.snow ?? true };
  }

  private get houseScale(): number { return clamp(Math.min(this.w / 1280, this.h / 720), 0.55, 1.4); }

  private groundY(worldX: number): number {
    return this.h * 0.88 + Math.sin(worldX / 330) * 6 * (1 - this.flight.groundBlend);
  }

  private villageGroundY(worldX: number): number {
    return this.h * 0.81 + Math.sin(worldX / 420) * this.h * 0.008;
  }

  private drawVillage(ctx: CanvasRenderingContext2D): void {
    const offset = this.scroll * 0.24;
    const spacing = 132 * this.houseScale / (this.region?.density ?? 1);
    const start = Math.floor(offset / spacing) - 1;
    for (let i = start; i < start + Math.ceil(this.w / spacing) + 3; i++) {
      const random = mulberry32(this.level.seed + i * 91);
      if (random() < 0.18) continue;
      const worldX = i * spacing + random() * spacing * 0.3;
      const shape = this.cachedHouse(`village/${i}`, this.level.seed + i * 71, this.houseScale * 0.46, this.region?.houses);
      const ground = cottageBase(worldX, shape, (x) => this.villageGroundY(x));
      ctx.save(); ctx.translate(worldX - offset, ground);
      drawCottage(ctx, shape, i, false, false, true, this.region?.snow, this.elapsed); ctx.restore();
    }
    ctx.fillStyle = this.region?.ground ?? "#2c4858"; ctx.beginPath(); ctx.moveTo(0, this.h);
    for (let x = 0; x <= this.w + 4; x += 4) ctx.lineTo(x, this.villageGroundY(x + offset));
    ctx.lineTo(this.w, this.h); ctx.closePath(); ctx.fill();
  }

  private drawHouse(ctx: CanvasRenderingContext2D, note: Note, session: GameSession, time: number,
    nextTarget: Note | null = this.nextTarget(session, time)): void {
    const b = this.house(note, time);
    if (b.x < -120 || b.x > this.w + 120) return;
    const result = session.resolved.get(note.id);
    const delivered = result && this.isSuccess(result) && time >= Math.max(result.time + 0.2, note.time + TUNING.flightTime);
    const active = nextTarget?.id === note.id;
    ctx.save();
    ctx.save(); ctx.translate(b.x, b.ground);
    drawCottage(ctx, b, b.index, !!delivered, active, false, b.snow, this.elapsed); ctx.restore();
    if (active && !result) {
      const pulse = Math.max(0, 1 - Math.abs(note.time - this.encounterTime(time)) / 0.5);
      ctx.strokeStyle = `rgba(244,214,155,${0.3 + pulse * 0.6})`; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(b.x, b.y - 9, 14 + pulse * 6, 5 + pulse * 2, 0, 0, Math.PI * 2); ctx.stroke();
    }
    if (delivered) {
      ctx.fillStyle = "#a5e5c4"; ctx.font = "14px sans-serif"; ctx.textAlign = "center";
      ctx.fillText("✓", b.x, b.y - 13);
    }
    ctx.restore();
  }

  private drawClouds(ctx: CanvasRenderingContext2D): void {
    const region = this.region;
    const top = region ? nightSkyColor(region.sky) : "";
    const bottom = region ? nightSkyColor(region.horizon) : "";
    this.clouds.draw(ctx, { x: this.scroll, y: 0 }, y =>
      region ? mixSkyColor(top, bottom, y) : this.sky.colorAt(y));
  }

  private drawLandmarkBackground(ctx: CanvasRenderingContext2D, songTime: number): void {
    const transition = this.landmarkTransition;
    const t = transition ? clamp(songTime - transition.start, 0, 1) : 1;
    const blend = t * t * (3 - 2 * t);
    const draw = (region: Scenery | null, opacity: number) => {
      if (region) drawLandmarks(ctx, region.landmarks, this.w, this.h, this.scroll,
        region.sky, region.horizon, opacity);
    };
    if (transition) draw(transition.from, 1 - blend);
    draw(this.region, blend);
  }

  private drawLandscape(ctx: CanvasRenderingContext2D): void {
    for (let layer = 0; layer < 3; layer++) {
      // All tree bands sit behind the village, which scrolls at 0.24x.
      const parallax = TREE_PARALLAX[layer];
      ctx.fillStyle = this.region?.hills[layer] ?? ["#102b41", "#15364a", "#17434e"][layer];
      ctx.beginPath(); ctx.moveTo(0, this.h);
      for (let x = 0; x <= this.w + 20; x += 20) {
        const wx = x + this.scroll * parallax;
        ctx.lineTo(x, this.landscapeGroundY(wx, layer));
      }
      ctx.lineTo(this.w, this.h); ctx.closePath(); ctx.fill();
      const offset = this.scroll * parallax;
      const scale = this.houseScale;
      for (const tree of this.vegetation.visibleTrees(layer, (offset - 60 * scale) / scale, (offset + this.w + 60 * scale) / scale)) {
        const x = tree.worldX * scale - offset;
        // Match the rendered hill polygon, including its interpolation on steep slopes.
        const left = Math.floor(x / 20) * 20, t = (x - left) / 20;
        const y = this.landscapeGroundY(left + offset, layer) * (1 - t)
          + this.landscapeGroundY(left + 20 + offset, layer) * t + .4 * scale;
        this.tree(ctx, x, y, tree);
      }
    }
  }

  private landscapeGroundY(worldX: number, layer: number): number {
    return this.h * (.63 + layer * .055) +
      (Math.sin(worldX / (210 - layer * 30)) * 22 + Math.sin(worldX / 97) * 9) * (this.region?.relief ?? 1);
  }

  private tree(ctx: CanvasRenderingContext2D, x: number, y: number, tree: VegetationTree): void {
    drawVegetationTree(ctx, tree, x, y, this.houseScale, this.treePalettes[tree.layer], this.region?.snow ?? true);
  }

  private drawGround(ctx: CanvasRenderingContext2D): void {
    const gradient = ctx.createLinearGradient(0, this.h * 0.86, 0, this.h);
    gradient.addColorStop(0, this.region?.ground ?? "#45616d"); gradient.addColorStop(1, this.region?.sky ?? "#213945");
    ctx.fillStyle = gradient; ctx.beginPath(); ctx.moveTo(0, this.h);
    for (let x = 0; x <= this.w + 20; x += 4) {
      ctx.lineTo(x, this.groundY(x + this.scroll));
    }
    ctx.lineTo(this.w, this.h); ctx.closePath(); ctx.fill();
  }

  /** Preview the nearest unseen group using real seconds until its first pixels enter. */
  private upcomingNote(session: GameSession, time: number) {
    const edge = this.projection.right + 14;
    const notes = this.level.notes;
    const start = this.noteBound(time, edge, this.cruiseX, 0, true);
    let note: Note | undefined;
    for (let i = start; i < notes.length; i++) if (!session.resolved.has(notes[i].id)) { note = notes[i]; break; }
    if (!note) return null;
    const entryTime = routeTime(routePosition(note.time) - (edge - this.cruiseX) / this.units);
    const seconds = (entryTime - time) / this.playbackRate;
    if (seconds >= session.difficulty.notePreviewSeconds) return null;
    const approach = clamp(1 - seconds / session.difficulty.notePreviewSeconds, 0, 1);
    // Reveal only a broad altitude band for the lead pitch, never precise chord targets.
    const height = (Math.floor(this.flight.melody.height(note) / .08) + .5) * .08;
    return { note, height, seconds,
      brightness: approach * approach * approach * session.difficulty.notePreviewOpacity };
  }

  private drawUpcomingNote(ctx: CanvasRenderingContext2D, session: GameSession, time: number): void {
    const preview = this.upcomingNote(session, time);
    if (!preview) return;
    const { height, brightness } = preview;
    ctx.save(); ctx.globalAlpha = brightness;
    ctx.translate(this.projection.right, this.altitudeY(height)); ctx.scale(22, Math.max(18, this.pixelsPerAltitude * .045));
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    glow.addColorStop(0, "#b6c8c2"); glow.addColorStop(1, "#b6c8c200");
    ctx.fillStyle = glow; ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }

  private drawTiming(ctx: CanvasRenderingContext2D, session: GameSession, time: number, playing: boolean): void {
    if (!playing) return;
    const melody = this.flight.melody;
    const staves = this.level.fixedNotation ? melody.staves : currentStaves(melody.notationNotes(), time);
    const { left, right } = this.projection;
    // Notes and cottages use the same world projection, independent of the lead.
    // A failed judgment does not remove its note: it keeps travelling offscreen.
    const visible = this.notesInView(time, left - 40, right + 40, this.cruiseX).filter((n) => {
      const result = session.resolved.get(n.id);
      const x = this.noteX(n, time);
      return !(result && this.isSuccess(result)) && x >= left - 40 && x <= right + 40;
    });
    ctx.save();
    const fade = ctx.createLinearGradient(left, 0, right, 0);
    fade.addColorStop(0, "#b6ccc500"); fade.addColorStop(0.35, "#b6ccc52a"); fade.addColorStop(1, "#b6ccc510");
    ctx.strokeStyle = fade; ctx.lineWidth = 1;
    for (const staff of staves) {
      for (const step of staffLines(staff)) {
        const y = this.altitudeY(melody.heightForStep(step));
        ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke();
      }
      const top = this.altitudeY(melody.heightForStep(staff.top));
      const bottom = this.altitudeY(melody.heightForStep(staff.bottom));
      ctx.save(); ctx.fillStyle = "#d4e5db99"; ctx.textAlign = "left";
      const clefSize = Math.min(60, this.w * .12, Math.max(28, (bottom - top) * .95));
      const reference = staff.clef === "treble" ? 32 + staff.octave * 7 : 24;
      ctx.font = `${clefSize}px 'Cambria Math', 'Segoe UI Symbol', serif`;
      ctx.fillText(staff.clef === "treble" ? "𝄞" : "𝄢", left + 14,
        this.altitudeY(melody.heightForStep(reference)) + clefSize * (staff.clef === "treble" ? .18 : .5));
      ctx.font = "10px 'Segoe UI', sans-serif";
      ctx.fillText(`${staff.clef === "treble" ? "Treble" : "Bass"}${staff.octave ? staff.octave === 1 ? " · 8va" : ` · ${staff.octave * 7 + 1}ma` : ""}`, left + 14, top - 10);
      ctx.restore();
    }
    ctx.strokeStyle = "#d6dabb30"; ctx.setLineDash([2, 7]); ctx.beginPath();
    let started = false;
    for (const note of visible) {
      const x = this.noteX(note, time);
      const y = this.altitudeY(melody.height(note));
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    }
    ctx.stroke(); ctx.setLineDash([]);
    for (const note of visible) {
      const x = this.noteX(note, time);
      if (x > right + 30) continue;
      const accent = note.kind === "accent";
      const result = session.resolved.get(note.id);
      const pulse = (!result || result.judgment === "miss") && Math.abs(note.time - this.encounterTime(time)) <= session.difficulty.good;
      const heights = melody.heights(note).map(height => this.altitudeY(height));
      if (heights.length > 1) {
        ctx.save(); ctx.strokeStyle = accent ? "#f6cd8577" : "#cbdcca77"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(x + 11, Math.min(...heights)); ctx.lineTo(x + 11, Math.max(...heights)); ctx.stroke();
        ctx.restore();
      }
      for (const pitch of notePitches(note)) {
        const projection = melody.forNote(note);
        const y = this.altitudeY(projection.heightForStep(pitchStep(pitch)));
        ctx.save();
        ctx.fillStyle = accent ? "#f6cd85" : "#e6eedc";
        ctx.strokeStyle = accent ? "#f6cd85" : "#cbdcca";
        ctx.lineWidth = 1.5;
        const writtenStep = pitchStep(pitch);
        for (const ledger of ledgerLines(writtenStep, staves)) {
          const ledgerY = this.altitudeY(projection.heightForStep(ledger));
          ctx.beginPath(); ctx.moveTo(x - 13, ledgerY); ctx.lineTo(x + 13, ledgerY); ctx.stroke();
        }
        ctx.shadowColor = accent ? "#f4c477" : "#c7ebdd";
        ctx.shadowBlur = pulse ? 18 : accent ? 8 : 3;
        ctx.beginPath(); ctx.ellipse(x, y, accent ? 9 : 7, accent ? 6 : 4.8, -0.35, 0, Math.PI * 2);
        const duration = note.voices?.find(voice => voice.pitch === pitch)?.duration;
        const beats = duration === undefined ? 0.5 : duration * (note.bpm ?? this.level.bpm) / 60;
        if (accent || beats >= 2) ctx.stroke(); else ctx.fill();
        ctx.shadowBlur = 0;
        if (beats < 4) {
          ctx.beginPath(); ctx.moveTo(x + 6, y - 2); ctx.lineTo(x + 6, y - 28); ctx.stroke();
          if (beats < 1) {
            ctx.beginPath(); ctx.moveTo(x + 6, y - 28); ctx.quadraticCurveTo(x + 20, y - 22, x + 12, y - 15); ctx.stroke();
          }
        }
        if (pitch.includes("b") || pitch.includes("#")) {
          ctx.font = "15px Georgia, serif"; ctx.textAlign = "right";
          ctx.fillText(pitch.includes("b") ? "♭" : "♯", x - 10, y + 4);
        }
        if (accent) {
          ctx.beginPath(); ctx.arc(x, y, pulse ? 21 : 17, 0, Math.PI * 2); ctx.stroke();
          if (pitch === note.pitch) {
            ctx.fillStyle = "#102332e8"; ctx.fillRect(x - 24, y + 25, 48, 17);
            ctx.strokeStyle = "#e8ca9177"; ctx.strokeRect(x - 24, y + 25, 48, 17);
            ctx.font = "9px 'Segoe UI', sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "#f6d598";
            ctx.fillText(`${TUNING.goldBonus}×`, x, y + 37);
          }
        }
        ctx.restore();
      }
    }
    const receiverY = this.altitudeY(this.flight.height);
    ctx.strokeStyle = "#f5dbab99"; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.ellipse(this.receiverX, receiverY, 16, this.pixelsPerAltitude * session.difficulty.goodHeight, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = "#f5dbab33";
    ctx.beginPath(); ctx.ellipse(this.receiverX, receiverY, 10, this.pixelsPerAltitude * session.difficulty.perfectHeight, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    this.drawUpcomingNote(ctx, session, time);
  }

  private noteFlakePosition(flake: NoteFlake, scroll = this.scroll, age = flake.age): { x: number; y: number } {
    return {
      x: this.cruiseX + flake.route * this.units - scroll +
        (flake.vx * age + flake.offsetX) * this.w + Math.sin(age * 4 + flake.angle) * age * 6,
      y: this.altitudeY(flake.height) + (flake.vy * age + flake.offsetY) * this.h + 180 * age * age,
    };
  }

  private drawNoteFlakes(ctx: CanvasRenderingContext2D): void {
    ctx.save(); ctx.strokeStyle = "#f0fbff"; ctx.lineWidth = 1.2; ctx.lineCap = "round";
    for (const flake of this.noteFlakes) {
      const { x, y } = this.noteFlakePosition(flake);
      if (x < -15 || x > this.w + 15) continue;
      ctx.save(); ctx.translate(x, y); ctx.rotate(flake.angle + flake.spin * flake.age);
      ctx.globalAlpha = Math.min(1, (flake.lifetime - flake.age) / 0.6);
      ctx.beginPath();
      for (let arm = 0; arm < 3; arm++) {
        const angle = arm * Math.PI / 3;
        const dx = Math.cos(angle) * flake.size, dy = Math.sin(angle) * flake.size;
        ctx.moveTo(-dx, -dy); ctx.lineTo(dx, dy);
      }
      ctx.stroke(); ctx.restore();
    }
    ctx.restore();
  }

  private drawLaunch(ctx: CanvasRenderingContext2D, time: number): void {
    if (this.flight.phase === "airborne") return;
    const y = this.h * 0.88;
    ctx.save();
    ctx.strokeStyle = "#cee5df66"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(this.santaX - 60, y); ctx.lineTo(this.santaX + 230 * this.santaScale, y); ctx.stroke();
    if (time > 0) {
      ctx.fillStyle = "#e0ece5";
      for (let i = 0; i < 28; i++) {
        const age = mod(time * 1.6 + i * 0.137, 1);
        ctx.globalAlpha = (1 - age) * this.flight.groundBlend * 0.65;
        const x = this.santaX + (i % 6) * 36 * this.santaScale - age * 90;
        ctx.beginPath(); ctx.arc(x, y - Math.sin(age * Math.PI) * (8 + i % 4 * 5), 1 + i % 3, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }

  private isSuccess(result: Delivery): boolean { return result.judgment === "perfect" || result.judgment === "good"; }
  private giftEnd(gift: Gift, time: number): { x: number; y: number } {
    if (gift.result.note) {
      const b = this.house(gift.result.note, time);
      return { x: b.x + (gift.result.judgment === "roof" ? b.width * 0.35 : 0),
        y: this.isSuccess(gift.result) ? b.y + 3 : b.y + 23 };
    }
    return { x: gift.startX * this.w - (time - gift.startTime) * this.units * 0.5, y: this.h * 0.9 };
  }

  private drawGift(ctx: CanvasRenderingContext2D, gift: Gift, time: number): void {
    if (!gift.released || time < gift.startTime) return;
    const p = clamp((time - gift.startTime) / (gift.endTime - gift.startTime), 0, 1);
    if (p >= 1) return;
    const end = this.giftEnd(gift, time);
    const x = gift.startX * this.w * (1 - p) + end.x * p;
    const y = gift.startY * this.h * (1 - p) + end.y * p - Math.sin(p * Math.PI) * 35;
    ctx.save(); ctx.translate(x, y); ctx.rotate(p * Math.PI * 2);
    const accent = gift.result.note?.kind === "accent";
    const size = (accent ? 13 : 10) * this.santaScale;
    ctx.shadowColor = "#f4d38c"; ctx.shadowBlur = accent ? 22 : 14;
    ctx.fillStyle = this.isSuccess(gift.result) ? "#a64f51" : "#887268";
    ctx.fillRect(-size / 2, -size / 2, size, size);
    ctx.shadowBlur = 0; ctx.fillStyle = "#f2d199";
    ctx.fillRect(-1, -size / 2, 2, size); ctx.fillRect(-size / 2, -1, size, 2);
    ctx.restore();
  }

  private drawBurst(ctx: CanvasRenderingContext2D, burst: Burst): void {
    ctx.save(); ctx.globalAlpha = 1 - burst.age / 1.1;
    ctx.fillStyle = burst.good ? "#f8d795" : "#c4d4dc";
    const count = burst.accent && burst.good ? 20 : 12;
    for (let i = 0; i < count; i++) {
      const angle = i * Math.PI * 2 / count;
      const r = burst.age * (25 + (i % 3) * 16);
      ctx.beginPath(); ctx.arc(burst.x + Math.cos(angle) * r, burst.y + Math.sin(angle) * r - burst.age * 30,
        burst.good ? 1.5 : 2.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  private drawFlakes(ctx: CanvasRenderingContext2D, front: boolean): void {
    const opacity = this.region && !this.region.snow ? departureOpacity(this.previousTime) : 1;
    if (opacity <= 0) return;
    ctx.save(); ctx.fillStyle = "#e8f1ef";
    for (const f of this.flakes) {
      if ((f.depth > 0.85) !== front) continue;
      ctx.globalAlpha = (front ? 0.65 : 0.25) * opacity;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.size * f.depth, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
}
