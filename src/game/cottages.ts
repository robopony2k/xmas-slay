import { mulberry32 } from "../render/layers/utils";
import { DEFAULT_HOUSES, type HouseProfile } from "./house-profiles";
import { drawChimneySmoke, drawFestiveLight, drawWindowGlow, lightColor, windowLevel } from "../render/ambient";

/** Keep the original size/storey stream independent of decorative choices. */
export function cottageShape(seed: number, scale: number, houses: HouseProfile = DEFAULT_HOUSES) {
  const random = mulberry32(seed);
  const stories = random() < .68 ? 1 : 2;
  const width = (76 + random() * 20) * scale;
  const storyHeight = width * (.36 + random() * .04);
  const height = storyHeight * stories;
  const roofHeight = width * (.25 + random() * .05);
  const detail = mulberry32(seed ^ 0x4f1bbcdc);
  const architecture = houses.styles[Math.floor(detail() * houses.styles.length)];
  const wall = houses.walls[Math.floor(detail() * houses.walls.length)];
  const lift = architecture.raised ? 6 * scale : 0;
  const left = -width * .64, right = left + width, top = -height - lift;
  const rise = roofHeight * (architecture.roof === "parapet" ? .28 : architecture.id === "steep-plaster" ? 1.2 : 1);
  const peakX = left + width * (.46 + detail() * .035), peakY = top - rise;
  // The receiver is supported by the roof surface directly under its centre.
  const roofY = architecture.roof === "parapet" ? peakY
    : architecture.roof === "hip" ? peakY + scale
    : peakY + rise * (0 - peakX) / (right + 6 * scale - peakX);
  const receiver = { x: 0, y: roofY - (architecture.chimney ? 14 : 7) * scale,
    kind: architecture.chimney ? "chimney" as const : "nook" as const };
  return { scale, width, height, stories, storyHeight, roofHeight, architecture,
    colors: { wall, roof: houses.roof, trim: houses.trim }, lift, left, right, top, peakX, peakY, roofY,
    footprint: { left: left - (architecture.porch ? 5 : 1) * scale, right: right + 7 * scale },
    receiver, variation: detail() };
}
export type CottageShape = ReturnType<typeof cottageShape>;

function tone(hex: string, light: number, distant: boolean): string {
  const haze = distant ? .48 : .08;
  return `rgb(${[1, 3, 5].map((n, i) => Math.round(parseInt(hex.slice(n, n + 2), 16)
    * light * (1 - haze) + [35, 61, 74][i] * haze)).join(",")})`;
}

/** Layered storybook shapes. Fine marks are omitted at village depth. */
export function drawCottage(ctx: CanvasRenderingContext2D, b: CottageShape,
  index: number, delivered = false, active = false, distant = false, snow = true, time = 0): void {
  const s = b.scale, w = b.width / s, h = b.height / s;
  const l = b.left / s, r = b.right / s, t = b.top / s, floor = -b.lift / s;
  const px = b.peakX / s, py = b.peakY / s, roofY = b.roofY / s;
  const a = b.architecture, c = b.colors;
  const effectSeed = Math.imul(index, 7919) ^ Math.floor(b.variation * 1000000);
  const ink = distant ? "#2a414c" : "#263840";
  const trim = tone(c.trim, .8, distant), roof = tone(c.roof, .70, distant);
  const line = (p: number[], color: string, thickness = 1): void => {
    ctx.strokeStyle = color; ctx.lineWidth = thickness; ctx.beginPath(); ctx.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); ctx.stroke();
  };
  const round = (x: number, y: number, width: number, height: number, radius: number, color: string): void => {
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(x + radius, y); ctx.lineTo(x + width - radius, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + radius); ctx.lineTo(x + width, y + height);
    ctx.lineTo(x, y + height); ctx.lineTo(x, y + radius); ctx.quadraticCurveTo(x, y, x + radius, y); ctx.fill();
  };
  ctx.save(); ctx.scale(s, s); ctx.lineJoin = "round"; ctx.lineCap = "round";
  if (b.receiver.kind === "chimney") drawChimneySmoke(ctx, 0, b.receiver.y / s - 2,
    time, effectSeed, .55, distant ? .35 : .65, distant ? 3 : 6);
  ctx.fillStyle = tone(c.wall, .44, distant); ctx.beginPath(); ctx.moveTo(r, t + 2);
  ctx.lineTo(r + 7, t + 6); ctx.lineTo(r + 7, floor); ctx.lineTo(r, floor); ctx.closePath(); ctx.fill();
  if (a.raised) {
    for (const x of [l + 4, l + w * .5, r - 3]) line([x, floor - 1, x, 1], ink, 3);
    line([l + 3, floor + 2, r - 3, floor + 2], trim, 1.3);
  } else round(l - 1, -5, w + 2, 6, 1, tone(c.wall, .48, distant));
  round(l, t, w, h, 2, tone(c.wall, .71, distant));
  line([l + 1, floor - 2, l + 1, t + 2, r - 1, t + 2], tone(c.wall, .91, distant), 1.2);

  if (!distant) {
    if (a.material === "timber" || a.material === "stone") {
      const step = a.material === "timber" ? 6 : 8;
      for (let row = 0, y = t + 7; y < floor - 2; row++, y += step) {
        line([l + 2, y, r - 2, y + .25], tone(c.wall, .56, false), .65);
        if (a.material === "stone") for (let x = l + 8 + row % 2 * 8; x < r - 3; x += 17)
          line([x, y - 6, x + .6, y - 1], tone(c.wall, .55, false), .65);
      }
    } else for (let i = 0; i < 6; i++) {
      const x = l + 5 + ((i * 19 + b.variation * 17) % (w - 10));
      const y = t + 8 + (i * 13 % Math.max(10, h - 12));
      line([x, y, x + 3, y - .4], tone(c.wall, a.material === "adobe" ? .60 : .76, false), .7);
    }
  }
  if (a.halfTimber) {
    const beam = tone(c.roof, .48, distant);
    line([l + 3, floor, l + 3, t, r - 3, t, r - 3, floor], beam, 2.6);
    line([l + w * .5, t, l + w * .5, floor], beam, 2.6);
    if (b.stories === 2) line([l, t + b.storyHeight / s, r, t + b.storyHeight / s], beam, 2.5);
    line([l + 3, t, l + w * .32, t + b.storyHeight / s - 2], beam, 2);
    line([r - 3, t, l + w * .68, t + b.storyHeight / s - 2], beam, 2);
  }
  const doorX = l + w * .45, doorY = floor - 23;
  round(doorX - 1.5, doorY - 1.5, 15, 25, 5, trim);
  round(doorX, doorY, 12, 23, 4, tone(c.roof, .38, distant));
  if (!distant) {
    round(doorX + 3, doorY + 4, 6, 6, 2, tone(c.wall, .49, false));
    ctx.fillStyle = "#c7aa75"; ctx.beginPath(); ctx.arc(doorX + 9, doorY + 14, .8, 0, Math.PI * 2); ctx.fill();
  }
  for (let row = 0; row < b.stories; row++) for (let col = 0; col < 2; col++) {
    const x = l + w * (col === 0 ? .12 : .75), y = t + row * b.storyHeight / s + 8;
    if (a.shutters) {
      round(x - 5, y - 1, 4, 14, 1, tone(c.trim, .60, distant));
      round(x + 11, y - 1, 4, 14, 1, tone(c.trim, .60, distant));
      if (!distant) for (let j = 2; j < 13; j += 4) {
        line([x - 4, y + j, x - 2, y + j], trim, .6); line([x + 12, y + j, x + 14, y + j], trim, .6);
      }
    }
    round(x - 1.5, y - 1.5, 13, 15, 2, trim); round(x - .5, y - .5, 11, 13, 1.8, ink);
    if (delivered) {
      const warmth = windowLevel(time, effectSeed + row * 17 + col * 73);
      drawWindowGlow(ctx, x + 1, y + 1, 8, 10, warmth, distant ? .35 : 1);
      ctx.shadowColor = "#ffc65b"; ctx.shadowBlur = distant ? 0 : 8 * warmth;
      round(x + 1, y + 1, 8, 10, 1, lightColor("#fff0b5", warmth)); ctx.shadowBlur = 0;
    } else {
      round(x + 1, y + 1, 8, 10, 1, distant ? "#304650" : "#172b38");
    }
    line([x + 5, y + 1, x + 5, y + 11], tone(c.roof, .43, distant), .9);
    line([x + 1, y + 6, x + 9, y + 6], tone(c.roof, .43, distant), .8);
    line([x - 2, y + 14, x + 12, y + 14], trim, 1.5);
  }
  if (a.balcony && b.stories === 2) {
    const y = t + b.storyHeight / s - 1;
    round(l + 5, y, w - 10, 3, 1, trim); line([l + 7, y - 8, r - 7, y - 8], trim, 1.5);
    for (let x = l + 7; x < r - 5; x += 7) line([x, y - 8, x, y], trim, 1);
  }
  if (a.porch) {
    const y = floor - 30;
    ctx.fillStyle = roof; ctx.beginPath(); ctx.moveTo(l - 5, y + 4); ctx.lineTo(l + 2, y - 2);
    ctx.lineTo(r + 1, y - 1); ctx.lineTo(r + 6, y + 4); ctx.closePath(); ctx.fill();
    line([l - 5, y + 4, r + 6, y + 4], trim, 1.6);
    for (const x of [l - 2, r + 3]) line([x, y + 5, x, 0], trim, 1.8);
    round(l - 5, -2, w + 12, 3, 1, tone(c.trim, .59, distant));
  }

  const roofPath = (): void => {
    ctx.beginPath(); ctx.moveTo(l - 6, t + 1);
    if (a.roof === "parapet") {
      ctx.lineTo(l - 6, py + 2); ctx.quadraticCurveTo(l - 6, py, l - 4, py);
      ctx.lineTo(r + 5, py); ctx.quadraticCurveTo(r + 7, py, r + 7, py + 2); ctx.lineTo(r + 7, t + 1);
    } else if (a.roof === "hip") {
      ctx.quadraticCurveTo(l - 1, t - 2, px - 8, py); ctx.lineTo(px + w * .29, py + 1);
      ctx.quadraticCurveTo(r + 1, t - 2, r + 7, t + 1);
    } else if (a.roof === "swept") {
      ctx.lineTo(l - 9, t - 4); ctx.quadraticCurveTo(l + w * .18, t - 1, px, py);
      ctx.quadraticCurveTo(r - w * .12, t - 1, r + 9, t - 4); ctx.lineTo(r + 6, t + 1);
    } else {
      ctx.quadraticCurveTo(l + w * .18, t - 8, px, py);
      ctx.quadraticCurveTo(r - w * .17, t - 8, r + 7, t + 1);
    }
  };
  roofPath(); ctx.closePath(); ctx.fillStyle = roof; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 1.2; ctx.stroke();
  if (!distant && a.roof !== "parapet") {
    ctx.save(); roofPath(); ctx.closePath(); ctx.clip();
    for (let row = 0; row < 3; row++) for (let col = 0; col < 8; col++) {
      const x = l + col * 13 + row % 2 * 6, y = py + 6 + row * 7;
      ctx.strokeStyle = tone(c.roof, .87, false); ctx.lineWidth = .65; ctx.beginPath(); ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 4, y + 1.7, x + 8, y); ctx.stroke();
    }
    ctx.restore();
  }
  roofPath(); ctx.strokeStyle = snow ? (distant ? "#839da5" : "#b4c9ca") : tone(c.roof, 1.02, distant);
  ctx.lineWidth = snow ? 3 : 1.2; ctx.stroke();
  line([l - 6, t + 2, r + 7, t + 2], tone(c.trim, .57, distant), 2);

  const ry = b.receiver.y / s;
  if (b.receiver.kind === "chimney") {
    round(-5.5, ry, 11, roofY - ry + 4, 1, tone("#b17d73", .68, distant));
    line([2, ry + 2, 2, roofY + 2], tone("#b17d73", .49, distant), 2);
    if (!distant) for (let y = ry + 5; y < roofY + 2; y += 5)
      line([-5, y, 4, y], tone("#b17d73", .46, false), .7);
  } else {
    round(-7, ry + 1, 14, roofY - ry + 3, 2, tone(c.trim, .65, distant));
    line([-5, ry + 3, -5, ry + 6, 5, ry + 6, 5, ry + 3], tone(c.roof, .48, distant), .9);
  }
  round(-8, ry - 1, 16, 3, 1, delivered ? "#9ac3a9" : active ? "#d6bb83" : snow ? "#b4c9ca" : trim);
  round(-5, ry, 10, 2, .6, "#24343c");
  {
    ctx.strokeStyle = "#536f62"; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(l + 3, t + 4);
    ctx.quadraticCurveTo(l + w * .5, t + 12, r - 3, t + 4); ctx.stroke();
    const bulbs = distant ? 3 : 5;
    for (let i = 0; i < bulbs; i++) {
      const f = (i + 1) / (bulbs + 1), x = l + 3 + (w - 6) * f, y = t + 4 + 16 * f * (1 - f);
      drawFestiveLight(ctx, x, y, 1, ["#e0b976", "#a6c2a0", "#d88372"][i % 3],
        time, effectSeed + i * 131, distant ? .45 : .82);
    }
  }
  ctx.restore();
}

/** Includes porch posts and raised supports; ground overdraw hides the sunk foot. */
export function cottageBase(x: number, shape: CottageShape, terrain: (x: number) => number): number {
  const { left, right } = shape.footprint;
  return Math.max(...Array.from({ length: 33 }, (_, i) => terrain(x + left + (right - left) * i / 32))) + shape.scale;
}
