import type { AppUpdate, UpdateSource } from "./types";

/** Check Updates' sections, in order; the widget's rows follow the same order. */
export const SOURCE_ORDER: UpdateSource[] = ["cask", "sparkle", "mas"];

export const SOURCE_LABEL: Record<UpdateSource, string> = {
  cask: "Homebrew",
  sparkle: "Sparkle",
  mas: "App Store",
};

/**
 * An update's row id in Check Updates: the widget passes it back to open the command on that row.
 * The app's path when there is one, so two copies of an app (/Applications and ~/Applications) get two ids.
 */
export function updateId(update: AppUpdate): string {
  return `${update.source}-${update.appPath ?? update.name}`;
}

/** One scan's answer per source; null for a source that could not be asked (offline, brew failing). */
export type ScanResult = Record<UpdateSource, AppUpdate[] | null>;

/**
 * The list a scan leaves, by name: what each source answered, plus the stored rows of any source
 * that could not be asked, so silence is never read as up to date.
 */
export function mergeScan(scanned: ScanResult, stored: AppUpdate[]): AppUpdate[] {
  const failed = SOURCE_ORDER.filter((source) => scanned[source] === null);
  const kept = stored.filter((update) => failed.includes(update.source));
  return [...SOURCE_ORDER.flatMap((source) => scanned[source] ?? []), ...kept].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
}

/** What the widget hands Check Updates: the row to select once the scan has listed it. */
export type CheckUpdatesContext = { select?: string };
