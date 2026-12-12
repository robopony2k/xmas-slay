import { TUNING } from "./types";
import { nightSkyColor } from "../render/sky";
import { drawWorkshop } from "./workshop";

/** A short polar departure, independent of the first delivery destination. */
export function departureOpacity(time: number): number {
  const t = Math.max(0, Math.min(1, (time - TUNING.takeoffDuration) / .8));
  return 1 - t * t * (3 - 2 * t);
}

export function drawNorthPole(ctx: CanvasRenderingContext2D, w: number, h: number, scroll: number, opacity: number, includeSky = true, time = 0): void {
  if (opacity <= 0) return;
  ctx.save(); ctx.globalAlpha = opacity;
  if (includeSky) {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, nightSkyColor("#071725")); sky.addColorStop(.65, nightSkyColor("#224656")); sky.addColorStop(1, nightSkyColor("#8ca8b0"));
    ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
  }
  // A quiet aurora and ice fields distinguish home from the regional villages.
  ctx.strokeStyle = "#7ac5b42a"; ctx.lineWidth = h * .035;
  ctx.beginPath(); ctx.moveTo(-w * .1, h * .24);
  ctx.bezierCurveTo(w * .2, h * .04, w * .45, h * .38, w * 1.1, h * .15); ctx.stroke();
  const scale = Math.max(.55, Math.min(w / 1280, h / 720, 1.4));
  for (let band = 0; band < 3; band++) {
    ctx.fillStyle = ["#527481", "#7f9ea7", "#b3cbd0"][band];
    ctx.beginPath(); ctx.moveTo(0, h);
    for (let x = 0; x <= w + 20; x += 20) {
      const world = x + scroll * (.05 + band * .06);
      ctx.lineTo(x, h * (.69 + band * .065) + Math.sin(world / (180 + band * 60)) * 12 * scale);
    }
    ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
  }
  // Snow-covered workshop stays behind the runway and scrolls away as we leave.
  const workshopX = Math.max(w * .15, 172 * scale + 8) - scroll * .4;
  ctx.save(); ctx.translate(workshopX, h * .79); ctx.scale(scale, scale);
  drawWorkshop(ctx, time); ctx.restore();
  const ground = h * .88;
  ctx.fillStyle = "#c7dce0"; ctx.fillRect(0, ground, w, h - ground);
  ctx.strokeStyle = "#e7efeb"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, ground); ctx.lineTo(w, ground); ctx.stroke();
  // The candy-striped pole is a world object, so it passes behind the team.
  ctx.save(); ctx.translate(w * .65 - scroll, ground); ctx.scale(scale, scale);
  ctx.fillStyle = "#eeeade"; ctx.fillRect(-4, -128, 8, 128);
  ctx.fillStyle = "#ad4756";
  for (let y = -123; y < -4; y += 17) ctx.fillRect(-4, y, 8, 7);
  ctx.fillStyle = "#d2b578"; ctx.beginPath(); ctx.arc(0, -133, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#893c4c"; ctx.fillRect(-55, -113, 110, 27);
  ctx.strokeStyle = "#e5c98d"; ctx.lineWidth = 2; ctx.strokeRect(-55, -113, 110, 27);
  ctx.fillStyle = "#fff0cf"; ctx.font = "bold 13px Georgia, serif"; ctx.textAlign = "center";
  ctx.fillText("NORTH POLE", 0, -95); ctx.restore();
  ctx.restore();
}
