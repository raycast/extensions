import { createHash } from "node:crypto";
import { formatProgressLine, ytdlpProgressArgs, type CommandStatus } from "@chrismessina/raycast-downloader";

// Pure helpers over the status the downloader package writes for a background
// yt-dlp run. Nothing here touches Raycast or the disk.

export type Download = CommandStatus;

export type DownloadMeta = { url: string; title: string; medium: string };

// One id per output file. The package refuses to start a second live run
// under an id, which is what keeps two downloads from writing the same file.
// The extension is left out, as yt-dlp only picks it once the format is known.
export function downloadId(outputTemplate: string, videoId: string): string {
  const output = outputTemplate.replaceAll("%(id)s", videoId);
  return `vd-${createHash("sha256").update(output).digest("hex").slice(0, 32)}`;
}

// `target` ends with the URL and may start with options (an embedded video's
// --referer); those move ahead of the progress preset, which must come last.
export function buildDownloadArgv(ytdlPath: string, options: string[], target: string[]): [string, ...string[]] {
  const url = target.at(-1);
  if (!url) throw new Error("No URL to download");
  return [ytdlPath, ...options, ...target.slice(0, -1), ...ytdlpProgressArgs(), url];
}

export function downloadMeta(status: Download): DownloadMeta {
  const text = (value: unknown) => (typeof value === "string" && value ? value : undefined);
  return {
    url: text(status.meta?.url) ?? "",
    title: text(status.meta?.title) ?? status.filename,
    medium: text(status.meta?.medium) ?? "Video",
  };
}

// The site a URL is from, short enough for a list row. The form accepts a URL
// with no "https://", so one may be missing here.
export function siteName(url: string): string {
  const full = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  return URL.canParse(full) ? new URL(full).hostname.replace(/^www\./, "") : url;
}

// How many items this run fetched and how many were already on disk. yt-dlp
// reports a final path for both kinds, so the fetched ones are the difference.
export function summarizeItems(status: Download): { downloaded: number; skipped: number; allSkipped: boolean } {
  const skipped = status.itemsSkipped ?? 0;
  const downloaded = Math.max(0, (status.outputPaths?.length ?? 0) - skipped);
  return { downloaded, skipped, allSkipped: skipped > 0 && downloaded === 0 };
}

export function lastWarning(stderr: string, isNoise: (line: string) => boolean = () => false): string | undefined {
  return stderr
    .split(/\r?\n/)
    .map((line) => line.trim())
    .reverse()
    .find((line) => line.startsWith("WARNING:") && !isNoise(line));
}

export function progressPercent(status: Download): number | undefined {
  if (!status.totalBytes || status.totalBytes <= 0) return undefined;
  return Math.min(100, Math.max(0, Math.floor((status.bytesDownloaded / status.totalBytes) * 100)));
}

// Before yt-dlp reports its first byte there is no size and no count, and the
// package's line would read "0 B" until the transfer starts.
function notStarted(status: Download): string | undefined {
  if (status.state === "starting") return "Starting in background…";
  if (status.state !== "downloading" || status.bytesDownloaded > 0 || (status.totalBytes ?? 0) > 0) return undefined;
  return `${itemPosition(status)}Starting download…`;
}

// "2 of 5 · " while a playlist runs; nothing for a single video.
function itemPosition(status: Download): string {
  return status.itemCount && status.itemCount > 1 && status.itemIndex
    ? `${status.itemIndex} of ${status.itemCount} · `
    : "";
}

export function toastProgressText(status: Download): string {
  return notStarted(status) ?? formatProgressLine(status);
}

// The Downloads list's progress text. Speed and ETA are left out so a row
// only changes when its percentage or byte count does.
export function listProgressText(status: Download): string {
  return (
    notStarted(status) ??
    formatProgressLine({
      bytesDownloaded: status.bytesDownloaded,
      totalBytes: status.totalBytes,
      itemIndex: status.itemIndex,
      itemCount: status.itemCount,
      state: status.state,
    })
  );
}

// What a running download adds to the console: each new state once, and the
// progress of the current item at every 10%. Call it with every status update.
export function createProgressLog(): (status: Download) => { state?: string; progress?: string } {
  let lastState: string | undefined;
  let lastStep = -1;
  let lastItem: number | undefined;
  return (status) => {
    const entry: { state?: string; progress?: string } = {};
    if (status.state !== lastState) {
      lastState = status.state;
      entry.state = status.state;
    }
    if (status.itemIndex !== lastItem) {
      lastItem = status.itemIndex;
      lastStep = -1;
    }
    const percent = status.state === "downloading" ? progressPercent(status) : undefined;
    if (percent !== undefined && Math.floor(percent / 10) > lastStep) {
      lastStep = Math.floor(percent / 10);
      entry.progress = `${itemPosition(status)}${lastStep * 10}%`;
    }
    return entry;
  };
}

// The helper process ended without recording an outcome.
export function isInterrupted(status: Download): boolean {
  return status.state === "failed" && (status.error?.code === "interrupted" || status.error?.code === "runner_failed");
}

// The package could not prove which process owns the download, so it stopped
// tracking it without stopping it. It records that as a cancel with a reason.
export function isUntracked(status: Download): boolean {
  return status.state === "cancelled" && Boolean(status.error); // us-english-ok: the package's state name
}

const HEARTBEAT_STALE_MS = 10_000;
const STALE_GRACE_SEC = 5;

// Whether a run whose heartbeat has gone quiet should be handed to the
// package's reconcile. Sleep freezes the heartbeat while the helper is still
// there, so a stale heartbeat counts only once it has stayed stale for a few
// seconds of this process's own running time.
export function staleHeartbeat(input: { heartbeatAgeMs: number; suspectSinceSec?: number; nowSec: number }): {
  reconcile: boolean;
  suspectSinceSec?: number;
} {
  if (input.heartbeatAgeMs < HEARTBEAT_STALE_MS) return { reconcile: false };
  const since = input.suspectSinceSec ?? input.nowSec;
  return { reconcile: input.nowSec - since >= STALE_GRACE_SEC, suspectSinceSec: since };
}

// What the Downloads list shows for its rows, so a poll that changes nothing
// visible does not re-render.
export function downloadListSignature(statuses: Download[]): string {
  return statuses
    .map((s) => [s.id, s.pid, s.state, listProgressText(s), s.outputPath ?? "", s.error?.message ?? ""].join(":"))
    .join("|");
}
