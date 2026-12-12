/** Interpolate opaque palette colors without blending against objects behind them. */
export function mixSkyColor(from: string, to: string, amount: number): string {
  const rgb = (hex: string) => {
    const full = hex.length === 4 ? "#" + [...hex.slice(1)].map(c => c + c).join("") : hex;
    return [1, 3, 5].map(offset => parseInt(full.slice(offset, offset + 2), 16));
  };
  const a = rgb(from), b = rgb(to), t = Math.max(0, Math.min(1, amount));
  return "#" + a.map((channel, i) => Math.round(channel + (b[i] - channel) * t).toString(16).padStart(2, "0")).join("");
}

/** Keep regional tints within the same night-time brightness range as the default sky. */
export function nightSkyColor(hex: string): string {
  const rgb = [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16));
  const brightness = (rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722) / 255;
  // Retain the original 20% shade, with a ceiling for brighter regional horizons.
  const scale = Math.min(.8, .22 / Math.max(brightness, .001));
  return "#" + rgb.map(channel => Math.round(channel * scale).toString(16).padStart(2, "0")).join("");
}
