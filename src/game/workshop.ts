import { drawChimneySmoke, drawFestiveLight, drawWindowGlow, lightColor, windowLevel } from "../render/ambient";

/** Original Canvas storybook artwork, in local units with the doorstep at y = 0. */
export function drawWorkshop(ctx: CanvasRenderingContext2D, time = 0): void {
  const ink = "#293e46", cream = "#e6d6ad", snow = "#edf3e7";
  const line = (points: number[], color: string, width = 1): void => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.stroke();
  };
  const shape = (points: number[], color: string): void => {
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.closePath(); ctx.fill();
  };
  const round = (x: number, y: number, w: number, h: number, r: number | number[], color: string): void => {
    ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
  };
  const dot = (x: number, y: number, r: number, color: string): void => {
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  };
  const bow = (x: number, y: number): void => {
    shape([x, y, x - 7, y - 4, x - 6, y + 3, x, y, x + 7, y - 4, x + 6, y + 3], "#c84e50");
    line([x - 1, y + 1, x - 4, y + 8], "#b83e46", 3);
    line([x + 1, y + 1, x + 4, y + 7], "#b83e46", 3);
    dot(x, y, 2, "#e0b675");
  };
  const window = (x: number, y: number, w: number, h: number): void => {
    round(x - 3, y - 3, w + 6, h + 6, 3, cream);
    round(x - 1, y - 1, w + 2, h + 2, 2, ink);
    const glow = ctx.createLinearGradient(x, y, x, y + h);
    const warmth = windowLevel(time, x * 71);
    glow.addColorStop(0, lightColor("#fff4c4", warmth)); glow.addColorStop(1, lightColor("#ffbf61", warmth));
    ctx.fillStyle = glow; ctx.fillRect(x, y, w, h);
    drawWindowGlow(ctx, x, y, w, h, warmth, .8);
    // A workbench, little toy train and shelves show life inside the workshop.
    line([x + 2, y + h * .7, x + w - 2, y + h * .7], "#a76d43", 2);
    ctx.fillStyle = "#8b6849"; ctx.fillRect(x + 3, y + h * .7 - 5, 7, 4);
    ctx.fillRect(x + 5, y + h * .7 - 8, 4, 4);
    dot(x + 4, y + h * .7, 1.5, "#755441"); dot(x + 9, y + h * .7, 1.5, "#755441");
    line([x + w / 2, y, x + w / 2, y + h], cream, 2);
    line([x, y + h * .43, x + w, y + h * .43], cream, 2);
    round(x - 5, y + h + 2, w + 10, 4, 2, "#b4cbd0");
    line([x - 5, y + h + 1, x + w + 5, y + h + 1], snow, 3);
  };
  const gift = (x: number, y: number, w: number, h: number, color: string): void => {
    round(x, y - h, w, h, 1.5, color);
    ctx.fillStyle = "#e5c47c"; ctx.fillRect(x + w * .44, y - h, 3, h);
    ctx.fillRect(x, y - h * .55, w, 2);
    line([x - 1, y - h, x + w + 1, y - h], "#efd6a2", 2);
    ctx.strokeStyle = "#e5c47c"; ctx.lineWidth = 1.3;
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.ellipse(x + w / 2 + side * 3, y - h - 2, 3.5, 2, side * .5, 0, Math.PI * 2); ctx.stroke();
    }
  };
  ctx.save(); ctx.lineJoin = "round"; ctx.lineCap = "round";

  // Continuously rising, drifting puffs expand and dissolve behind the roof.
  drawChimneySmoke(ctx, -70, -146, time, 1729);
  round(-82, -139, 23, 53, 1, "#92545a");
  for (let y = -134, row = 0; y < -91; y += 7, row++) {
    line([-81, y, -60, y], "#bd8580", 1);
    for (let x = -79 + row % 2 * 8; x < -60; x += 14) line([x, y, x, y + 6], "#bd8580");
  }
  round(-86, -143, 31, 8, 2, "#b6c7c7");
  line([-86, -143, -55, -143], snow, 4);

  // Lower toy-making wings give the main lodge a distinct silhouette.
  round(-157, -52, 77, 52, 2, "#773e48");
  shape([85, -53, 144, -53, 157, -46, 157, 0, 85, 0], "#643c46");
  for (let y = -46; y < -4; y += 7) {
    line([-155, y, -82, y], "#945760", .8); line([89, y, 155, y + 1], "#7d4b52", .8);
  }
  shape([-168, -50, -113, -87, -66, -51], "#304b50");
  shape([68, -52, 108, -84, 165, -47, 155, -43], "#253f47");
  line([-168, -53, -113, -89, -66, -54], "#b3cace", 8);
  line([-168, -55, -113, -91, -66, -56], snow, 5);
  line([70, -55, 108, -87, 165, -50], "#b3cace", 8);
  line([70, -57, 108, -89, 165, -52], snow, 5);
  window(-143, -38, 35, 24); window(109, -37, 30, 23);

  // Red clapboard, shaded side and cream structural timbers.
  shape([90, -86, 100, -78, 100, 0, 90, 0], "#4c323e");
  round(-94, -87, 188, 87, 2, "#914d56");
  for (let y = -79; y < -3; y += 6) {
    line([-91, y, 91, y], "#713e49", .8);
    line([-90, y + 1, 90, y + 1], "#a56063", .55);
  }
  round(-97, -8, 194, 10, 2, "#59626a");
  for (const x of [-92, 88]) round(x, -85, 4, 78, 1, cream);
  line([-94, -7, 94, -7], "#a7b6b5", 2);

  // Deep gable with exposed trusses and a thick, uneven snow cap.
  shape([-111, -84, 0, -155, 112, -84, 108, -78, 0, -145, -106, -78], ink);
  shape([-104, -86, 0, -150, 104, -86], "#355350");
  line([-94, -88, 0, -145, 94, -88], "#7b9180", 2);
  line([0, -144, 0, -88], cream, 3);
  line([-54, -87, -31, -125], "#b2b79b", 2.5);
  line([54, -87, 31, -125], "#b2b79b", 2.5);
  line([-112, -88, 0, -159, 113, -88], "#9fbcc1", 9);
  line([-113, -91, 0, -162, 114, -91], snow, 7);
  for (const [x, y, len] of [[-98, -96, 7], [-80, -107, 5], [76, -109, 8], [99, -95, 6]])
    shape([x - 1.5, y, x, y + len, x + 1.5, y], "#d7e7e4");
  dot(0, -124, 15, ink); dot(0, -124, 12.5, cream);
  dot(0, -124, 10, lightColor("#eabd77", windowLevel(time, 124)));
  drawWindowGlow(ctx, -9, -133, 18, 18, windowLevel(time, 124), .7);
  line([-9, -124, 9, -124], cream, 2); line([0, -133, 0, -115], cream, 2);

  // Every bulb has its own stable phase, rather than flashing the whole string.
  ctx.strokeStyle = "#234b42"; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(-96, -81);
  ctx.quadraticCurveTo(-48, -63, 0, -81); ctx.quadraticCurveTo(48, -63, 96, -81); ctx.stroke();
  line([-96, -81, -96, -76], cream);
  const bulbs = ["#f4c973", "#de7268", "#9cc7b2", "#e7bb75"];
  for (let i = 0; i <= 16; i++) {
    const x = -96 + i * 12, t = (i % 8) / 8, y = -81 + 30 * t * (1 - t);
    line([x, y, x, y + 4], "#65816b");
    drawFestiveLight(ctx, x, y + 5, 2.1, bulbs[i % bulbs.length], time, 300 + i);
  }
  bow(-95, -80); bow(95, -80);
  round(-75, -102, 150, 21, 4, ink);
  round(-72, -100, 144, 17, 3, "#965153");
  line([-67, -98, 67, -98], "#d3ad70", .8);
  ctx.fillStyle = "#f5dfab"; ctx.font = "bold 10.5px Georgia, serif"; ctx.textAlign = "center";
  ctx.fillText("SANTA’S WORKSHOP", 0, -88);
  dot(-66, -91, 1.2, "#e6c27d"); dot(66, -91, 1.2, "#e6c27d");

  window(-72, -57, 28, 34); window(44, -57, 28, 34);
  for (const x of [-80, -38, 36, 78]) {
    round(x, -59, 6, 38, 1, "#30564c");
    for (let y = -55; y < -22; y += 6) line([x + 1, y, x + 5, y], "#688571", .8);
  }

  // Arched double doors, candy-striped jambs and a wreath.
  round(-23, -58, 46, 58, [19, 19, 0, 0], cream);
  round(-19, -54, 38, 54, [16, 16, 0, 0], "#244c47");
  line([0, -52, 0, -1], "#163d3d", 1.5);
  for (const x of [-14, 5]) round(x, -23, 9, 17, 1, "#386052");
  for (const x of [-22, 20]) for (let y = -37; y < -4; y += 10)
    shape([x, y, x + 3, y - 3, x + 3, y + 1, x, y + 4], "#ac4f51");
  dot(-4, -24, 1.4, "#e6c27d"); dot(4, -24, 1.4, "#e6c27d");
  ctx.strokeStyle = "#4e7860"; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(0, -41, 9, 0, Math.PI * 2); ctx.stroke();
  for (let i = 0; i < 9; i++) dot(Math.cos(i * 2.4) * 9, -41 + Math.sin(i * 2.4) * 9, 1.7, i % 3 ? "#86a275" : "#c65757");
  bow(0, -33);
  for (const x of [-31, 31]) {
    line([x, -57, x, -47], ink, 2); round(x - 5, -48, 10, 14, 2, ink);
    round(x - 3, -46, 6, 10, 1, lightColor("#f2cd84", windowLevel(time, x)));
    drawFestiveLight(ctx, x, -41, 1.5, "#ffda76", time * .25, x, 1.2);
    shape([x - 6, -48, x, -52, x + 6, -48], ink);
    line([x, -45, x, -37], "#c39760", 1);
  }
  round(-28, -2, 56, 5, 1, "#8ba2aa");
  round(-34, 3, 68, 5, 2, "#d6e5df");
  line([-32, 3, 32, 3], snow, 2);

  // Snow banks blend the whole footprint into the polar field.
  ctx.fillStyle = "#c6dadd"; ctx.beginPath(); ctx.ellipse(-109, 1, 63, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(116, 1, 51, 6, 0, 0, Math.PI * 2); ctx.fill();
  gift(-97, 1, 19, 18, "#426b5b"); gift(-79, 3, 22, 15, "#b65b59");
  gift(-89, -17, 14, 12, "#b89a65"); gift(80, 3, 16, 20, "#b25454");

  // A small decorated fir at the packing-room corner.
  ctx.fillStyle = "#65554b"; ctx.fillRect(167, -13, 5, 16);
  for (const [y, half] of [[-62, 16], [-48, 22], [-31, 28]]) {
    shape([170, y - 20, 170 - half, y + 14, 170 + half, y + 14], "#2d574d");
    line([170 - half + 3, y + 10, 164, y + 7, 176, y + 11, 170 + half - 3, y + 10], "#b4d0c8", 2.5);
  }
  for (const [x, y] of [[169, -61], [158, -42], [179, -34], [153, -18], [172, -16], [187, -13]])
    drawFestiveLight(ctx, x, y, 2, x % 2 ? "#e9c77f" : "#dc746a", time, x * 59 + y);
  shape([170, -89, 172, -83, 178, -82, 173, -78, 175, -72, 170, -76, 165, -72, 167, -78, 162, -82, 168, -83], "#e8ca85");
  gift(153, 5, 15, 12, "#aa5553"); gift(174, 6, 18, 14, "#b59764");
  ctx.restore();
}
