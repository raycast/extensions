import path from "node:path";
import { isTerminal } from "@chrismessina/raycast-downloader";
import {
  downloadMeta,
  isInterrupted,
  isUntracked,
  siteName,
  summarizeItems,
  type Download,
} from "./download-status.js";
import { isAudioFile } from "./thumbnail-files.js";
import type { VideoVariant } from "./variant-suffix.js";

// What Download History says about its rows. Nothing here touches Raycast or the disk.

const PLAYLIST_ACCESSORY_LENGTH = 20;

export const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;
const countAre = (count: number, state: string) => `${count} ${count === 1 ? "is" : "are"} ${state}`;

// A finished file's format, such as MP4.
export function formatTag(status: Download): string | undefined {
  return (
    path
      .extname(status.outputPath ?? "")
      .slice(1)
      .toUpperCase() || undefined
  );
}

// The sidebar's Format row: the file type, then the codec and height read
// from the file, since a VP9 MP4 and an H.264 one look alike otherwise.
export function formatText(tag: string | undefined, video: VideoVariant | undefined): string | undefined {
  if (!tag) return undefined;
  return [tag, video?.codec, video?.height && `${video.height}p`].filter(Boolean).join(" · ");
}

// Whether a download is audio: what was asked for, else its file type, as
// records from before the medium was stored have none.
export function isAudioDownload(status: Download): boolean {
  return downloadMeta(status).medium === "Audio" || isAudioFile(status.outputPath ?? "");
}

// What opening a finished file opens: a video, unless it's audio.
export function openTitle(status: Download): "Open Video" | "Open Audio File" {
  return isAudioDownload(status) ? "Open Audio File" : "Open Video";
}

export function playlistAccessory(title: string): string {
  const characters = [...title];
  if (characters.length <= PLAYLIST_ACCESSORY_LENGTH) return title;
  return `${characters.slice(0, PLAYLIST_ACCESSORY_LENGTH).join("").trimEnd()}…`;
}

export function rowKeywords(status: Download): string[] {
  const { url, playlist } = downloadMeta(status);
  return [url, url && siteName(url), playlist?.title, playlist?.url, formatTag(status)?.toLowerCase()].filter(
    (keyword): keyword is string => Boolean(keyword),
  );
}

// Waiting in a batch's queue. It has no process of its own yet, and no log.
export function isQueued(status: Download): boolean {
  return status.state === "starting" && status.queued === true;
}

export function stateLabel(status: Download, canceling: boolean): string {
  if (!isTerminal(status.state) && canceling) return "Canceling";
  switch (status.state) {
    case "starting":
      return isQueued(status) ? "Queued" : "Starting";
    case "downloading":
      return "Downloading";
    case "finalizing":
      return "Finalizing";
    case "completed":
      return summarizeItems(status).allSkipped ? "Already downloaded" : "Completed";
    case "failed":
      return isInterrupted(status) ? "Interrupted" : "Failed";
    case "cancelled":
      return isUntracked(status) ? "Not Tracked" : "Canceled";
    default:
      return status.state;
  }
}

// A row with no stored position goes last.
export function byBatchIndex(a: Download, b: Download): number {
  const index = (status: Download) => downloadMeta(status).batch?.index ?? Number.MAX_SAFE_INTEGER;
  return index(a) - index(b);
}

// Running downloads, newest first, then waiting ones in the order they will
// start. Rows queued together are often written in the same millisecond.
export function activeOrder(active: Download[]): Download[] {
  return [
    ...active.filter((status) => !isQueued(status)).sort((a, b) => b.startedAt - a.startedAt),
    ...active.filter(isQueued).sort((a, b) => a.startedAt - b.startedAt || byBatchIndex(a, b)),
  ];
}

export function isWebUrl(url: string): boolean {
  return /^https?:\/\//i.test(url) && URL.canParse(url);
}

export function batchProgress(statuses: Download[]): {
  done: number;
  total: number;
  failed: Download[];
  finished: boolean;
} {
  return {
    done: statuses.filter(({ state }) => state === "completed").length,
    total: statuses.length,
    failed: statuses.filter(({ state }) => state === "failed"),
    finished: statuses.every(({ state }) => isTerminal(state)),
  };
}

// "Audio File" when every download is audio, else "Video".
function mediaWord(statuses: Download[]): "Audio File" | "Video" {
  return statuses.length > 0 && statuses.every((status) => downloadMeta(status).medium === "Audio")
    ? "Audio File"
    : "Video";
}

// The playlist's title when every download is from the same one.
export function batchPlaylist(statuses: Download[]): string | undefined {
  const [first, ...rest] = statuses.map((status) => downloadMeta(status).playlist);
  const isOnePlaylist = first && rest.every((other) => other?.title === first.title && other.url === first.url);
  return isOnePlaylist ? first.title : undefined;
}

// The playlist's title, else a count such as "10 videos".
export function batchName(statuses: Download[]): string {
  return batchPlaylist(statuses) ?? plural(statuses.length, mediaWord(statuses).toLowerCase());
}

// The batch a widget asks Download History to show.
export function launchedBatch(context: { batchId?: unknown } | undefined): string | undefined {
  return typeof context?.batchId === "string" && context.batchId ? context.batchId : undefined;
}

export function batchTitle(statuses: Download[]): string {
  const { done, total } = batchProgress(statuses);
  return `${batchName(statuses)} · ${done} of ${total} downloaded`;
}

export function cancelAllQuestion(active: Download[]): { title: string; message: string } {
  const waiting = active.filter(isQueued).length;
  const running = active.length - waiting;
  const counts = [running && countAre(running, "running"), waiting && countAre(waiting, "waiting")].filter(Boolean);
  return {
    title: `Cancel ${plural(active.length, "download")}?`,
    message: `${counts.join(" and ")}. Finished files stay.`,
  };
}

// What Cancel All did, read from the status each download ended with, and from
// whether the cancel stopped it: a retry can have taken over its id since. One
// whose entry is gone by then counts as nothing. `problems` has a line for each one
// that may still be running.
export function cancelOutcome(results: { download: Download; after?: Download; stopped: boolean }[]): {
  title: string;
  message: string;
  problems: string;
} {
  let canceled = 0;
  let completed = 0;
  let failed = 0;
  const problems: string[] = [];
  for (const { download, after, stopped } of results) {
    if (!after) continue;
    const { title } = downloadMeta(download);
    if (!isTerminal(after.state)) {
      if (stopped) canceled += 1;
      else problems.push(`${title}: The download could not be stopped and is still running.`);
    } else if (isUntracked(after)) problems.push(`${title}: ${after.error?.message}`);
    else if (after.state === "completed") completed += 1;
    else if (after.state === "failed") failed += 1;
    else canceled += 1;
  }
  const title = problems.length
    ? `Could Not Cancel ${plural(problems.length, "Download")}`
    : canceled
      ? `Canceled ${plural(canceled, "Download")}`
      : "No Downloads Canceled";
  return {
    title,
    message: [
      problems.length && canceled && `${canceled} canceled`,
      completed && `${completed} had already finished`,
      failed && `${failed} had already failed`,
    ]
      .filter(Boolean)
      .join(", "),
    problems: problems.join("\n"),
  };
}

// What a retry of these rows did. `problems` has a line for each one that didn't start.
export function retryOutcome(
  rows: Download[],
  result: { started: string[]; conflicts: string[]; failed: { id: string; message: string }[] },
): { title: string; message: string; problems: string } {
  const started = result.started.length;
  const conflicts = result.conflicts.length;
  const failed = result.failed.length;
  const titles = new Map(rows.map((row) => [row.id, downloadMeta(row).title]));
  const word = mediaWord(rows);
  const title = failed
    ? `Couldn't Read ${plural(failed, word)}`
    : started
      ? `Started ${plural(started, word)}`
      : "Already Running";
  return {
    title,
    message: [failed && started && `${started} started`, conflicts && countAre(conflicts, "already running")]
      .filter(Boolean)
      .join(", "),
    problems: [
      ...result.conflicts.map((id) => `${titles.get(id)}: Already running`),
      ...result.failed.map(({ id, message }) => `${titles.get(id)}: ${message}`),
    ].join("\n"),
  };
}
