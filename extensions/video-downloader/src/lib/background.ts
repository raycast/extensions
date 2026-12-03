import { randomUUID } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { environment } from "@raycast/api";

export const REAL_DOWNLOAD_MARKER = "real-download: ";

export type DownloadState =
  "starting" | "downloading" | "finalizing" | "completed" | "failed" | "cancelled" | "interrupted";

export type DownloadProgress = {
  percent: number;
  downloadedBytes: number;
  totalBytes: number;
  speed: number;
  eta: number;
};

export type DownloadStatus = {
  schema: 1;
  id: string;
  url: string;
  title: string;
  medium: string;
  outputTemplate: string;
  videoId?: string;
  state: DownloadState;
  runnerPid?: number;
  runnerStartTime?: string;
  ytdlpPid?: number;
  startedAt: string;
  updatedAt: string;
  progress?: DownloadProgress;
  outputPath?: string;
  logPath: string;
  statusPath: string;
  cancelPath: string;
  exitCode?: number | null;
  error?: string | null;
  warning?: string | null;
  realDownloads?: number;
  skippedDownloads?: number;
  skippedAll?: boolean;
  lastHeartbeatAt?: string;
};

const TERMINAL_STATES = new Set<DownloadState>(["completed", "failed", "cancelled", "interrupted"]);
const RUNNER_HEARTBEAT_STALE_MS = 30_000;

export function isTerminalState(state: DownloadState): boolean {
  return TERMINAL_STATES.has(state);
}

export function getDownloadsDir(): string {
  const dir = path.join(environment.supportPath, "downloads");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function pathsForId(id: string) {
  const dir = getDownloadsDir();
  return {
    statusPath: path.join(dir, `${id}.json`),
    logPath: path.join(dir, `${id}.log`),
    cancelPath: path.join(dir, `${id}.cancel`),
  };
}

function writeStatusAtomic(statusPath: string, status: DownloadStatus): void {
  const tmp = `${statusPath}.write.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(status, null, 2));
  fs.renameSync(tmp, statusPath);
}

export function readDownloadStatus(id: string): DownloadStatus | undefined {
  const { statusPath } = pathsForId(id);
  try {
    return JSON.parse(fs.readFileSync(statusPath, "utf8")) as DownloadStatus;
  } catch {
    return undefined;
  }
}

export function listDownloadStatuses(): DownloadStatus[] {
  const dir = getDownloadsDir();
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json"));
  const statuses: DownloadStatus[] = [];
  for (const file of files) {
    try {
      const status = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")) as DownloadStatus;
      statuses.push(status);
    } catch {
      // skip corrupt
    }
  }
  return statuses.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export function removeDownloadStatus(id: string): void {
  const { statusPath, logPath, cancelPath } = pathsForId(id);
  for (const p of [statusPath, logPath, cancelPath]) {
    try {
      fs.unlinkSync(p);
    } catch {
      // ignore
    }
  }
}

export function clearFinishedDownloadStatuses(): number {
  let removed = 0;
  for (const status of listDownloadStatuses()) {
    if (isTerminalState(status.state)) {
      removeDownloadStatus(status.id);
      removed++;
    }
  }
  return removed;
}

function getProcessStartTime(pid: number): string | undefined {
  if (process.platform === "win32") return undefined;
  try {
    return execFileSync("ps", ["-o", "lstart=", "-p", String(pid)], { encoding: "utf8" }).trim() || undefined;
  } catch {
    return undefined;
  }
}

export function isProcessAlive(pid: number | undefined, expectedStartTime?: string): boolean {
  if (!pid || pid <= 0) return false;
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  if (expectedStartTime && process.platform !== "win32") {
    const current = getProcessStartTime(pid);
    if (current && current !== expectedStartTime) return false;
  }
  return true;
}

/** On Windows, runner PID reuse makes signal 0 unreliable — use runner heartbeats instead. */
function isDownloadRunnerAlive(status: DownloadStatus): boolean {
  if (process.platform === "win32") {
    const heartbeat = status.lastHeartbeatAt ?? status.updatedAt;
    const age = Date.now() - Date.parse(heartbeat);
    return age >= 0 && age < RUNNER_HEARTBEAT_STALE_MS;
  }
  return isProcessAlive(status.runnerPid, status.runnerStartTime);
}

export function killDownloadTree(runnerPid: number | undefined): void {
  if (process.platform === "win32") return;
  if (!runnerPid) return;
  try {
    try {
      process.kill(-runnerPid, "SIGINT");
    } catch {
      process.kill(runnerPid, "SIGINT");
    }
  } catch {
    try {
      process.kill(runnerPid, "SIGKILL");
    } catch {
      // ignore
    }
  }
}

export function reconcileDownloadStatus(status: DownloadStatus): DownloadStatus {
  if (isTerminalState(status.state)) return status;
  if (isDownloadRunnerAlive(status)) return status;

  const next: DownloadStatus = {
    ...status,
    state: "interrupted",
    updatedAt: new Date().toISOString(),
    error: status.error ?? "Download process ended unexpectedly",
  };
  if (status.outputPath && fs.existsSync(status.outputPath)) {
    next.error = "Process ended before reporting completion; output file may be complete";
  }
  writeStatusAtomic(status.statusPath, next);
  return next;
}

export function reconcileDownloads(): DownloadStatus[] {
  return listDownloadStatuses().map(reconcileDownloadStatus);
}

function outputConflictKey(outputTemplate: string, videoId?: string): string {
  if (!videoId) return outputTemplate;
  return outputTemplate.replaceAll("%(id)s", videoId);
}

function findConflictingDownload(outputTemplate: string, videoId: string): DownloadStatus | undefined {
  const key = outputConflictKey(outputTemplate, videoId);
  return listDownloadStatuses().find((s) => {
    if (isTerminalState(s.state) || !isDownloadRunnerAlive(s)) return false;
    return outputConflictKey(s.outputTemplate, s.videoId) === key;
  });
}

export type StartBackgroundDownloadInput = {
  url: string;
  title: string;
  medium: string;
  ytdlpPath: string;
  args: string[];
  env: NodeJS.ProcessEnv;
  outputTemplate: string;
  videoId: string;
};

export type StartBackgroundDownloadResult =
  { ok: true; id: string } | { ok: false; reason: "conflict" | "spawn"; message: string };

export function startBackgroundDownload(input: StartBackgroundDownloadInput): StartBackgroundDownloadResult {
  const conflict = findConflictingDownload(input.outputTemplate, input.videoId);
  if (conflict) {
    return {
      ok: false,
      reason: "conflict",
      message: `A download with the same output path is already running (${conflict.title}).`,
    };
  }

  const id = randomUUID();
  const { statusPath, logPath, cancelPath } = pathsForId(id);
  const now = new Date().toISOString();

  const runnerPath = path.join(environment.assetsPath, "runner.cjs");
  if (!fs.existsSync(runnerPath)) {
    return { ok: false, reason: "spawn", message: `Runner not found at ${runnerPath}` };
  }

  const initial: DownloadStatus = {
    schema: 1,
    id,
    url: input.url,
    title: input.title,
    medium: input.medium,
    outputTemplate: input.outputTemplate,
    videoId: input.videoId,
    state: "starting",
    startedAt: now,
    updatedAt: now,
    logPath,
    statusPath,
    cancelPath,
    exitCode: null,
    error: null,
  };
  writeStatusAtomic(statusPath, initial);

  let child;
  try {
    child = spawn(process.execPath, [runnerPath], {
      detached: true,
      stdio: ["pipe", "ignore", "ignore"],
      env: process.env,
      windowsHide: true,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    writeStatusAtomic(statusPath, {
      ...initial,
      state: "failed",
      error: message,
      updatedAt: new Date().toISOString(),
    });
    return { ok: false, reason: "spawn", message };
  }

  const payload = {
    id,
    statusPath,
    logPath,
    cancelPath,
    ytdlpPath: input.ytdlpPath,
    args: input.args,
    env: input.env as Record<string, string>,
    title: input.title,
    medium: input.medium,
  };

  if (!child.stdin) {
    writeStatusAtomic(statusPath, {
      ...initial,
      state: "failed",
      error: "Could not write to download runner",
      updatedAt: new Date().toISOString(),
    });
    return { ok: false, reason: "spawn", message: "Could not write to download runner" };
  }
  const startedAtMs = Date.now();
  let stdinFailed = false;
  const markStdinFailed = (err: Error) => {
    stdinFailed = true;
    writeStatusAtomic(statusPath, {
      ...initial,
      runnerPid: child.pid,
      state: "failed",
      error: err.message,
      updatedAt: new Date().toISOString(),
    });
  };
  child.stdin.on("error", markStdinFailed);
  try {
    child.stdin.write(
      JSON.stringify({
        ...payload,
        watchDirectory: path.dirname(input.outputTemplate),
        outputTemplate: input.outputTemplate,
        startedAtMs,
      }),
    );
    child.stdin.end();
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    if (!stdinFailed) markStdinFailed(error);
    return { ok: false, reason: "spawn", message: error.message };
  }
  child.unref();

  if (!stdinFailed) {
    const runnerStartTime = getProcessStartTime(child.pid!);
    writeStatusAtomic(statusPath, {
      ...initial,
      runnerPid: child.pid,
      runnerStartTime,
      updatedAt: new Date().toISOString(),
    });
  }

  child.on("error", (err) => {
    writeStatusAtomic(statusPath, {
      ...initial,
      runnerPid: child.pid,
      state: "failed",
      error: err.message,
      updatedAt: new Date().toISOString(),
    });
  });

  return { ok: true, id };
}

export function cancelBackgroundDownload(id: string): void {
  const status = readDownloadStatus(id);
  if (!status || isTerminalState(status.state)) return;
  try {
    fs.writeFileSync(status.cancelPath, "1");
  } catch {
    // ignore
  }
  // Write terminal state from the extension so the UI settles even if the runner is gone.
  writeStatusAtomic(status.statusPath, {
    ...status,
    state: "cancelled",
    error: null,
    updatedAt: new Date().toISOString(),
  });
  // On Windows the extension must not taskkill by stored runner PID (reuse). The runner
  // watches the cancel file and kills its own yt-dlp tree.
  if (process.platform !== "win32") {
    killDownloadTree(status.runnerPid);
  }
}

export function downloadListSignature(statuses: DownloadStatus[]): string {
  return statuses
    .map((s) => {
      const p = s.progress;
      const percentKey = p && p.totalBytes > 0 ? String(Math.floor(p.percent)) : "";
      const mbKey =
        p && p.downloadedBytes > 0 && !(p.totalBytes > 0) ? (p.downloadedBytes / 1024 / 1024).toFixed(1) : "";
      return `${s.id}:${s.state}:${percentKey}:${mbKey}:${p?.totalBytes ?? ""}`;
    })
    .join("|");
}

export function formatProgressMessage(status: DownloadStatus): string {
  if (status.state === "finalizing") return "Finalizing...";
  const progress = status.progress;
  if (progress) {
    if (progress.totalBytes > 0) return `${Math.floor(progress.percent)}%`;
    if (progress.downloadedBytes > 0) {
      return `${(progress.downloadedBytes / 1024 / 1024).toFixed(1)} MB`;
    }
  }
  return status.state === "starting" ? "Starting..." : "0%";
}
