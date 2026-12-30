import type { TweakState } from "../types";
import { formatDefault } from "./format";

/** A widget shows at most 12 items; past that, the last row says how many more My Tweaks lists. */
export const MAX_ROWS = 12;

/** The id of that last row, which no tweak in the catalog has. */
export const MORE_ID = "more";

/**
 * Reading all 129 defaults takes 0.2-1 s on an M1 Max under heavy load, but each read may wait up
 * to 5 s: a run fails at 30 s, so a read still going at 20 s ends the run without its result.
 */
export const READ_BUDGET_MS = 20 * 1000;

/**
 * The modified tweaks that fit the card, in catalog order, the order the menu bar and My Tweaks
 * list them, and how many a last "more" row stands for (0 when all fit).
 */
export function widgetRows(states: TweakState[]): { rows: TweakState[]; more: number } {
  const modified = states.filter((t) => t.isModified);
  if (modified.length <= MAX_ROWS) return { rows: modified, more: 0 };
  return { rows: modified.slice(0, MAX_ROWS - 1), more: modified.length - (MAX_ROWS - 1) };
}

/** Whether two reads say the same, so the card can keep the render it has. */
export function sameStates(a: TweakState[], b: TweakState[]): boolean {
  return (
    a.length === b.length &&
    a.every((t, i) => t.id === b[i].id && t.isModified === b[i].isModified && t.currentValue === b[i].currentValue)
  );
}

/** A boolean tweak's switch, as Browse Tweaks words it: the value it writes and the verb. */
export function flip(tweak: TweakState): { value: boolean; label: "Enable" | "Disable" } {
  const value = !(tweak.currentValue === true);
  return { value, label: value ? "Enable" : "Disable" };
}

/** The value's tooltip: what the tweak goes back to, and the app the change restarts. */
export function valueTooltip(tweak: TweakState): string {
  const restart = tweak.requiresRestart ? ` · Restarts ${tweak.requiresRestart}` : "";
  return `Default: ${formatDefault(tweak)}${restart}`;
}

/**
 * What an empty card says: nothing modified, a first read still going (what a run cut short leaves
 * on screen), or a read that never came back.
 */
export function emptyState(read: boolean, loading: boolean): { title: string; subtitle: string } {
  if (read) return { title: "No modified tweaks", subtitle: "All settings are at their system defaults" };
  if (loading) return { title: "Reading your settings…", subtitle: "Checking which settings you changed" };
  return { title: "Couldn't read your settings", subtitle: "macOS did not answer in time" };
}
