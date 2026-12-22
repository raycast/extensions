import fs from "node:fs";
import path from "node:path";
import {
  clearStatus,
  isCommandStatus,
  isDownloadError,
  isTerminal,
  killDownload,
  listStatuses,
  readStatus,
  reconcile,
  startCommand,
  withStatusLock,
} from "@chrismessina/raycast-downloader";
import { getYtdlpEnv, isMac, isNoisyWarning } from "../utils.js";
import {
  buildDownloadArgv,
  downloadId,
  lastWarning,
  staleHeartbeat,
  type Download,
  type DownloadMeta,
} from "./download-status.js";

// Background downloads run in the downloader package's detached helper, which
// outlives the command and reports through a status file per download.

export type StartBackgroundDownloadInput = DownloadMeta & {
  ytdlPath: string;
  // yt-dlp options, without any progress or print flags: the package adds its own.
  options: string[];
  // What downloadTarget() returned: the URL, after any options that go with it.
  target: string[];
  // The download folder, which yt-dlp runs in: it expands variables in a path
  // given in -o or -P, so a folder name with "$" in it must stay out of both.
  folder: string;
  // The file name template, relative to the folder.
  outputTemplate: string;
  videoId: string;
};

export type StartBackgroundDownloadResult =
  { ok: true; id: string } | { ok: false; reason: "conflict" | "spawn"; message: string };

// Ids this command is in the middle of starting. The package refuses a second
// start once the first has a status on disk, which takes a moment (longer on
// Windows); until then a second press of Download would get past its check.
const starting = new Set<string>();

const ALREADY_RUNNING: StartBackgroundDownloadResult = {
  ok: false,
  reason: "conflict",
  message: "This file is already being downloaded.",
};

export async function startBackgroundDownload(
  input: StartBackgroundDownloadInput,
): Promise<StartBackgroundDownloadResult> {
  const id = downloadId(path.join(input.folder, input.outputTemplate), input.videoId);
  const { PYTHONUNBUFFERED, PATH } = getYtdlpEnv(input.ytdlPath);
  if (starting.has(id)) return ALREADY_RUNNING;
  starting.add(id);
  try {
    fs.mkdirSync(input.folder, { recursive: true });
    await startCommand({
      id,
      argv: buildDownloadArgv(input.ytdlPath, input.options, input.target),
      cwd: input.folder,
      filename: input.title,
      // Merged over the helper's own environment, which it inherits from Raycast.
      env: { PYTHONUNBUFFERED, PATH },
      progress: { kind: "ytdlp" },
      meta: { url: input.url, title: input.title, medium: input.medium },
      notifyOnFinish: { title: "Video Downloader", enabled: isMac },
    });
    return { ok: true, id };
  } catch (error) {
    if (isDownloadError(error) && error.code === "conflict") return ALREADY_RUNNING;
    return { ok: false, reason: "spawn", message: error instanceof Error ? error.message : String(error) };
  } finally {
    starting.delete(id);
  }
}

export function readBackgroundDownload(id: string): Download | undefined {
  const status = readStatus(id);
  return status && isCommandStatus(status) ? status : undefined;
}

// Stops a download and everything it started. Resolves to whether it is no
// longer running; false means the process could not be stopped.
export async function cancelBackgroundDownload(id: string): Promise<boolean> {
  const before = readStatus(id);
  if (!before || isTerminal(before.state)) return true;
  // The pid pins the cancel to this attempt, so it cannot reach a retry that
  // took over the id while this one was shutting down.
  let killed = false;
  try {
    killed = await killDownload({ id, pid: before.pid });
  } catch {
    // Whether it stopped is read from the status below.
  }
  const after = readStatus(id);
  if (!after || isTerminal(after.state)) return true;
  // A waiting item names the queue's process until its own takes over, so for
  // one a new pid can mean that it started.
  if (isCommandStatus(before) && before.queued) return killed;
  return after.pid !== before.pid;
}

// When each quiet download was first seen with a stale heartbeat, in seconds
// of this process's uptime.
const staleSince = new Map<string, number>();

function reconcileIfAbandoned(status: Download): Download {
  if (isTerminal(status.state)) {
    staleSince.delete(status.id);
    return status;
  }
  const decision = staleHeartbeat({
    heartbeatAgeMs: Date.now() - status.heartbeatAt,
    suspectSinceSec: staleSince.get(status.id),
    nowSec: process.uptime(),
  });
  if (decision.suspectSinceSec === undefined) staleSince.delete(status.id);
  else staleSince.set(status.id, decision.suspectSinceSec);
  if (!decision.reconcile) return status;
  try {
    // Checks the helper by process identity; a live one comes back unchanged.
    const reconciled = reconcile(status);
    return isCommandStatus(reconciled) ? reconciled : status;
  } catch {
    return status;
  }
}

export function listBackgroundDownloads(): Download[] {
  return listStatuses()
    .filter(isCommandStatus)
    .map(reconcileIfAbandoned)
    .sort((a, b) => b.startedAt - a.startedAt);
}

// Removes a finished download's entry and logs.
export function removeBackgroundDownload(id: string): boolean {
  return withStatusLock(id, undefined, () => {
    const current = readStatus(id);
    if (current && !isTerminal(current.state)) return false;
    clearStatus(id);
    return true;
  });
}

export function clearFinishedBackgroundDownloads(): number {
  let removed = 0;
  for (const status of listStatuses()) {
    if (isCommandStatus(status) && isTerminal(status.state) && removeBackgroundDownload(status.id)) removed++;
  }
  return removed;
}

// yt-dlp's stderr for a download, which is where it explains a failure.
export function readDownloadLogs(status: Download): string {
  try {
    return fs.readFileSync(status.stderrPath, "utf8");
  } catch {
    return "";
  }
}

// Returns a reader for a download's latest yt-dlp warning that only opens the
// log again after it has changed.
export function createWarningReader(): (status: Download) => string | undefined {
  let seenMtimeMs = -1;
  let warning: string | undefined;
  return (status) => {
    try {
      const { mtimeMs } = fs.statSync(status.stderrPath);
      if (mtimeMs !== seenMtimeMs) {
        seenMtimeMs = mtimeMs;
        warning = lastWarning(fs.readFileSync(status.stderrPath, "utf8"), isNoisyWarning);
      }
    } catch {
      // No log yet.
    }
    return warning;
  };
}
