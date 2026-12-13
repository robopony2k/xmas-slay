import { TUNING } from "./types";

const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));

export type FlightViewport = { left: number; right: number; top: number; bottom: number };

/** Map the rules' normalized coordinates into the visible flight area. */
export function flightProjection(width: number, height: number, viewport?: FlightViewport) {
  const left = viewport ? clamp(viewport.left, 0, width - 1) : 0;
  const right = viewport ? clamp(viewport.right, left + 1, width) : width;
  const availableHeight = viewport ? viewport.bottom - viewport.top : 0;
  const span = Math.min(availableHeight, height * .55);
  const pixelsPerAltitude = span > 0 ? span / (TUNING.flightBottom - TUNING.flightTop) : height;
  const offsetY = viewport && span > 0
    ? viewport.top + (availableHeight - span) / 2 - TUNING.flightTop * pixelsPerAltitude
    : 0;
  return { left, right, scaleX: (right - left) / width, offsetY, pixelsPerAltitude };
}

export function touchTempo(deltaX: number): number {
  const deadZone = 12;
  const limit = deltaX < 0 ? 44 : 68;
  return Math.sign(deltaX) * clamp((Math.abs(deltaX) - deadZone) / (limit - deadZone), 0, 1);
}

/** Keep the lead and halo visible; the trailing sleigh may leave the left edge. */
export function flightLayout(width: number) {
  const scale = clamp(width / 1050, 0.65, 1.3);
  const max = width - Math.min(70, width * 0.1);
  const min = Math.min(max, Math.max(24, 28 * scale));
  const cruise = clamp(width * 0.23 + 200 * scale, min, max);
  return { scale, min, max, cruise };
}

export function pointerTempo(x: number, width: number): number {
  const { min, max, cruise } = flightLayout(width);
  const span = x < cruise ? cruise - min : max - cruise;
  return span > 0 ? clamp((x - cruise) / span, -1, 1) : 0;
}

export function leadPosition(axis: number, width: number): number {
  const { min, max, cruise } = flightLayout(width);
  return cruise + clamp(axis, -1, 1) * (axis < 0 ? cruise - min : max - cruise);
}
