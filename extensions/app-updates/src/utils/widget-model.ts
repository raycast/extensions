import { SOURCE_LABEL, SOURCE_ORDER } from "./sources";
import type { AppUpdate, StoredUpdates, ToolStatus, UpdateSource } from "./types";

/** A widget shows at most 12 items; past that, the last row says how many more Check Updates lists. */
export const MAX_ROWS = 12;

/** A list checked this recently is shown as it is: opening Raycast again does not ask brew and every feed again. */
export const FRESH_MS = 15 * 60 * 1000;

/** A widget run fails at 30 s; a scan still going at 20 s leaves the stored list on the card. */
export const SCAN_BUDGET_MS = 20 * 1000;

/** Grouped by source as Check Updates groups them, by name within each group. */
export function orderUpdates(updates: AppUpdate[]): AppUpdate[] {
  return [...updates].sort(
    (a, b) => SOURCE_ORDER.indexOf(a.source) - SOURCE_ORDER.indexOf(b.source) || a.name.localeCompare(b.name),
  );
}

/** The rows that fit the card, and how many updates a last "more" row stands for (0 when all fit). */
export function widgetRows(updates: AppUpdate[]): { rows: AppUpdate[]; more: number } {
  const ordered = orderUpdates(updates);
  if (ordered.length <= MAX_ROWS) return { rows: ordered, more: 0 };
  return { rows: ordered.slice(0, MAX_ROWS - 1), more: ordered.length - (MAX_ROWS - 1) };
}

/** Whether the stored list is recent enough to show without scanning again. */
export function isFresh(checkedAt: number | undefined, now: number): boolean {
  return checkedAt !== undefined && now >= checkedAt && now - checkedAt < FRESH_MS;
}

/** "14:05" for a check today, "8 Dec 14:05" (in the user's locale) for an older one. */
export function checkedLabel(checkedAt: number, now: number): string {
  const at = new Date(checkedAt);
  const time = at.toLocaleTimeString(undefined, { timeStyle: "short" });
  if (at.toDateString() === new Date(now).toDateString()) return time;
  return `${at.toLocaleDateString(undefined, { day: "numeric", month: "short" })} ${time}`;
}

/** The source icon's tooltip: where the update comes from and, once known, when that was checked. */
export function sourceTooltip(source: UpdateSource, checked: string | undefined): string {
  return checked === undefined ? SOURCE_LABEL[source] : `${SOURCE_LABEL[source]} · checked ${checked}`;
}

/** The missing tool the card offers to install: Homebrew first, since mas installs through it. */
export function missingTool(tools: ToolStatus): "brew" | "mas" | undefined {
  if (!tools.brew) return "brew";
  if (!tools.mas) return "mas";
  return undefined;
}

/**
 * What an empty card says, given `checked`, the label of the last check: up to date, never
 * checked, or up to date only for the sources it could ask.
 */
export function emptyState(tools: ToolStatus, checked: string | undefined): { title: string; subtitle: string } {
  if (checked === undefined) return { title: "Not checked yet", subtitle: "Open App Updates to check your apps" };
  switch (missingTool(tools)) {
    case "brew":
      return { title: "Homebrew not found", subtitle: `Checked ${checked} · Sparkle apps only` };
    case "mas":
      return { title: "All apps up to date", subtitle: `Checked ${checked} · App Store skipped without mas` };
    default:
      return { title: "All apps up to date", subtitle: `Checked ${checked}` };
  }
}

/** Whether two lists hold the same updates, in the same order. */
export function sameUpdates(a: AppUpdate[], b: AppUpdate[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Whether two reads of the shared list say the same, so the card can keep the render it has. */
export function sameStored(a: StoredUpdates, b: StoredUpdates): boolean {
  return a.checkedAt === b.checkedAt && sameUpdates(a.updates, b.updates);
}

/** Resolves with the promise's value, or with undefined once `ms` pass first. */
export function withinBudget<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
