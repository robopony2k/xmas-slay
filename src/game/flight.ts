import { TUNING } from "./types";
import type { MelodyMap } from "./melody";

const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
const smooth = (n: number) => n * n * (3 - 2 * n);

/** The pull travels back through the team; the runners leave the snow last. */
export function takeoffLift(time: number, delay = 0): number {
  const start = .45 + delay, end = TUNING.takeoffDuration - .55 + delay * .55 / .75;
  return smooth(clamp((time - start) / (end - start), 0, 1));
}

/** Ground acceleration is also song-time based, including for scenery and houses. */
export function routePosition(time: number): number {
  time = Math.max(0, time);
  return time < TUNING.takeoffDuration ? time * time / (2 * TUNING.takeoffDuration) : time - TUNING.takeoffDuration / 2;
}

export function routeTime(position: number): number {
  position = Math.max(0, position);
  return position < TUNING.takeoffDuration / 2
    ? Math.sqrt(2 * TUNING.takeoffDuration * position)
    : position + TUNING.takeoffDuration / 2;
}

export class FlightController {
  phase: "grounded" | "takeoff" | "airborne" = "grounded";
  height = 0.88;
  velocity = 0;
  horizontal = 0;
  groundBlend = 1;
  takeoffProgress = 0;
  private altitudeTarget: number | null = null;
  private keyboardSteering = false;
  constructor(readonly melody: MelodyMap) {}

  reset(): void {
    this.phase = "grounded"; this.height = 0.88; this.velocity = 0;
    this.horizontal = 0; this.groundBlend = 1; this.takeoffProgress = 0;
    this.altitudeTarget = null; this.keyboardSteering = false;
  }
  begin(): void { if (this.phase === "grounded") this.phase = "takeoff"; }

  update(dt: number, songTime: number, horizontal: number, vertical: number, active: boolean,
    pointerHeight: number | null = null): void {
    if (!active || this.phase === "grounded") return;
    if (this.phase === "takeoff") {
      this.takeoffProgress = clamp(songTime / TUNING.takeoffDuration, 0, 1);
      const climb = takeoffLift(songTime);
      const previous = this.height;
      this.height = 0.88 + (this.melody.height(this.melody.notes[0]) - 0.88) * climb;
      this.velocity = dt > 0 ? (this.height - previous) / dt : 0;
      this.groundBlend = 1 - climb;
      if (songTime >= TUNING.takeoffDuration) {
        this.phase = "airborne"; this.velocity = 0; this.groundBlend = 0;
      }
      return;
    }
    if (vertical !== 0) {
      this.keyboardSteering = true; this.altitudeTarget = null;
      // Exact integration of a damped velocity while a direction is held.
      const target = clamp(vertical, -1, 1) * TUNING.verticalSpeed;
      const decay = Math.exp(-dt / TUNING.verticalResponse);
      this.height += target * dt + (this.velocity - target) * TUNING.verticalResponse * (1 - decay);
      this.velocity = target + (this.velocity - target) * decay;
    } else {
      if (pointerHeight !== null && Number.isFinite(pointerHeight)) {
        this.altitudeTarget = clamp(pointerHeight, TUNING.flightTop, TUNING.flightBottom);
      } else if (this.keyboardSteering || this.altitudeTarget === null) {
        // Release brakes the drift and latches a lane, independent of upcoming notes.
        this.altitudeTarget = this.melody.nearestLane(this.height);
      }
      this.keyboardSteering = false;
      const previous = this.height;
      // Stop exactly on the target; large pointer jumps still take flight time.
      const distance = this.altitudeTarget! - this.height;
      this.height += clamp(distance, -TUNING.verticalSpeed * dt, TUNING.verticalSpeed * dt);
      this.velocity = dt > 0 ? (this.height - previous) / dt : 0;
    }
    const bounded = clamp(this.height, TUNING.flightTop - 0.04, TUNING.flightBottom + 0.04);
    if (bounded !== this.height) this.velocity = 0;
    this.height = bounded;
    this.horizontal += (horizontal - this.horizontal) * (1 - Math.exp(-dt * 5));
  }
}
