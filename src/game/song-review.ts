import type { Note } from "./types";

export type TargetGap = { start: number; end: number; duration: number; kind: "intro" | "between" | "outro" };
export type SongReview = {
  gaps: TargetGap[]; longestGap: number; minInterval: number; peakRate: number; peakStart: number;
  averageRate: number; density: { start: number; end: number; count: number }[];
};

/** Target onsets are the player's collection events. Sustains do not hide a wait
 * until the next target. Song time excludes the staged takeoff/return journey. */
export function reviewSong(notes: readonly Note[], duration: number, rate = 1, gapSeconds = 3): SongReview {
  if (!(duration > 0) || !Number.isFinite(duration) || !(rate > 0) || !Number.isFinite(rate) || !(gapSeconds > 0) || !Number.isFinite(gapSeconds)) {
    throw new Error("Review needs a positive duration, speed and gap threshold.");
  }
  const times = [...new Set(notes.map(note => note.time))].sort((a, b) => a - b);
  if (times.some(time => !Number.isFinite(time) || time < 0 || time > duration)) throw new Error("Target outside song.");
  const gaps: TargetGap[] = [];
  let longestGap = 0, minInterval = Infinity, peakCount = 0, peakStart = 0, right = 0;
  const boundaries = [0, ...times, duration];
  for (let i = 1; i < boundaries.length; i++) {
    const start = boundaries[i - 1], end = boundaries[i], seconds = (end - start) / rate;
    longestGap = Math.max(longestGap, seconds);
    if (seconds + 1e-8 >= gapSeconds) gaps.push({ start, end, duration: seconds,
      kind: i === 1 ? "intro" : i === boundaries.length - 1 ? "outro" : "between" });
  }
  // The busiest five real seconds, using a half-open rolling window. Very short
  // songs use their actual duration rather than diluting the result over 5s.
  const window = Math.min(5 * rate, duration);
  for (let i = 0; i < times.length; i++) {
    while (right < times.length && times[right] < times[i] + window - 1e-8) right++;
    if (right - i > peakCount) { peakCount = right - i; peakStart = Math.min(times[i], duration - window); }
    if (i) minInterval = Math.min(minInterval, (times[i] - times[i - 1]) / rate);
  }
  const bins = Math.min(180, Math.max(1, Math.ceil(duration / 2)));
  const density = Array.from({ length: bins }, (_, i) => ({ start: i * duration / bins, end: (i + 1) * duration / bins, count: 0 }));
  for (const time of times) density[Math.min(bins - 1, Math.floor(time / duration * bins))].count++;
  return { gaps, longestGap, minInterval: Number.isFinite(minInterval) ? minInterval : 0,
    peakRate: peakCount / (window / rate), peakStart, averageRate: times.length / (duration / rate), density };
}

export function reviewWindow(duration: number, cursor: number, span: number): { start: number; end: number } {
  span = Math.min(duration, Math.max(1, span));
  const start = Math.max(0, Math.min(duration - span, cursor - span / 2));
  return { start, end: start + span };
}

export function reviewTime(time: number): string {
  const tenths = Math.round(Math.max(0, time) * 10);
  return `${Math.floor(tenths / 600)}:${String(Math.floor(tenths / 10) % 60).padStart(2, "0")}.${tenths % 10}`;
}
