export type SnowBody = { x: number; y: number; radius: number };
export type SnowWake = SnowBody & { previousX: number; previousY: number; vx: number; vy: number };
export type PreparedSnowWake = { x: number; y: number; radius: number; dirX: number; dirY: number;
  length: number; strength: number; minX: number; maxX: number; minY: number; maxY: number };

/** Prepare each swept body once per substep, shared by every snow particle. */
export function prepareSnowWakes(wakes: readonly SnowWake[], blend: number): PreparedSnowWake[] {
  const result: PreparedSnowWake[] = [];
  for (const body of wakes) {
    const speed = Math.hypot(body.vx, body.vy);
    if (speed < 1) continue;
    const dirX = body.vx / speed, dirY = body.vy / speed, radius = body.radius;
    const x = body.previousX + (body.x - body.previousX) * blend;
    const y = body.previousY + (body.y - body.previousY) * blend;
    const length = radius * 5 + Math.min(140, speed * .18);
    const width = 2 * (radius * 1.4 + length * .18), front = radius * 1.8;
    result.push({ x, y, radius, dirX, dirY, length, strength: Math.min(420, speed * .65),
      minX: x + Math.min(-length * dirX, front * dirX) - Math.abs(dirY) * width,
      maxX: x + Math.max(-length * dirX, front * dirX) + Math.abs(dirY) * width,
      minY: y + Math.min(-length * dirY, front * dirY) - Math.abs(dirX) * width,
      maxY: y + Math.max(-length * dirY, front * dirY) + Math.abs(dirX) * width });
  }
  return result;
}

/** Air displaced at the nose, then entrained in a widening, curling slipstream. */
export function snowWakeVelocity(wakes: readonly SnowWake[], x: number, y: number, time: number, blend: number) {
  return preparedSnowWakeVelocity(prepareSnowWakes(wakes, blend), x, y, time);
}
export function preparedSnowWakeVelocity(wakes: readonly PreparedSnowWake[], x: number, y: number, time: number) {
  let vx = 0, vy = 0;
  for (const body of wakes) {
    if (x < body.minX || x > body.maxX || y < body.minY || y > body.maxY) continue;
    const dx = x - body.x, dy = y - body.y;
    const { dirX, dirY } = body;
    const along = dx * dirX + dy * dirY;
    const across = -dx * dirY + dy * dirX;
    const radius = body.radius;
    const behind = Math.max(0, -along);
    const length = body.length;
    if (along > radius * 1.8 || behind > length) continue;
    const width = radius * 1.4 + behind * 0.18;
    if (Math.abs(across) > width * 2) continue;
    const side = across / Math.hypot(across, radius * 0.25);
    const nose = Math.max(0, 1 - Math.hypot(along / (radius * 1.8), across / (radius * 1.8)));
    const tail = Math.min(1, behind / radius) * (1 - behind / length) ** 2 * Math.exp(-((across / width) ** 2));
    const strength = body.strength;
    const curl = Math.sin(behind / radius * 1.8 - time * 8);
    const forward = strength * (nose * 0.35 + tail * 0.32);
    const outward = strength * (side * nose * 0.9 + tail * (side * 0.12 + curl * 0.28));
    vx += dirX * forward - dirY * outward;
    vy += dirY * forward + dirX * outward;
  }
  const limit = Math.max(1, Math.hypot(vx, vy) / 500);
  return { x: vx / limit, y: vy / limit };
}

/** Exact damped integration lets disturbed flakes coast after leaving the wake. */
export function driftSnow(velocity: { vx: number; vy: number }, target: { x: number; y: number }, dt: number) {
  const decay = Math.exp(-dt * 3.5);
  const coast = (1 - decay) / 3.5;
  const x = target.x * dt + (velocity.vx - target.x) * coast;
  const y = target.y * dt + (velocity.vy - target.y) * coast;
  velocity.vx = target.x + (velocity.vx - target.x) * decay;
  velocity.vy = target.y + (velocity.vy - target.y) * decay;
  return { x, y };
}
