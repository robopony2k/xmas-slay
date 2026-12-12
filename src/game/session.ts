import { TUNING, validateLevel, type Delivery, type Judgment, type LevelDefinition, type Note } from "./types";
import { MelodyMap } from "./melody";
import { ApproachSpeedHistory, hitPrecision } from "./scoring";
import { DIFFICULTIES, type DifficultyProfile } from "./difficulty";

const EPSILON = 1e-9;
type Claim = { note: Note; judgment: Judgment; time: number; error: number; heightError: number | null };

/** Authoritative heights are normalized viewport coordinates, unaffected by artwork bobbing. */
export class GameSession {
  readonly resolved = new Map<string, Delivery>();
  score = 0;
  delivered = 0;
  perfect = 0;
  good = 0;
  roofs = 0;
  misses = 0;
  highestMultiplier = 1;
  combo = 0;
  bestCombo = 0;
  time = 0;
  height = 0.88;
  private tier = 0;
  private tierHits = 0;
  private finished = false;
  private expiryIndex = 0;
  private readonly closestHeight = new Map<string, number>();
  private readonly approachSpeeds = new Map<string, number>();
  private readonly firstCrossings = new Map<string, number>();
  private readonly speedHistory: ApproachSpeedHistory;
  private precisionTotal = 0;
  private speedTotal = 0;
  private position = 0;

  constructor(readonly level: LevelDefinition, readonly melody = new MelodyMap(level.notes),
    readonly difficulty: DifficultyProfile = DIFFICULTIES.normal) {
    validateLevel(level);
    this.speedHistory = new ApproachSpeedHistory(difficulty);
  }

  get multiplier(): number { return 2 ** this.tier; }
  get hitsToNextTier(): number { return (TUNING.streakTierHits[this.tier] ?? 0) - this.tierHits; }
  get tierProgress(): number { return this.hitsToNextTier ? this.tierHits / TUNING.streakTierHits[this.tier] : 1; }
  get accuracy(): number { return this.delivered / this.level.notes.length; }
  get averagePrecision(): number | null { return this.delivered ? this.precisionTotal / this.delivered : null; }
  get averageApproachSpeed(): number | null { return this.approachSpeeds.size ? this.speedTotal / this.approachSpeeds.size : null; }
  get speedBonus(): number { return TUNING.speedBonusBase ** ((this.averageApproachSpeed ?? 1) - 1); }
  get finalScore(): number { return Math.round(this.score * this.speedBonus + EPSILON); }

  advance(time: number, height: number, playbackRate = this.difficulty.cruiseRate, encounterTime = time): Delivery[] {
    if (this.finished || !Number.isFinite(time) || !Number.isFinite(height) || !Number.isFinite(encounterTime) || !Number.isFinite(playbackRate) || playbackRate <= 0) return [];
    time = Math.max(this.time, Math.min(this.level.duration, time));
    const fromTime = this.time;
    const fromPosition = this.position;
    const position = Math.max(0, encounterTime);
    const fromHeight = this.height;
    this.speedHistory.record(fromTime, time, Math.max(this.difficulty.minRate, Math.min(this.difficulty.maxRate, playbackRate)));
    // Chart position follows the lead's world crossing; source time still owns
    // music, delivery timestamps and the sustained-speed history.
    const fraction = (at: number) => position !== fromPosition
      ? Math.max(0, Math.min(1, (at - fromPosition) / (position - fromPosition))) : 1;
    const sourceAt = (at: number) => fromTime + (time - fromTime) * fraction(at);
    const sample = (at: number) => position !== fromPosition
      ? fromHeight + (height - fromHeight) * fraction(at)
      : height;
    const claims: Claim[] = [];

    // Revisit only the swept span (plus the late window), including expired
    // misses when the player turns back. The expiry cursor still owns new misses.
    let low = 0, high = this.level.notes.length;
    const earliest = Math.min(fromPosition, position) - this.difficulty.roof - EPSILON;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (this.level.notes[middle].time < earliest) low = middle + 1; else high = middle;
    }
    const backwards = position < fromPosition;
    for (let i = Math.min(this.expiryIndex, low); i < this.level.notes.length; i++) {
      const note = this.level.notes[i];
      if (note.time > Math.max(fromPosition, position) + EPSILON) break;
      const previous = this.resolved.get(note.id);
      if (previous && previous.judgment !== "miss") continue;
      // Sample every opportunity once, before knowing whether it will succeed.
      // Late corrections and expiry must not substitute a later, faster rate.
      this.recordApproach(note, sourceAt(note.time));
      const targets = this.melody.heights(note);
      // A return crossing plays now, in physical contact order. It cannot undo
      // the original broken streak or turn a late pickup into an in-time hit.
      if (backwards || previous?.judgment === "miss") {
        const crossed = Math.min(fromPosition, position) <= note.time + EPSILON &&
          Math.max(fromPosition, position) >= note.time - EPSILON && position !== fromPosition;
        const error = this.melody.error(note, sample(note.time));
        if (crossed && error <= this.difficulty.goodHeight + EPSILON) {
          claims.push({ note, judgment: "good", time: note.time,
            error: Math.max(this.difficulty.good, sourceAt(note.time) - this.firstCrossings.get(note.id)!), heightError: error });
        }
        continue;
      }
      const from = Math.max(fromPosition, note.time);
      const to = Math.min(position, note.time + this.difficulty.roof);
      if (from <= to + EPSILON) {
        const nearest = Math.min(...targets.map(target => {
          const a = sample(from) - target, b = sample(to) - target;
          return a * b <= 0 ? 0 : Math.min(Math.abs(a), Math.abs(b));
        }));
        this.closestHeight.set(note.id, Math.min(this.closestHeight.get(note.id) ?? Infinity, nearest));
      }
      // All notes collect when the lead crosses them, never merely from sharing a lane.
      if (fromPosition <= note.time + EPSILON && position >= note.time - EPSILON) {
        const error = this.melody.error(note, sample(note.time));
        if (error <= this.difficulty.goodHeight + EPSILON) {
          claims.push({ note, judgment: error <= this.difficulty.perfectHeight + EPSILON ? "perfect" : "good", time: note.time, error: 0, heightError: error });
          continue;
        }
      }
      const lateFrom = Math.max(fromPosition, note.time);
      const lateTo = Math.min(position, note.time + this.difficulty.good);
      if (lateFrom <= lateTo + EPSILON) {
        const a = sample(lateFrom), b = sample(lateTo);
        let enter: number | null = null;
        for (const target of targets) {
          let candidate: number | null = null;
          if (Math.abs(a - target) <= this.difficulty.goodHeight + EPSILON) candidate = lateFrom;
          else if (a !== b) {
            const edge = target + (a > target ? this.difficulty.goodHeight : -this.difficulty.goodHeight);
            const fraction = (edge - a) / (b - a);
            if (fraction >= -EPSILON && fraction <= 1 + EPSILON) candidate = lateFrom + fraction * (lateTo - lateFrom);
          }
          if (candidate !== null && (enter === null || candidate < enter)) enter = candidate;
        }
        if (enter !== null) {
          claims.push({ note, judgment: "good", time: enter, error: enter - note.time, heightError: this.melody.error(note, sample(enter)) });
          continue;
        }
      }
      if (note.time + this.difficulty.roof + EPSILON < position) {
        const roof = (this.closestHeight.get(note.id) ?? Infinity) <= this.difficulty.roofHeight + EPSILON;
        claims.push({ note, judgment: roof ? "roof" : "miss", time: note.time + this.difficulty.roof, error: this.difficulty.roof,
          heightError: this.closestHeight.get(note.id) ?? null });
      }
    }

    // Source time preserves physical contact order in either flight direction.
    claims.sort((a, b) => fraction(a.time) - fraction(b.time) || (backwards ? b.note.time - a.note.time : a.note.time - b.note.time));
    const events: Delivery[] = [];
    for (const claim of claims) {
      const sourceTime = sourceAt(claim.time);
      events.push(this.resolve(claim.note, claim.judgment, sourceTime, claim.error, claim.heightError));
      this.closestHeight.delete(claim.note.id);
    }
    this.time = time;
    this.height = height;
    this.position = position;
    while (this.expiryIndex < this.level.notes.length &&
      this.level.notes[this.expiryIndex].time + this.difficulty.roof + EPSILON < position) this.expiryIndex++;
    this.speedHistory.prune(time);
    return events;
  }

  finish(): Delivery[] {
    if (this.finished) return [];
    const events: Delivery[] = [];
    for (const note of this.level.notes) {
      if (!this.resolved.has(note.id)) events.push(this.resolve(note, "miss", this.time, this.time - note.time, null));
    }
    this.finished = true;
    return events;
  }

  private recordApproach(note: Note, time: number): number {
    const previous = this.approachSpeeds.get(note.id);
    if (previous !== undefined) return previous;
    const speed = this.speedHistory.averageBefore(time);
    this.approachSpeeds.set(note.id, speed);
    this.firstCrossings.set(note.id, time);
    this.speedTotal += speed;
    return speed;
  }

  private resolve(note: Delivery["note"], judgment: Judgment, time: number, error: number, heightError: number | null): Delivery {
    const success = judgment === "perfect" || judgment === "good";
    const precisionFactor = success && heightError !== null ? hitPrecision(heightError, error, this.difficulty) : 0;
    const approachSpeed = note ? this.recordApproach(note, time) : this.speedHistory.averageBefore(time);
    const previousMultiplier = this.multiplier;
    const goldBonus = note?.kind === "accent" ? TUNING.goldBonus : 1;
    if (success) {
      if (note && this.resolved.get(note.id)?.judgment === "miss") this.misses--;
      this.precisionTotal += precisionFactor;
      this.delivered++; this.combo++; this.bestCombo = Math.max(this.bestCombo, this.combo);
      if (this.tier < TUNING.streakTierHits.length && ++this.tierHits >= TUNING.streakTierHits[this.tier]) {
        this.tier++; this.tierHits = 0;
      }
      if (judgment === "perfect") this.perfect++; else this.good++;
    } else {
      this.combo = 0;
      this.tier = Math.max(0, this.tier - 1); this.tierHits = 0;
      if (judgment === "roof") this.roofs++; else this.misses++;
    }
    const streakMultiplier = this.multiplier;
    // The milestone delivery earns the new tier. Speed is applied once at results.
    const points = success ? Math.round(TUNING.basePoints * goldBonus * precisionFactor * streakMultiplier + EPSILON) : 0;
    this.score += points;
    this.highestMultiplier = Math.max(this.highestMultiplier, this.multiplier);
    const multiplierChange = streakMultiplier > previousMultiplier ? "up" : streakMultiplier < previousMultiplier ? "down" : null;
    const result: Delivery = { difficulty: this.difficulty.id, note, judgment, time, error, heightError, precisionFactor, approachSpeed, streakMultiplier, multiplierChange, points };
    if (note) this.resolved.set(note.id, result);
    return result;
  }
}
