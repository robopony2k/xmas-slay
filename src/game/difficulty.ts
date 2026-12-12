import { TUNING } from "./types";

export const difficultyIds = ["easy", "normal", "hard", "expert"] as const;
export type DifficultyId = typeof difficultyIds[number];
export type DifficultyProfile = Readonly<{
  id: DifficultyId; label: string; minRate: number; cruiseRate: number; maxRate: number;
  zoneScale: number; perfectHeight: number; goodHeight: number; roofHeight: number;
  good: number; roof: number;
  notePreviewSeconds: number; notePreviewOpacity: number;
}>;
const profile = (id: DifficultyId, label: string, minRate: number, cruiseRate: number,
  maxRate: number, zoneScale: number, notePreviewSeconds: number, notePreviewOpacity: number): DifficultyProfile => Object.freeze({
  id, label, minRate, cruiseRate, maxRate, zoneScale,
  notePreviewSeconds, notePreviewOpacity,
  perfectHeight: TUNING.perfectHeight * zoneScale, goodHeight: TUNING.goodHeight * zoneScale,
  roofHeight: TUNING.roofHeight * zoneScale, good: TUNING.good * zoneScale, roof: TUNING.roof * zoneScale,
});
/** Provisional playtest tuning. Normal retains the released v3 rules and score keys. */
export const DIFFICULTIES: Readonly<Record<DifficultyId, DifficultyProfile>> = Object.freeze({
  easy: profile("easy", "Easy", .6, .8, 1.25, 1.5, .95, .56),
  normal: profile("normal", "Normal", .8, 1, 2, 1, .75, .44),
  hard: profile("hard", "Hard", 1, 1.25, 2.5, .8, .5, .32),
  expert: profile("expert", "Expert", 1.2, 1.5, 3, .6, .35, .24),
});
export const DIFFICULTY_STORAGE_KEY = "xmas-slay:difficulty:v1";
export function isDifficulty(value: unknown): value is DifficultyId {
  return difficultyIds.some(id => id === value);
}
export function loadDifficulty(storage: Storage | null): DifficultyId {
  try { const value = storage?.getItem(DIFFICULTY_STORAGE_KEY); return isDifficulty(value) ? value : "normal"; }
  catch { return "normal"; }
}
export function saveDifficulty(storage: Storage | null, id: DifficultyId): void {
  try { storage?.setItem(DIFFICULTY_STORAGE_KEY, id); } catch { /* Retain the selection for this visit. */ }
}
export function difficultyKey(base: string, id: DifficultyId): string {
  return id === "normal" ? base : `${base}-difficulty1-${id}`;
}
export function difficultyMarkup(prefix: string): string {
  return `<div class="difficulty-choice"><span class="difficulty-label">Difficulty</span>${difficultyButtonsMarkup(prefix)}<span id="${prefix}-difficulty-summary" class="small-note"></span></div>`;
}

export function difficultyButtonsMarkup(prefix: string, tabs = false): string {
  return `<div id="${prefix}-difficulty" class="difficulty-buttons" role="${tabs ? "tablist" : "group"}" aria-label="${tabs ? "Difficulty scores" : "Difficulty"}">${difficultyIds.map(id =>
    `<button type="button" id="${prefix}-difficulty-${id}"${tabs ? ` role="tab" aria-controls="difficulty-scores" aria-selected="${id === "normal"}" tabindex="${id === "normal" ? 0 : -1}"` : ` aria-pressed="${id === "normal"}"`}>${DIFFICULTIES[id].label}</button>`).join("")}</div>`;
}

export function syncDifficultyButtons(prefix: string, selected: DifficultyId, disabled = false): void {
  for (const id of difficultyIds) {
    const button = document.getElementById(`${prefix}-difficulty-${id}`) as HTMLButtonElement;
    const tab = button.getAttribute("role") === "tab";
    button.setAttribute(tab ? "aria-selected" : "aria-pressed", String(id === selected));
    if (tab) button.tabIndex = id === selected ? 0 : -1;
    button.disabled = disabled;
  }
}

export function bindDifficultyButtons(prefix: string, select: (id: DifficultyId) => void, tabs = false): void {
  for (const id of difficultyIds) {
    const button = document.getElementById(`${prefix}-difficulty-${id}`) as HTMLButtonElement;
    button.addEventListener("click", () => { if (!button.disabled) select(id); });
    if (!tabs) continue;
    button.addEventListener("keydown", event => {
      const index = difficultyIds.indexOf(id);
      const next = event.key === "ArrowRight" ? (index + 1) % difficultyIds.length
        : event.key === "ArrowLeft" ? (index + difficultyIds.length - 1) % difficultyIds.length
        : event.key === "Home" ? 0 : event.key === "End" ? difficultyIds.length - 1 : null;
      if (next === null) return;
      event.preventDefault();
      const selected = difficultyIds[next]; select(selected);
      document.getElementById(`${prefix}-difficulty-${selected}`)!.focus({ preventScroll: true });
    });
  }
}
