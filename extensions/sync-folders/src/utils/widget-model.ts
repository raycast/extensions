import type { SyncFolders, SyncHistoryEntry } from "../types";
import { formatDuration } from "./format-duration";
import { syncConfig } from "./presets";

/** A widget shows at most 12 items; past that, the last row says how many more My Sync Folders lists. */
export const MAX_ROWS = 12;

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** An error longer than this is cut in the tooltip; Sync History has it whole. */
const ERROR_CHARS = 120;

/** One preset as the card shows it. */
export type PresetRow = {
  id: string;
  name: string;
  /** The `Icon` key the preset was saved with. */
  icon?: string;
  source?: string;
  dest?: string;
  /** "source → destination". */
  route: string;
  /** Whether rsync runs with `--delete`, removing files at the destination that the source no longer has. */
  deletes: boolean;
  /** What rsync would do (`syncConfig`): the sync the user confirms on this row is bound to it. */
  config: string;
  /** When it last synced, as a short relative time ("2h ago"); undefined when it never did. */
  lastSync?: string;
  /** The last run in the sync history, when it still holds one. */
  lastRun?: { ok: boolean; tooltip: string };
};

export type WidgetRows = { rows: PresetRow[]; more: number };

/** A time in milliseconds, from `last_sync` (a Date) or a history ISO timestamp; undefined when unreadable. */
export function toTime(value: Date | string | undefined): number | undefined {
  const time = value instanceof Date ? value.getTime() : typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? time : undefined;
}

/**
 * "Just now", "15m ago", "2h ago", "3d ago", "2mo ago", "1y ago". Minutes go in steps of five, so a
 * card left open changes its text, and expires the action being picked, at most every five minutes.
 */
export function sinceLabel(time: number, now: number): string {
  const elapsed = now - time;
  if (elapsed < 5 * MINUTE) return "Just now";
  if (elapsed < HOUR) return `${Math.floor(elapsed / (5 * MINUTE)) * 5}m ago`;
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)}h ago`;
  if (elapsed < 30 * DAY) return `${Math.floor(elapsed / DAY)}d ago`;
  if (elapsed < 365 * DAY) return `${Math.floor(elapsed / (30 * DAY))}mo ago`;
  return `${Math.floor(elapsed / (365 * DAY))}y ago`;
}

/** "today 14:05", "8 Dec 14:05", or "8 Dec 2025 14:05" for another year, in the user's locale. */
export function atLabel(time: number, now: number): string {
  const at = new Date(time);
  const today = new Date(now);
  const clock = at.toLocaleTimeString(undefined, { timeStyle: "short" });
  if (at.toDateString() === today.toDateString()) return `today ${clock}`;
  const year = at.getFullYear() === today.getFullYear() ? undefined : "numeric";
  return `${at.toLocaleDateString(undefined, { day: "numeric", month: "short", year })} ${clock}`;
}

/** Each preset's latest run: the history is newest first, so its first entry for an id. */
export function lastRuns(history: SyncHistoryEntry[]): Map<string, SyncHistoryEntry> {
  const runs = new Map<string, SyncHistoryEntry>();
  for (const entry of history) if (!runs.has(entry.id)) runs.set(entry.id, entry);
  return runs;
}

/** The last run's tooltip: when, then the files and the duration, or the first line of the error. */
export function runTooltip(run: SyncHistoryEntry, now: number): string {
  const time = toTime(run.timestamp);
  const when = time === undefined ? "" : ` ${atLabel(time, now)}`;
  if (!run.success) {
    const line = (run.error ?? "Unknown error").trim().split("\n")[0];
    const error = line.length > ERROR_CHARS ? `${line.slice(0, ERROR_CHARS - 1)}…` : line;
    return `Last sync failed${when}: ${error}`;
  }
  const files = run.fileCount === undefined ? [] : [`${run.fileCount} ${run.fileCount === 1 ? "file" : "files"}`];
  return [`Last sync succeeded${when}`, ...files, formatDuration(run.duration)].join(" · ");
}

/** The icon's tooltip: the folders and, when it does, that the sync deletes at the destination. */
export function foldersTooltip(row: PresetRow): string {
  return row.deletes ? `${row.route} · deletes extra files at the destination` : row.route;
}

/**
 * What needs a look first: 0 when the last run failed, the one thing the user may have missed (a
 * menu bar sync's toast is gone); 1 when it never synced; 2 for the rest, oldest sync first.
 */
function attention(lastSync: number | undefined, run: SyncHistoryEntry | undefined): number {
  if (run && !run.success) return 0;
  return lastSync === undefined ? 1 : 2;
}

/** The rows that fit the card, needing attention first, and how many presets a last "more" row stands for (0 when all fit). */
export function widgetRows(presets: SyncFolders[], history: SyncHistoryEntry[], now: number): WidgetRows {
  const runs = lastRuns(history);
  const seen = new Set<string>();
  const ordered = presets
    // a row needs an id for its actions, and the sync finds the preset by it
    .filter((preset): preset is SyncFolders & { id: string } => {
      if (!preset.id || seen.has(preset.id)) return false;
      seen.add(preset.id);
      return true;
    })
    .map((preset) => {
      const lastSync = toTime(preset.last_sync);
      const run = runs.get(preset.id);
      return { preset, lastSync, run, rank: attention(lastSync, run) };
    })
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        (a.lastSync ?? -Infinity) - (b.lastSync ?? -Infinity) ||
        (a.preset.name ?? "").localeCompare(b.preset.name ?? ""),
    );

  const visible = ordered.length <= MAX_ROWS ? ordered : ordered.slice(0, MAX_ROWS - 1);
  const rows = visible.map(({ preset, lastSync, run }) => ({
    id: preset.id,
    name: preset.name || "Untitled",
    icon: preset.icon,
    source: preset.source_folder,
    dest: preset.dest_folder,
    route: `${preset.source_folder ?? "?"} → ${preset.dest_folder ?? "?"}`,
    deletes: preset.delete_dest === true,
    config: syncConfig(preset),
    lastSync: lastSync === undefined ? undefined : sinceLabel(lastSync, now),
    lastRun: run && { ok: run.success, tooltip: runTooltip(run, now) },
  }));
  return { rows, more: ordered.length - visible.length };
}

/** Whether two reads give the same card, so it can keep the render it has. */
export function sameRows(a: WidgetRows, b: WidgetRows): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** The confirmation before a sync: the folders and, for a preset that deletes, that it will. */
export function syncPrompt(row: PresetRow): { title: string; message: string } {
  return {
    title: `Sync "${row.name}"?`,
    message: row.deletes
      ? `${row.route}\n\nFiles in the destination that are not in the source will be deleted.`
      : row.route,
  };
}
