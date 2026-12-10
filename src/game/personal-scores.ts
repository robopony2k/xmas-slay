// Increment when charts or scoring change enough to make old scores incomparable.
export const SCORE_VERSION = "v3";
export const SCORE_STORAGE_KEY = `xmas-slay:scores:${SCORE_VERSION}`;
export const validScore = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;

export function browserStorage(): Storage | null {
  try { return window.localStorage ?? null; } catch { return null; }
}

export class PersonalScores {
  private readonly bests = new Map<string, number>();
  persistent = false;

  constructor(ids: readonly string[], private readonly storage = browserStorage(),
    private readonly accepts: (id: string) => boolean = id => ids.includes(id),
    private readonly storageKey = SCORE_STORAGE_KEY) {
    try {
      const saved = JSON.parse(storage?.getItem(this.storageKey) ?? "null");
      if (saved?.version === SCORE_VERSION) for (const [id, score] of Object.entries(saved.bests ?? {})) {
        if (this.accepts(id) && validScore(score)) this.bests.set(id, score);
      }
    } catch { /* A damaged or unavailable save must never prevent a flight. */ }
    this.save();
  }

  best(id: string): number | null { return this.bests.get(id) ?? null; }
  get total(): number { return [...this.bests.values()].reduce((sum, score) => sum + score, 0); }
  get completed(): number { return this.bests.size; }
  get entries(): readonly (readonly [string, number])[] { return [...this.bests]; }

  record(id: string, score: number): boolean {
    if (!this.accepts(id) || !validScore(score)) return false;
    const previous = this.best(id);
    if (previous !== null && previous >= score) return false;
    this.bests.set(id, score); this.save(); return true;
  }

  private save(): void {
    try {
      if (!this.storage) { this.persistent = false; return; }
      // Merge other tabs' bests before writing so a lower result cannot replace them.
      try {
        const saved = JSON.parse(this.storage.getItem(this.storageKey) ?? "null");
        if (saved?.version === SCORE_VERSION) for (const [id, score] of Object.entries(saved.bests ?? {})) {
          if (this.accepts(id) && validScore(score) && score > (this.best(id) ?? -1)) this.bests.set(id, score);
        }
      } catch { /* Replace a damaged save with the valid in-memory record. */ }
      this.storage.setItem(this.storageKey, JSON.stringify({ version: SCORE_VERSION, bests: Object.fromEntries(this.bests) }));
      this.persistent = true;
    } catch { this.persistent = false; }
  }
}
