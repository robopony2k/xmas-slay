/** Small, layered storybook illustrations. All geometry is in team-local units. */
export type TeamPalette = {
  sleigh: string; sleighTrim: string; runner: string; santa: string; beard: string;
  bag: string; reindeer: string; antler: string; harness: string; nose: string;
  shade: string; light: string; cream: string; hoof: string; skin: string; rim: string;
};

type Point = { x: number; y: number };
export type DeerGait = { bob: number; pitch: number; feet: Point[]; ear: number };
export type SantaArm = { elbow: Point; hand: Point; holding: boolean };
export const THROW_RELEASE_DELAY = .14;
const REST_ARM: SantaArm = { elbow: { x: 7, y: -6 }, hand: { x: 12.7, y: -8.6 }, holding: false };

/** Reach into the sack, wind up, release, follow through and return to the reins. */
export function santaThrowArm(age: number, from: SantaArm = REST_ARM): SantaArm {
  if (age < 0 || age >= .48) return REST_ARM;
  const keys = [
    { time: 0, elbow: from.elbow, hand: from.hand },
    { time: .06, elbow: { x: -6, y: -13 }, hand: { x: -11, y: -14 } },
    { time: .095, elbow: { x: -7, y: -18 }, hand: { x: -5, y: -25 } },
    { time: THROW_RELEASE_DELAY, elbow: { x: 10, y: -24 }, hand: { x: 17, y: -23 } },
    { time: .23, elbow: { x: 10, y: -10 }, hand: { x: 20, y: -13 } },
    { time: .48, elbow: REST_ARM.elbow, hand: REST_ARM.hand },
  ];
  const i = keys.findIndex((key, index) => index < keys.length - 1 && age < keys[index + 1].time);
  const a = keys[i], b = keys[i + 1];
  const t = (1 - Math.cos((age - a.time) / (b.time - a.time) * Math.PI)) / 2;
  const mix = (a: Point, b: Point): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  return { elbow: mix(a.elbow, b.elbow), hand: mix(a.hand, b.hand), holding: age >= .05 && age < THROW_RELEASE_DELAY };
}

/** Same seated-body transform as the arm illustration. */
export function santaHandPoint(lean: number, hand: Point): Point {
  return { x: -3 + Math.cos(lean) * hand.x - Math.sin(lean) * hand.y,
    y: -14 + Math.sin(lean) * hand.x + Math.cos(lean) * hand.y };
}

// Reach, gather, extend, recover. Feet interpolate; bone lengths stay constant.
const FRONT = [[13, 11], [3, 6], [-3, 14], [7, 7], [13, 11]];
const HIND = [[-17, 11], [-5, 7], [1, 13], [-10, 6], [-17, 11]];
function foot(keys: number[][], cycle: number, hip: number, airborne: number, ground: Point): Point {
  const t = ((cycle % 1) + 1) % 1 * 4;
  const i = Math.floor(t), blend = (1 - Math.cos((t - i) * Math.PI)) / 2;
  return {
    x: ground.x + (keys[i][0] + (keys[i + 1][0] - keys[i][0]) * blend - ground.x) * airborne,
    y: ground.y + (keys[i][1] + (keys[i + 1][1] - keys[i][1]) * blend - ground.y) * airborne,
  };
}

export function deerGait(time: number, phase: number, airborne: number, groundDistance = 0): DeerGait {
  const cycle = time * 6.2 / (Math.PI * 2) + phase;
  const groundFoot = (hip: number, offset: number): Point => {
    // During stance the hoof travels backwards exactly as far as the snow does.
    const t = ((groundDistance / (18 / .62) + phase + offset) % 1 + 1) % 1;
    const swing = (t - .62) / .38;
    const x = t < .62 ? 9 - 18 * t / .62 : -9 + 18 * (1 - Math.cos(swing * Math.PI)) / 2;
    const lift = t < .62 ? 0 : Math.sin(swing * Math.PI) * 5;
    const weight = Math.min(1, groundDistance / 3);
    return { x: hip + x * weight, y: 16 - lift * weight };
  };
  return {
    bob: -Math.pow((1 + Math.cos(cycle * Math.PI * 2)) / 2, 2) * 1.7 * airborne,
    pitch: Math.sin(cycle * Math.PI * 2) * .035 * airborne,
    feet: [foot(FRONT, cycle + .13, 5, airborne, groundFoot(5, .13)),
      foot(HIND, cycle + .13, -7, airborne, groundFoot(-7, .43)),
      foot(FRONT, cycle, 5, airborne, groundFoot(5, 0)),
      foot(HIND, cycle, -7, airborne, groundFoot(-7, .3))],
    ear: Math.sin(time * 1.7 + phase * 7) * .08 * airborne,
  };
}

/** Two-bone IK keeps the gallop articulated, including during takeoff blending. */
export function deerLeg(hipX: number, target: Point): { hip: Point; knee: Point; hoof: Point } {
  const hip = { x: hipX, y: 2 }, upper = 8, lower = 9;
  const dx = target.x - hip.x, dy = target.y - hip.y;
  const distance = Math.min(upper + lower - .001, Math.max(1.001, Math.hypot(dx, dy)));
  const ux = dx / (Math.hypot(dx, dy) || 1), uy = dy / (Math.hypot(dx, dy) || 1);
  const along = (upper * upper - lower * lower + distance * distance) / (2 * distance);
  const side = Math.sqrt(Math.max(0, upper * upper - along * along));
  return { hip, knee: { x: hip.x + along * ux - side * uy, y: hip.y + along * uy + side * ux },
    hoof: { x: hip.x + ux * distance, y: hip.y + uy * distance } };
}

function ellipse(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, rx: number, ry: number, angle = 0): void {
  ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2); ctx.fill();
}
function line(ctx: CanvasRenderingContext2D, color: string, width: number, points: number[]): void {
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.stroke();
}

export function drawDeerArt(ctx: CanvasRenderingContext2D, p: TeamPalette, gait: DeerGait, lead: boolean): void {
  const leg = (index: number, far: boolean) => {
    // The visible front joint is the carpus (wrist), which folds back under
    // the chest. The hind hock also points back; the stifle sits in the haunch.
    const front = index % 2 === 0, pose = deerLeg(front ? 5 : -7, gait.feet[index]);
    line(ctx, far ? p.shade : p.reindeer, far ? 1.8 : 2.2,
      [pose.hip.x, pose.hip.y, pose.knee.x, pose.knee.y, pose.hoof.x, pose.hoof.y]);
    line(ctx, p.hoof, 1.9, [pose.hoof.x - .6, pose.hoof.y + .05, pose.hoof.x + 1.2, pose.hoof.y + .05]);
  };
  leg(0, true); leg(1, true);

  // Tail, barrel, haunch and shoulder establish a deer silhouette at phone size.
  ellipse(ctx, p.cream, -11, -1, 3.3, 1.5, -.65);
  const coat = ctx.createLinearGradient(0, -6, 0, 5);
  coat.addColorStop(0, p.light); coat.addColorStop(.48, p.reindeer); coat.addColorStop(1, p.shade);
  ctx.fillStyle = coat; ctx.beginPath();
  ctx.moveTo(-11, -1); ctx.bezierCurveTo(-12, -8, 1, -6, 6, -4);
  ctx.bezierCurveTo(10, -3, 10, 2, 6, 4); ctx.bezierCurveTo(-2, 5, -10, 5, -11, -1); ctx.fill();
  ellipse(ctx, p.reindeer, -7, 0, 4.5, 4.5);
  ellipse(ctx, p.light, 5, -1.5, 3.8, 4.6, -.25);
  leg(2, false); leg(3, false);

  // Neck rises into the head; muzzle finishes exactly at the collection point (14, 0).
  ctx.fillStyle = p.reindeer; ctx.beginPath(); ctx.moveTo(3, -2);
  ctx.bezierCurveTo(7, -5, 6, -10, 10, -10); ctx.quadraticCurveTo(14, -8, 10, -1);
  ctx.lineTo(7, 4); ctx.closePath(); ctx.fill();
  ctx.fillStyle = p.cream; ctx.beginPath(); ctx.moveTo(11, -7);
  ctx.quadraticCurveTo(11, 0, 7, 3); ctx.lineTo(6, .5); ctx.quadraticCurveTo(9, -3, 9, -7); ctx.fill();
  ellipse(ctx, p.light, 10, -7, 3.5, 3.6, -.25);
  ellipse(ctx, p.reindeer, 12.3, -2.9, 3.3, 2.1, .5);
  ellipse(ctx, lead ? p.nose : p.hoof, 14, 0, lead ? 1.15 : .8, .9);
  ellipse(ctx, p.hoof, 11.2, -7.4, .55, .65);
  ellipse(ctx, p.cream, 11.35, -7.65, .18, .2);

  ctx.save(); ctx.translate(8.3, -9); ctx.rotate(gait.ear);
  ellipse(ctx, p.reindeer, -2, -1.2, 3.2, 1.3, .45);
  ellipse(ctx, p.cream, -2, -1.2, 1.9, .5, .45); ctx.restore();
  line(ctx, p.antler, 1.05, [9, -10, 8, -14, 5.5, -18, 5.3, -21]);
  line(ctx, p.antler, .8, [7.3, -15, 4, -15.5, 2.8, -18]);
  line(ctx, p.antler, .8, [6, -17, 8.3, -19, 8.3, -21]);
  line(ctx, p.antler, .8, [10, -10, 12, -14, 11, -18]);
  line(ctx, p.antler, .7, [12, -14, 14.4, -16, 14.8, -18]);

  // A breast collar and girth give the traces visible attachment points.
  ctx.strokeStyle = p.harness; ctx.lineWidth = 1.4; ctx.beginPath();
  ctx.moveTo(7, -4); ctx.quadraticCurveTo(10, 0, 6, 3); ctx.stroke();
  line(ctx, p.harness, 1.1, [-1, -4.5, -1.5, 3.6]);
  ellipse(ctx, p.sleighTrim, 4, .5, 1.1, 1.1);
  line(ctx, p.rim, .65, [-8, -4.5, -2, -4.8, 3, -4]);
}

export function drawSleighArt(ctx: CanvasRenderingContext2D, p: TeamPalette, lean: number, flutter: number,
  arm = santaThrowArm(Infinity), goldPresent = false): void {
  // The runner's contact curve is unchanged, keeping grounded placement exact.
  ctx.strokeStyle = p.runner; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-24, 4);
  ctx.quadraticCurveTo(-6, 8, 16, 6); ctx.quadraticCurveTo(26, 4, 31, -4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(31, -4); ctx.bezierCurveTo(35, -11, 27, -13, 25, -8); ctx.stroke();
  line(ctx, p.runner, 1.8, [-18, -3, -16, 5]); line(ctx, p.runner, 1.8, [12, -3, 16, 6]);
  line(ctx, p.shade, 2, [-22, -3, 20, -3]);

  // The far rim and dark well put the seat and cargo inside the body.
  ctx.fillStyle = p.shade; ctx.beginPath(); ctx.moveTo(-27, -23);
  ctx.bezierCurveTo(-21, -24, -19, -18, -12, -18); ctx.lineTo(9, -18);
  ctx.quadraticCurveTo(17, -18, 24, -19); ctx.lineTo(19, -8);
  ctx.lineTo(-22, -8); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = p.sleighTrim; ctx.lineWidth = .85; ctx.beginPath();
  ctx.moveTo(-26, -23); ctx.quadraticCurveTo(-20, -21, -12, -18);
  ctx.lineTo(9, -18); ctx.quadraticCurveTo(18, -18, 24, -19); ctx.stroke();

  // A heavy, pear-shaped sack rests in the rear well. Rock about its base so
  // the load stays planted; the gathered mouth sits within Santa's reach.
  ctx.save(); ctx.translate(-16, -10); ctx.rotate(-lean * .35);
  ctx.fillStyle = p.bag; ctx.beginPath(); ctx.moveTo(-1, -20);
  ctx.bezierCurveTo(-4, -18, -9, -15, -9, -8);
  ctx.bezierCurveTo(-10, -1, -7, 2, 0, 2);
  ctx.bezierCurveTo(7, 2, 10, -1, 9, -8);
  ctx.bezierCurveTo(8, -14, 4, -18, 2, -20); ctx.closePath(); ctx.fill();
  ctx.fillStyle = p.bag; ctx.beginPath(); ctx.moveTo(-1, -20);
  ctx.lineTo(-4, -24); ctx.quadraticCurveTo(-1, -23, 0, -25);
  ctx.quadraticCurveTo(2, -23, 5, -23); ctx.lineTo(2, -20); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = p.light; ctx.lineWidth = .65; ctx.beginPath(); ctx.moveTo(-3, -17);
  ctx.bezierCurveTo(-7, -13, -8, -8, -6, -4); ctx.stroke();
  ctx.strokeStyle = p.shade; ctx.lineWidth = .6; ctx.beginPath(); ctx.moveTo(2, -17);
  ctx.quadraticCurveTo(6, -12, 6, -7); ctx.stroke();
  line(ctx, p.sleighTrim, 1.1, [-2, -20, 3, -20]);
  ctx.strokeStyle = p.sleighTrim; ctx.lineWidth = .65; ctx.beginPath(); ctx.moveTo(2, -20);
  ctx.quadraticCurveTo(6, -21, 5, -18); ctx.quadraticCurveTo(4, -17, 2, -20);
  ctx.lineTo(4, -16); ctx.stroke(); ctx.restore();
  ellipse(ctx, p.shade, -3, -14, 8, 3);
  line(ctx, p.sleighTrim, 2, [-10, -12, -10, -21, -5, -21]);

  ctx.save(); ctx.translate(-3, -14); ctx.rotate(lean);
  ellipse(ctx, p.santa, 0, -7, 7.5, 9, -.2);
  ellipse(ctx, p.light, 2, -8, 3.5, 6, -.2);
  line(ctx, p.hoof, 2.7, [-5, -1, 6, -1]);
  line(ctx, p.sleighTrim, 1.6, [2, -2.3, 4.8, -2.3, 4.8, .3, 2, .3, 2, -2.3]);
  ellipse(ctx, p.skin, 2.5, -19, 4, 4.7);
  ellipse(ctx, p.skin, 6.1, -18, 1.7, 1.3);
  ellipse(ctx, p.hoof, 4.1, -20, .45, .55);

  ctx.save(); ctx.translate(1, -17); ctx.rotate(flutter * .25);
  ctx.fillStyle = p.beard; ctx.beginPath(); ctx.moveTo(-3, -4);
  ctx.bezierCurveTo(-5, 0, -4, 6, 1, 8); ctx.quadraticCurveTo(5, 4, 5, -1);
  ctx.quadraticCurveTo(2, 1, 1, -2); ctx.closePath(); ctx.fill(); ctx.restore();
  // A broad crown stays sewn to the brim; only the soft tail and pompom flop.
  // Trace both edges around the tip to avoid the old pinched, crescent crown.
  const tip = { x: -11 + flutter * 4, y: -26 + flutter * 9 };
  ctx.fillStyle = p.santa; ctx.beginPath(); ctx.moveTo(-2, -22);
  ctx.quadraticCurveTo(-3, -26, -5, -28);
  ctx.bezierCurveTo(-6, -30, tip.x + 2, tip.y - 2, tip.x, tip.y);
  ctx.bezierCurveTo(tip.x - 3, tip.y - 4, -8, -34, -4, -33);
  ctx.bezierCurveTo(1, -33, 5, -28, 6, -22); ctx.closePath(); ctx.fill();
  line(ctx, p.beard, 2.6, [-2.5, -22, 5.5, -22]);
  ellipse(ctx, p.beard, tip.x, tip.y, 2.2, 2.2);
  // The far hand keeps the reins while the near arm delivers presents.
  line(ctx, p.sleigh, 3.3, [0, -12, 6, -7, 12, -9]);
  ellipse(ctx, p.hoof, 12.7, -8.6, 1.7, 1.4);
  ctx.strokeStyle = p.harness; ctx.lineWidth = .8; ctx.beginPath(); ctx.moveTo(13, -9);
  ctx.quadraticCurveTo(23, -5, 27, 3); ctx.stroke();
  line(ctx, p.santa, 4.7, [2, -11, arm.elbow.x, arm.elbow.y, arm.hand.x, arm.hand.y]);
  const dx = arm.hand.x - arm.elbow.x, dy = arm.hand.y - arm.elbow.y, length = Math.hypot(dx, dy) || 1;
  const cuff = { x: arm.hand.x - dx / length * 1.8, y: arm.hand.y - dy / length * 1.8 };
  line(ctx, p.beard, 2.2, [cuff.x - dy / length, cuff.y + dx / length, cuff.x + dy / length, cuff.y - dx / length]);
  ellipse(ctx, p.hoof, arm.hand.x, arm.hand.y, 1.7, 1.4);
  if (arm.holding) {
    const size = goldPresent ? 13 : 10;
    ctx.fillStyle = p.sleigh; ctx.fillRect(arm.hand.x - size / 2, arm.hand.y - size / 2, size, size);
    ctx.fillStyle = p.sleighTrim; ctx.fillRect(arm.hand.x - 1, arm.hand.y - size / 2, 2, size);
    ctx.fillRect(arm.hand.x - size / 2, arm.hand.y - 1, size, 2);
  }
  ctx.restore();

  const paint = ctx.createLinearGradient(0, -22, 0, 0);
  paint.addColorStop(0, p.santa); paint.addColorStop(.4, p.sleigh); paint.addColorStop(1, p.shade);
  ctx.fillStyle = paint; ctx.beginPath(); ctx.moveTo(-28, -23);
  ctx.bezierCurveTo(-23, -25, -24, -15, -14, -14);
  ctx.quadraticCurveTo(-4, -13, 8, -14);
  ctx.bezierCurveTo(17, -15, 18, -21, 25, -21);
  ctx.quadraticCurveTo(21, -15, 22, -10);
  ctx.bezierCurveTo(22, -4, 17, -1, 10, -1); ctx.lineTo(-16, -1);
  ctx.bezierCurveTo(-24, -1, -27, -9, -28, -23); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = p.sleighTrim; ctx.lineWidth = 1.25; ctx.stroke();
  ctx.strokeStyle = p.rim; ctx.lineWidth = .65; ctx.beginPath(); ctx.moveTo(-26, -22);
  ctx.bezierCurveTo(-23, -17, -23, -12, -14, -12);
  ctx.quadraticCurveTo(-3, -11, 8, -12); ctx.quadraticCurveTo(18, -13, 23, -20); ctx.stroke();
  // A single small brass flourish remains legible without busy ornament.
  ctx.strokeStyle = p.sleighTrim; ctx.lineWidth = .8; ctx.beginPath(); ctx.moveTo(-13, -5);
  ctx.bezierCurveTo(-6, -10, -2, -1, 5, -6); ctx.bezierCurveTo(8, -9, 2, -9, 3, -6); ctx.stroke();
}
