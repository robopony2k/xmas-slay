import { TUNING } from "./types";

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

export function hitPrecision(heightError: number, timingError: number): number {
  const heightFactor = 1 - TUNING.precisionLossPerAxis * clamp01(heightError / TUNING.goodHeight);
  const timingFactor = 1 - TUNING.precisionLossPerAxis * clamp01(Math.abs(timingError) / TUNING.good);
  return heightFactor * timingFactor;
}

/** Presentation only: the authoritative final score is already fixed. */
export function tallyScore(subtotal: number, finalScore: number, elapsed: number, reducedMotion = false): number {
  const progress = reducedMotion ? 1 : Math.max(0, Math.min(1, elapsed / TUNING.resultsTallyDuration));
  return Math.round(subtotal + (finalScore - subtotal) * (1 - (1 - progress) ** 3));
}

type RateSegment = { from: number; to: number; rate: number };

/** Source-song intervals describe active playback; stationary audio adds no time. */
export class ApproachSpeedHistory {
  private readonly segments: RateSegment[] = [];

  record(from: number, to: number, rate: number): void {
    if (to <= from) return;
    const last = this.segments.at(-1);
    if (last && last.to === from && last.rate === rate) last.to = to;
    else this.segments.push({ from, to, rate });
  }

  averageBefore(time: number): number {
    let realDuration = 0;
    let songDuration = 0;
    for (let i = this.segments.length - 1; i >= 0; i--) {
      const segment = this.segments[i];
      const available = Math.max(0, Math.min(time, segment.to) - segment.from) / segment.rate;
      const duration = Math.min(available, TUNING.speedScoreWindow - realDuration);
      songDuration += duration * segment.rate;
      realDuration += duration;
      if (realDuration >= TUNING.speedScoreWindow) break;
    }
    return realDuration > 0 ? Math.max(TUNING.minRate, Math.min(TUNING.maxRate, songDuration / realDuration)) : 1;
  }

  prune(time: number): void {
    // Prune after judgments so even a stalled frame can resolve older crossings.
    const keepFrom = time - TUNING.speedScoreWindow * TUNING.maxRate - TUNING.roof;
    while (this.segments.length > 1 && this.segments[0].to < keepFrom) this.segments.shift();
  }
}
