const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));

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
