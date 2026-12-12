import type { SpiritTier } from "../game/spirit";
import type { TeamPalette } from "./layers/team-art";

const cache = new Map<string, TeamPalette>();
const blended = new Map<number, TeamPalette>();
const charge: Record<keyof TeamPalette, readonly number[]> = {
  reindeer: [0, .30, .70, .85], light: [0, .32, .72, .88],
  antler: [0, .72, .95, 1], cream: [0, .25, .65, .90],
  harness: [0, .35, .80, .90], runner: [0, .55, .90, 1],
  sleighTrim: [0, .60, .95, 1], rim: [0, .45, .85, 1],
  sleigh: [0, .10, .30, .58], santa: [0, .08, .20, .38],
  bag: [0, .13, .40, .65], shade: [0, .08, .22, .38],
  beard: [0, .25, .60, .90], skin: [0, .04, .08, .12],
  nose: [0, .03, .08, .15], hoof: [0, 0, 0, 0],
};
export function spiritPalette(tier: SpiritTier, far = false): TeamPalette {
  const key = `${tier}/${far}`;
  let palette = cache.get(key);
  if (palette) return palette;
  palette = {
    sleigh: "#9b3048", sleighTrim: "#d1b16e", runner: "#af925e",
    santa: "#b34253", beard: "#f0e5ce", bag: "#47665c",
    reindeer: far ? "#69473b" : "#a66a49", antler: far ? "#9f967e" : "#dbc7a0",
    harness: "#9e704b", nose: "#e06559", shade: far ? "#3b3033" : "#542c34",
    light: far ? "#876452" : "#c38c64", cream: far ? "#b8aa8d" : "#ead4a8",
    hoof: "#242b3b", skin: "#eab99a", rim: far ? "#8c9aa4" : "#bfd0d4",
  };
  if (tier) for (const material of Object.keys(palette) as (keyof TeamPalette)[]) {
    const accent = ["antler", "runner", "sleighTrim", "rim", "beard", "cream"].includes(material);
    const target = tier === 3 ? (accent ? "#effff5" : "#baffdc") : (accent ? "#fff9dd" : "#ffe7a0");
    const amount = charge[material][tier] * (far ? .88 : 1), from = palette[material];
    palette[material] = "#" + [1, 3, 5].map(offset => Math.round(
      parseInt(from.slice(offset, offset + 2), 16) * (1 - amount) +
      parseInt(target.slice(offset, offset + 2), 16) * amount,
    ).toString(16).padStart(2, "0")).join("");
  }
  cache.set(key, palette); return palette;
}

/** Quantized colour blends bound cache size at 386 palettes, with no new glow textures. */
export function spiritBlendedPalette(level: number, far = false): TeamPalette {
  const step = Math.round(Math.max(0, Math.min(3, Number.isFinite(level) ? level : 0)) * 64);
  const value = step / 64, tier = Math.floor(value) as SpiritTier, mix = value - tier;
  if (!mix) return spiritPalette(tier, far);
  const key = step * 2 + Number(far);
  const cached = blended.get(key); if (cached) return cached;
  const from = spiritPalette(tier, far), to = spiritPalette((tier + 1) as SpiritTier, far);
  const palette = { ...from };
  for (const material of Object.keys(from) as (keyof TeamPalette)[]) palette[material] = "#" + [1, 3, 5].map(offset => Math.round(
    parseInt(from[material].slice(offset, offset + 2), 16) * (1 - mix) +
    parseInt(to[material].slice(offset, offset + 2), 16) * mix,
  ).toString(16).padStart(2, "0")).join("");
  blended.set(key, palette); return palette;
}
