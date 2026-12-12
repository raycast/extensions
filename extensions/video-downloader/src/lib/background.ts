import { randomUUID } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { environment } from "@raycast/api";
import { evaluateWindowsRunnerLiveness, RUNNER_HEARTBEAT_STALE_MS } from "./runner-liveness.js";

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
  cancelRequested?: boolean;
};

const TERMINAL_STATES = new Set<DownloadState>(["completed", "failed", "cancelled", "interrupted"]);
const WIN_START_TIME_CACHE_MS = 5_000;
const winStartTimeCache = new Map<number, { value: string | undefined; at: number }>();
const heartbeatSuspectUptime = new Map<string, number>();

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

export function removeDownloadStatus(id: string): boolean {
  const current = readDownloadStatus(id);
  // An in-flight job still owns its cancel file. Deleting that file is how a
  // Windows cancel used to be lost while yt-dlp kept running.
  if (current && !isTerminalState(current.state)) return false;
  const { statusPath, logPath, cancelPath } = pathsForId(id);
  for (const p of [statusPath, logPath, cancelPath]) {
    try {
      fs.unlinkSync(p);
    } catch {
      // ignore
    }
  }
  return true;
}

export function clearFinishedDownloadStatuses(): number {
  let removed = 0;
  for (const status of listDownloadStatuses()) {
    if (isTerminalState(status.state) && removeDownloadStatus(status.id)) removed++;
  }
  return removed;
}

function queryProcessStartTime(pid: number): string | undefined {
  if (!Number.isInteger(pid) || pid <= 0) return undefined;
  try {
    if (process.platform === "win32") {
      const output = execFileSync(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          `(Get-Process -Id ${pid}).StartTime.ToUniversalTime().ToString('o')`,
        ],
        { encoding: "utf8", timeout: 4000, windowsHide: true },
      );
      const match = output.match(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})/);
      return match?.[0];
    }
    return (
      execFileSync("ps", ["-o", "lstart=", "-p", String(pid)], { encoding: "utf8", timeout: 4000 }).trim() || undefined
    );
  } catch {
    return undefined;
  }
}

function getProcessStartTime(pid: number): string | undefined {
  if (process.platform !== "win32") return queryProcessStartTime(pid);
  const now = Date.now();
  const cached = winStartTimeCache.get(pid);
  const ttl = cached?.value === undefined ? 1_000 : WIN_START_TIME_CACHE_MS;
  if (cached && now - cached.at < ttl) return cached.value;
  const value = queryProcessStartTime(pid);
  winStartTimeCache.set(pid, { value, at: now });
  return value;
}

function heartbeatAgeMs(status: DownloadStatus): number {
  const heartbeat = status.lastHeartbeatAt ?? status.updatedAt;
  const parsed = Date.parse(heartbeat);
  return Number.isNaN(parsed) ? Number.POSITIVE_INFINITY : Date.now() - parsed;
}

// True when this pid is still the process we spawned. False when it has exited
// or the pid was reused. Undefined when the start time cannot be read.
function windowsSameProcessAlive(status: DownloadStatus): boolean | undefined {
  if (!status.runnerPid) return undefined;
  try {
    process.kill(status.runnerPid, 0);
  } catch {
    return false;
  }
  if (!status.runnerStartTime) return undefined;
  const current = getProcessStartTime(status.runnerPid);
  if (!current) return undefined;
  return current === status.runnerStartTime;
}

function rememberLiveness(id: string, decision: { alive: boolean; suspectUptimeSec?: number }): boolean {
  if (decision.suspectUptimeSec === undefined) heartbeatSuspectUptime.delete(id);
  else heartbeatSuspectUptime.set(id, decision.suspectUptimeSec);
  return decision.alive;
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

function isDownloadRunnerAlive(status: DownloadStatus): boolean {
  if (process.platform !== "win32") {
    return isProcessAlive(status.runnerPid, status.runnerStartTime);
  }
  const age = heartbeatAgeMs(status);
  return rememberLiveness(
    status.id,
    evaluateWindowsRunnerLiveness({
      heartbeatAgeMs: age,
      sameProcessAlive: age < RUNNER_HEARTBEAT_STALE_MS ? undefined : windowsSameProcessAlive(status),
      suspectUptimeSec: heartbeatSuspectUptime.get(status.id),
      nowUptimeSec: process.uptime(),
    }),
  );
}

function backfillRunnerStartTime(status: DownloadStatus): DownloadStatus {
  if (process.platform !== "win32" || !status.runnerPid || status.runnerStartTime) return status;
  if (heartbeatAgeMs(status) >= RUNNER_HEARTBEAT_STALE_MS) return status;
  const runnerStartTime = getProcessStartTime(status.runnerPid);
  if (!runnerStartTime) return status;

  const latest = readDownloadStatus(status.id);
  if (!latest) return status;
  if (latest.runnerStartTime || isTerminalState(latest.state)) return latest;

  const next = { ...latest, runnerStartTime };
  try {
    writeStatusAtomic(latest.statusPath, next);
  } catch {
    return latest;
  }
  return next;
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
  const current = backfillRunnerStartTime(status);
  if (isTerminalState(current.state)) return current;
  if (isDownloadRunnerAlive(current)) return current;

  const latest = readDownloadStatus(current.id);
  if (latest && latest.updatedAt !== current.updatedAt) {
    const filled = backfillRunnerStartTime(latest);
    if (isTerminalState(filled.state) || isDownloadRunnerAlive(filled)) return filled;
  }

  const basis = latest ?? current;
  const canceled = Boolean(basis.cancelRequested);
  const next: DownloadStatus = {
    ...basis,
    state: canceled ? "cancelled" : "interrupted",
    updatedAt: new Date().toISOString(),
    error: canceled ? null : (basis.error ?? "Download process ended unexpectedly"),
  };
  if (!canceled && basis.outputPath && fs.existsSync(basis.outputPath)) {
    next.error = "Process ended before reporting completion; output file may be complete";
  }
  writeStatusAtomic(basis.statusPath, next);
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
  // Stay non-terminal until the runner exits. Marking cancelled here made Remove
  // and Clear Finished delete the cancel file before a Windows runner could see it.
  const latest = readDownloadStatus(id);
  if (!latest || isTerminalState(latest.state)) return;
  writeStatusAtomic(latest.statusPath, {
    ...latest,
    cancelRequested: true,
    updatedAt: new Date().toISOString(),
  });
  // On Windows the extension must not taskkill by stored runner PID (reuse). The runner
  // watches the cancel file and cancelRequested, then kills its own yt-dlp tree.
  if (process.platform !== "win32") {
    killDownloadTree(latest.runnerPid);
  }
}

export function downloadListSignature(statuses: DownloadStatus[]): string {
  return statuses
    .map((s) => {
      const p = s.progress;
      const percentKey = p && p.totalBytes > 0 ? String(Math.floor(p.percent)) : "";
      const mbKey =
        p && p.downloadedBytes > 0 && !(p.totalBytes > 0) ? (p.downloadedBytes / 1024 / 1024).toFixed(1) : "";
      return `${s.id}:${s.state}:${s.cancelRequested ? 1 : 0}:${percentKey}:${mbKey}:${p?.totalBytes ?? ""}`;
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
