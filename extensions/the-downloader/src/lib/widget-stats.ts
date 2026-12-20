import { formatBytes } from "./format.js";
import { HistoryEntry } from "./history.js";
import { LimitLine } from "./limits.js";
import { YouTubeBudget, formatWaitMinutes, sessionLabel } from "./rate-limit.js";

// What the two Root Search widgets show, worked out from what the extension
// already keeps on this computer: the hourly YouTube count and the download
// history. Nothing here asks a site anything.

/** One metric of a stats widget (see `Widget.Stats.Item`). */
export type WidgetStat = {
  id: string;
  /** Names the metric, under its value. */
  title: string;
  value: string;
  /** 0 to 1, drawn as a ring. */
  fraction?: number;
  /** A limit running out, or reached: the widget colors it, since Raycast colors nothing by itself. */
  tone?: "warn" | "full";
  tooltip?: string;
};

/** From this share of the hourly limit on, the ring warns. */
const WARN_FROM = 0.8;

/** The hourly YouTube limit as a metric: what is left, and how full the hour is. */
function youTubeStat(budget: YouTubeBudget): WidgetStat {
  const id = "youtube-hour";
  const title = "YouTube Left This Hour";
  if (!budget.enabled) return { id, title, value: "Off", tooltip: "Every limit is turned off in preferences." };
  if (budget.cooldownMinutes) {
    return {
      id,
      title: "YouTube Paused",
      value: formatWaitMinutes(budget.cooldownMinutes),
      fraction: 1,
      tone: "full",
      tooltip: "YouTube asked to slow down, so downloads from it wait.",
    };
  }
  if (budget.limit === undefined || budget.remaining === undefined) {
    return { id, title, value: "No limit", tooltip: `${budget.used} downloaded this hour.` };
  }
  const fraction = Math.min(1, budget.used / budget.limit);
  const who = sessionLabel(budget.session);
  return {
    id,
    title,
    value: `${budget.remaining} of ${budget.limit}`,
    fraction,
    tone: budget.remaining === 0 ? "full" : fraction >= WARN_FROM ? "warn" : undefined,
    tooltip: budget.freeInMinutes
      ? `The hourly limit for ${who} is reached. More in ${formatWaitMinutes(budget.freeInMinutes)}.`
      : `${budget.used} downloaded this hour, for ${who}.`,
  };
}

/** The per-run limits, which have no count to show a ring for. */
const PER_RUN: Partial<Record<LimitLine["name"], string>> = {
  limitPlaylistVideos: "Playlist Videos per Run",
  limitPlaylistAudio: "Playlist Audio per Run",
  limitGalleryFiles: "Gallery Files per Run",
  limitBatchLinks: "Links per Batch",
};

/** The Download Limits widget: the hour's YouTube count first, then each per-run limit in force. */
export function limitStats(budget: YouTubeBudget, lines: LimitLine[]): WidgetStat[] {
  const perRun = lines.flatMap((line): WidgetStat[] => {
    const title = PER_RUN[line.name];
    if (!title) return [];
    return [
      {
        id: line.name,
        title,
        value: line.value,
        tooltip: line.unreadable
          ? `“${line.unreadable}” in preferences isn't a whole number, so the default applies.`
          : undefined,
      },
    ];
  });
  return [youTubeStat(budget), ...perRun];
}

function startOfDay(time: number, daysAgo = 0): number {
  const day = new Date(time);
  day.setDate(day.getDate() - daysAgo);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
}

/** Files a finished download saved: a playlist's or gallery's count, else one. */
function filesOf(entry: HistoryEntry): number {
  return entry.items && entry.items > 0 ? entry.items : 1;
}

function sum(entries: HistoryEntry[], of: (entry: HistoryEntry) => number): number {
  return entries.reduce((total, entry) => total + of(entry), 0);
}

/**
 * The Download Stats widget: files saved today, in the last seven days and in
 * the whole history, and their size. Failed downloads don't count. The history
 * keeps a fixed number of downloads, so "In History" is not "ever".
 */
export function downloadStats(entries: HistoryEntry[], now: number): WidgetStat[] {
  const done = entries.filter((entry) => entry.status === "done" && entry.finishedAt <= now);
  const todayStart = startOfDay(now);
  const weekStart = startOfDay(now, 6);
  const today = done.filter((entry) => entry.finishedAt >= todayStart);
  const week = done.filter((entry) => entry.finishedAt >= weekStart);
  const bytes = (list: HistoryEntry[]) => sum(list, (entry) => entry.bytes ?? 0);
  const size = (list: HistoryEntry[]) => (bytes(list) > 0 ? `${formatBytes(bytes(list))} saved.` : undefined);
  const stats: WidgetStat[] = [
    { id: "today", title: "Today", value: String(sum(today, filesOf)), tooltip: size(today) },
    { id: "week", title: "Last 7 Days", value: String(sum(week, filesOf)), tooltip: size(week) },
    {
      id: "history",
      title: "In History",
      value: String(sum(done, filesOf)),
      tooltip: `${done.length} download${done.length === 1 ? "" : "s"} in Download History.`,
    },
  ];
  if (bytes(done) > 0) {
    stats.push({ id: "size", title: "Saved in History", value: formatBytes(bytes(done)) });
  }
  return stats;
}
