"use strict";

const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const REAL_DOWNLOAD_MARKER = "real-download: ";
const TERMINAL_STATES = new Set(["completed", "failed", "cancelled", "interrupted"]);

/** @param {string} statusPath @param {object} patch */
function patchStatus(statusPath, patch) {
  try {
    let current = {};
    try {
      current = JSON.parse(fs.readFileSync(statusPath, "utf8"));
    } catch {
      return;
    }
    // A progress write must not drop a cancel or a finished state recorded while
    // this update was being built. The cancel file is the durable signal.
    try {
      const latest = JSON.parse(fs.readFileSync(statusPath, "utf8"));
      if (latest.cancelRequested) current.cancelRequested = true;
      if (TERMINAL_STATES.has(latest.state) && !(patch.state && TERMINAL_STATES.has(patch.state))) {
        current.state = latest.state;
      }
    } catch {
      // keep the first read
    }
    const next = { ...current, ...patch, updatedAt: new Date().toISOString() };
    if (current.cancelRequested || next.cancelRequested) next.cancelRequested = true;
    try {
      if (fs.existsSync(statusPath.replace(/\.json$/, ".cancel"))) next.cancelRequested = true;
    } catch {
      // ignore
    }
    if (TERMINAL_STATES.has(current.state) && patch.state && !TERMINAL_STATES.has(patch.state)) {
      next.state = current.state;
    }
    if (patch.progress) {
      const prev = current.progress || {};
      const merged = { ...prev, ...patch.progress };
      const prevTotal = Number(prev.totalBytes) || 0;
      const patchTotal = Number(patch.progress.totalBytes) || 0;
      const total = patchTotal > 0 ? patchTotal : prevTotal;
      if (total > 0) {
        merged.totalBytes = total;
        const downloaded = Number(merged.downloadedBytes) || 0;
        if (downloaded > 0) {
          merged.percent = Math.min(100, (downloaded / total) * 100);
        } else if (typeof merged.percent !== "number" || Number.isNaN(merged.percent)) {
          merged.percent = prev.percent ?? 0;
        }
      }
      next.progress = merged;
    }
    const tmp = `${statusPath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2));
    fs.renameSync(tmp, statusPath);
  } catch {
    // Disk full, AV lock, etc. — skip this write; the download should continue.
  }
}

function notifyMac(title, message) {
  if (process.platform !== "darwin") return;
  const safe = (s) => String(s ?? "").replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const { execFile } = require("node:child_process");
  execFile(
    "osascript",
    ["-e", `display notification "${safe(message)}" with title "${safe(title)}"`],
    () => {},
  );
}

function looksLikeFilePath(line) {
  return process.platform === "win32" ? /^[a-zA-Z]:\\/.test(line) : line.startsWith("/");
}

/** @param {import("node:child_process").ChildProcess | null} proc */
function killYtdlp(proc) {
  if (!proc?.pid) return;
  if (process.platform === "win32") {
    const { execFile } = require("node:child_process");
    try {
      execFile("taskkill", ["/T", "/F", "/PID", String(proc.pid)], () => {});
    } catch {
      // ignore
    }
    return;
  }
  try {
    proc.kill("SIGINT");
  } catch {
    // ignore
  }
}

/**
 * @param {{ id: string, statusPath: string, logPath: string, cancelPath: string, ytdlpPath: string, args: string[], env?: Record<string, string>, title?: string, medium?: string, watchDirectory?: string, startedAtMs?: number }} payload
 */
function run(payload) {
  const logStream = fs.createWriteStream(payload.logPath, { flags: "a" });
  logStream.on("error", () => {});
  const log = (line) => {
    try {
      logStream.write(`${line}\n`);
    } catch {
      // ignore
    }
  };

  process.on("uncaughtException", (err) => {
    try {
      log(`[runner] uncaught: ${err instanceof Error ? err.message : String(err)}`);
    } catch {
      // ignore
    }
    patchStatus(payload.statusPath, {
      state: "failed",
      error: err instanceof Error ? err.message : String(err),
    });
    process.exit(1);
  });

  let cancelRequested = false;
  let ytdlp = null;
  let lastErrorLine = "";
  let filePath = "";
  let realDownloads = 0;
  let skippedDownloads = 0;
  let lastProgressWrite = 0;
  let trackingPartPath = "";
  let knownTotalBytes = 0;

  const writeProgress = (fields) => {
    if (fields.state && fields.state !== "downloading") {
      patchStatus(payload.statusPath, fields);
      return;
    }
    const now = Date.now();
    if (now - lastProgressWrite < 450) return;
    lastProgressWrite = now;
    patchStatus(payload.statusPath, fields);
  };

  const partBelongsToJob = (partFileName, outputTemplate) => {
    if (!outputTemplate) return true;
    const base = path.basename(outputTemplate);
    const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    let pattern = "";
    let last = 0;
    const tokenRe = /%\([^)]+\)s/g;
    let match;
    while ((match = tokenRe.exec(base))) {
      pattern += escapeRegex(base.slice(last, match.index));
      pattern += ".*?";
      last = match.index + match[0].length;
    }
    pattern += escapeRegex(base.slice(last));
    const nameCore = partFileName.replace(/\.part$/i, "");
    try {
      return new RegExp(`^${pattern}$`, "i").test(nameCore);
    } catch {
      return false;
    }
  };

  const checkCancel = () => {
    if (cancelRequested) return true;
    try {
      if (fs.existsSync(payload.cancelPath)) {
        cancelRequested = true;
        return true;
      }
    } catch {
      // ignore
    }
    // The cancel file can be removed while this flag remains. Either signal is enough.
    try {
      const status = JSON.parse(fs.readFileSync(payload.statusPath, "utf8"));
      if (status.cancelRequested) {
        cancelRequested = true;
        return true;
      }
    } catch {
      // ignore
    }
    return false;
  };

  const cancelInterval = setInterval(() => {
    if (checkCancel() && ytdlp) killYtdlp(ytdlp);
  }, 250);

  const heartbeatInterval = setInterval(() => {
    patchStatus(payload.statusPath, { lastHeartbeatAt: new Date().toISOString() });
  }, 5000);

  const partWatch =
    payload.watchDirectory &&
    setInterval(() => {
      if (cancelRequested || knownTotalBytes > 0) return;
      try {
        const dir = payload.watchDirectory;
        if (!dir || !fs.existsSync(dir)) return;
        const cutoff = (payload.startedAtMs || 0) - 10_000;
        let bestSize = 0;
        let bestPath = trackingPartPath;

        for (const name of fs.readdirSync(dir)) {
          if (!name.endsWith(".part")) continue;
          if (payload.outputTemplate && !partBelongsToJob(name, payload.outputTemplate)) continue;
          const full = path.join(dir, name);
          const st = fs.statSync(full);
          if (st.mtimeMs < cutoff && full !== trackingPartPath) continue;
          if (st.size > bestSize) {
            bestSize = st.size;
            bestPath = full;
          }
        }

        if (bestSize > 0 && bestPath) {
          trackingPartPath = bestPath;
          writeProgress({
            state: "downloading",
            partialPath: bestPath,
            progress: { downloadedBytes: bestSize },
          });
        }
      } catch {
        // ignore
      }
    }, 1000);

  const onSignal = () => {
    cancelRequested = true;
    if (ytdlp) killYtdlp(ytdlp);
  };
  process.on("SIGINT", onSignal);
  process.on("SIGTERM", onSignal);

  patchStatus(payload.statusPath, {
    state: "starting",
    runnerPid: process.pid,
    lastHeartbeatAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  ytdlp = spawn(payload.ytdlpPath, payload.args, {
    env: { ...process.env, ...payload.env },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });

  patchStatus(payload.statusPath, { ytdlpPid: ytdlp.pid, state: "downloading" });

  const pendingStdoutRef = { value: "" };
  const pendingStderrRef = { value: "" };

  const consumeOutputLine = (line, stream) => {
    const trimmed = line.trim();
    if (!trimmed) return;

    if (trimmed.includes("DLPROGRESS ")) {
      const parts = trimmed.slice(trimmed.indexOf("DLPROGRESS ") + "DLPROGRESS ".length).split(/\s+/);
      const downloadedBytes = Number(parts[0]) || 0;
      const totalBytes = Number(parts[1]) || 0;
      const speed = Number(parts[2]) || 0;
      const eta = Number(parts[3]) || 0;
      if (totalBytes > 0) knownTotalBytes = totalBytes;
      const effectiveTotal = totalBytes > 0 ? totalBytes : knownTotalBytes;
      const percent = effectiveTotal > 0 ? (downloadedBytes / effectiveTotal) * 100 : 0;
      writeProgress({
        state: "downloading",
        progress: {
          percent,
          downloadedBytes,
          ...(effectiveTotal > 0 ? { totalBytes: effectiveTotal } : {}),
          speed,
          eta,
        },
      });
      return;
    }

    const progressMatch = /\[download\]\s+(\d+(?:\.\d+)?)%/.exec(trimmed);
    if (progressMatch) {
      const percent = Number(progressMatch[1]);
      writeProgress({
        state: "downloading",
        progress: { percent },
      });
      return;
    }

    log(`[${stream}] ${trimmed}`);

    if (/\[(Merger|VideoConvertor|VideoRemuxer|Remux|ExtractAudio|Fixup)/i.test(trimmed)) {
      writeProgress({ state: "finalizing" });
      return;
    }

    if (trimmed === `${REAL_DOWNLOAD_MARKER}True`) realDownloads++;
    else if (trimmed === `${REAL_DOWNLOAD_MARKER}False`) skippedDownloads++;
    else if (looksLikeFilePath(trimmed)) filePath = trimmed;

    // Keep in sync with isNoisyWarning in src/utils.ts (runner cannot import it).
    if (trimmed.startsWith("WARNING:") && !/Failed to parse XML/.test(trimmed)) {
      patchStatus(payload.statusPath, { warning: trimmed });
    }

    if (trimmed.startsWith("ERROR:")) lastErrorLine = trimmed;
  };

  const pumpLines = (text, pendingRef, stream) => {
    const combined = pendingRef.value + text;
    const lines = combined.split(/\r?\n|\r/);
    pendingRef.value = lines.pop() ?? "";
    for (const line of lines) consumeOutputLine(line, stream);
  };

  ytdlp.stdout.on("data", (data) => {
    pumpLines(data.toString(), pendingStdoutRef, "stdout");
  });

  ytdlp.stderr.on("data", (data) => {
    pumpLines(data.toString(), pendingStderrRef, "stderr");
  });

  ytdlp.on("close", (code) => {
    clearInterval(cancelInterval);
    clearInterval(heartbeatInterval);
    if (partWatch) clearInterval(partWatch);
    if (pendingStdoutRef.value) consumeOutputLine(pendingStdoutRef.value, "stdout");
    if (pendingStderrRef.value) consumeOutputLine(pendingStderrRef.value, "stderr");
    logStream.end();

    const medium = payload.medium ?? "Video";
    const title = payload.title ?? "Download";

    if (cancelRequested) {
      patchStatus(payload.statusPath, {
        state: "cancelled",
        exitCode: code,
        outputPath: filePath || undefined,
        error: null,
      });
      notifyMac("Video Downloader", `${medium} download cancelled`);
      process.exit(0);
      return;
    }

    if (code !== 0) {
      const reason = code === null ? "yt-dlp was terminated" : `yt-dlp exited with code ${code}`;
      patchStatus(payload.statusPath, {
        state: "failed",
        exitCode: code,
        outputPath: filePath || undefined,
        error: lastErrorLine || reason,
      });
      notifyMac("Video Downloader", `${medium} download failed`);
      process.exit(1);
      return;
    }

    const allSkipped = skippedDownloads > 0 && realDownloads === 0;
    patchStatus(payload.statusPath, {
      state: "completed",
      exitCode: 0,
      outputPath: filePath || undefined,
      error: null,
      skippedAll: allSkipped,
      realDownloads,
      skippedDownloads,
    });
    notifyMac(
      "Video Downloader",
      allSkipped ? `${medium} already on disk` : `${medium} downloaded: ${title}`,
    );
    process.exit(0);
  });

  ytdlp.on("error", (err) => {
    clearInterval(cancelInterval);
    clearInterval(heartbeatInterval);
    if (partWatch) clearInterval(partWatch);
    logStream.end();
    patchStatus(payload.statusPath, {
      state: "failed",
      error: err.message,
    });
    notifyMac("Video Downloader", "Could not start yt-dlp");
    process.exit(1);
  });
}

const chunks = [];
process.stdin.on("data", (c) => chunks.push(c));
process.stdin.on("end", () => {
  try {
    const payload = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!payload?.statusPath || !payload?.ytdlpPath || !Array.isArray(payload.args)) {
      process.exit(1);
      return;
    }
    fs.mkdirSync(path.dirname(payload.statusPath), { recursive: true });
    fs.mkdirSync(path.dirname(payload.logPath), { recursive: true });
    run(payload);
  } catch (err) {
    process.stderr.write(String(err));
    process.exit(1);
  }
});