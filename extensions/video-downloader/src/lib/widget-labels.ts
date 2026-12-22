import { isTerminal } from "@chrismessina/raycast-downloader";
import { differenceInCalendarDays } from "date-fns";
import {
  downloadMeta,
  failureText,
  listProgressText,
  progressPercent,
  toastProgressText,
  type Download,
} from "./download-status.js";
import {
  activeOrder,
  batchName,
  batchPlaylist,
  batchProgress,
  isAudioDownload,
  isQueued,
  stateLabel,
} from "./history-labels.js";

// What the widgets show for each download. Nothing here touches Raycast or the disk.

// The most items Raycast takes for one card.
const MAX_ITEMS = 12;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function formatAge(time: number, now: number): string {
  const age = now - time;
  if (age < MINUTE) return "now";
  if (age < HOUR) return `${Math.floor(age / MINUTE)}m`;
  if (age < DAY) return `${Math.floor(age / HOUR)}h`;
  const days = differenceInCalendarDays(now, time);
  if (days <= 1) return "Yesterday";
  return days < 14 ? `${days}d` : `${Math.floor(days / 7)}w`;
}

// Running downloads, then the latest to finish. Waiting ones are left out, as
// a batch of them would push everything else off the card.
const finishedAt = (status: Download) => status.finishedAt ?? status.startedAt;

export function recentDownloads(downloads: Download[]): Download[] {
  return [
    ...activeOrder(downloads.filter((status) => !isTerminal(status.state) && !isQueued(status))),
    ...downloads.filter((status) => isTerminal(status.state)).sort((a, b) => finishedAt(b) - finishedAt(a)),
  ].slice(0, MAX_ITEMS);
}

// A mark stands in for words the card has no room for: whether a finished
// file is a video or an audio file, is missing, or failed.
export type Mark = "video" | "audio" | "missing" | "failed";
export type RecentText = { text?: string; mark?: Mark; tooltip?: string };

export function recentText(status: Download, fileExists: boolean, now: number): RecentText {
  if (status.state === "failed") return { mark: "failed", tooltip: failureText(status) };
  if (status.state === "completed") {
    if (!fileExists) return { mark: "missing", tooltip: "File not found" };
    const mark = isAudioDownload(status) ? "audio" : "video";
    return { mark, tooltip: `Downloaded ${ago(finishedAt(status), now)}` };
  }
  const percent = status.state === "downloading" ? progressPercent(status) : undefined;
  return { text: percent === undefined ? stateLabel(status, false) : `${percent}%` };
}

export type GaugeReading = { value: string; fraction?: number; subtitle?: string };

export function gaugeReading(status: Download): GaugeReading {
  if (isQueued(status)) return { value: "Waiting", fraction: 0 };
  if (status.state === "starting") return { value: "Starting", fraction: 0 };
  if (status.state === "finalizing") return { value: "100%", fraction: 1, subtitle: "Finalizing" };
  const percent = progressPercent(status);
  return percent === undefined
    ? { value: listProgressText(status), subtitle: toastProgressText(status) }
    : { value: `${percent}%`, fraction: percent / 100, subtitle: toastProgressText(status) };
}

export type Outcome = "done" | "failed" | "canceled";

// A ring with an icon shows its value and subtitle beside it, and its title only
// in the tooltip, so the name goes in the subtitle.
export type StatusGauge =
  | { kind: "running"; id: string; status: Download; reading: GaugeReading }
  | {
      kind: "batch";
      id: string;
      batchId: string;
      value: string;
      subtitle: string;
      fraction: number;
      mark?: Outcome;
      tooltip?: string;
    }
  | { kind: "last"; id: string; status: Download; mark: Outcome; value: string; subtitle: string; tooltip: string };

const OUTCOME_WORDS: Record<Outcome, string> = { done: "Downloaded", failed: "Failed", canceled: "Canceled" };

const outcome = (status: Download): Outcome =>
  status.state === "completed" ? "done" : status.state === "failed" ? "failed" : "canceled";

const finishedTooltip = (status: Download, now: number) => `Finished ${ago(finishedAt(status), now)}`;

function batchMembers(downloads: Download[], batchId: string | undefined): Download[] {
  const members = batchId ? downloads.filter((status) => downloadMeta(status).batch?.id === batchId) : [];
  return members.length > 1 ? members : [];
}

// What Downloads in Progress shows. While anything runs: a ring per batch with how
// many of it are done, then a ring per running download. A batch's waiting
// downloads are only in its count, so a long batch doesn't fill the card.
// When nothing runs, the last download or batch stays, so a quick one isn't missed.
export function statusGauges(downloads: Download[], now: number): StatusGauge[] {
  const active = downloads.filter((status) => !isTerminal(status.state));
  if (active.length === 0) {
    const [last] = [...downloads].sort((a, b) => finishedAt(b) - finishedAt(a));
    if (!last) return [];
    const batchId = downloadMeta(last).batch?.id;
    const members = batchMembers(downloads, batchId);
    if (batchId && members.length) {
      const { done, total, failed } = batchProgress(members);
      const mark: Outcome = done === total ? "done" : failed.length ? "failed" : "canceled";
      return [
        {
          kind: "batch",
          id: `batch-${batchId}`,
          batchId,
          mark,
          value:
            done === total
              ? `${batchPlaylist(members) ? "Playlist" : "Batch"} Downloaded`
              : `${done} of ${total} Downloaded`,
          subtitle: batchName(members),
          fraction: done / total,
          tooltip: finishedTooltip(last, now),
        },
      ];
    }
    const mark = outcome(last);
    return [
      {
        kind: "last",
        id: last.id,
        status: last,
        mark,
        value: OUTCOME_WORDS[mark],
        subtitle: downloadMeta(last).title,
        tooltip: finishedTooltip(last, now),
      },
    ];
  }
  const batches = [...new Set(activeOrder(active).map((status) => downloadMeta(status).batch?.id))].flatMap(
    (batchId) => {
      const members = batchMembers(downloads, batchId);
      if (!batchId || !members.length) return [];
      const { done, total } = batchProgress(members);
      const value = `${done} of ${total}`;
      return [
        {
          kind: "batch" as const,
          id: `batch-${batchId}`,
          batchId,
          value,
          subtitle: batchName(members),
          fraction: done / total,
        },
      ];
    },
  );
  const counted = new Set(batches.map((gauge) => gauge.batchId));
  const isCounted = (status: Download) => isQueued(status) && counted.has(downloadMeta(status).batch?.id ?? "");
  const running = activeOrder(active.filter((status) => !isCounted(status))).map((status): StatusGauge => ({
    kind: "running",
    id: status.id,
    status,
    reading: gaugeReading(status),
  }));
  return [...batches, ...running].slice(0, MAX_ITEMS);
}

function ago(time: number, now: number): string {
  const age = formatAge(time, now);
  return age === "now" ? "just now" : age === "Yesterday" ? "yesterday" : `${age} ago`;
}
