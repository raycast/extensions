import { environment, getPreferenceValues } from "@raycast/api";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export interface RimPreferences {
  color: string;
  customColor?: string;
  thickness: string;
  glowSeconds: string;
  pulse: boolean;
  sound: string;
  showCountdown?: boolean;
}

export interface RimTimer {
  id: string;
  /** What the user typed as the label; "" when they gave none. */
  name: string;
  /** Display label: the name, or a fallback like "25m timer". */
  label: string;
  durationMs: number;
  startedAt: number;
  endsAt: number;
  /** pid of the timer's shell process (also its process group id). */
  pid: number;
  /** Look settings captured at start, read by the menu bar process. */
  color: string;
  showCountdown: boolean;
}

export type TimerState = "running" | "ringing";

const STORE = path.join(environment.supportPath, "timers.json");

/* ---------- duration parsing ---------- */

/**
 * Accepts: "25" (minutes), "90s", "5m", "10 mins", "1 hour", "1h30m", "1h 30m 10s", "1.5h",
 * "10:00" (mm:ss), "1:05:00" (h:mm:ss).
 * Returns milliseconds, or null if the input can't be understood.
 */
export function parseDuration(input: string): number | null {
  const s = input.trim().toLowerCase();
  if (!s) return null;

  if (/^\d+(\.\d+)?$/.test(s)) {
    return Math.round(parseFloat(s) * 60_000); // bare number = minutes
  }

  if (/^\d+(:\d{1,2}){1,2}$/.test(s)) {
    const parts = s.split(":").map(Number);
    const [h, m, sec] = parts.length === 3 ? parts : [0, parts[0], parts[1]];
    return ((h * 60 + m) * 60 + sec) * 1000;
  }

  // Longest unit names first, so "mins" is not read as "m" plus a leftover "ins".
  const re = /(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)(?![a-z])/g;
  let total = 0;
  let matched = "";
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) !== null) {
    const n = parseFloat(m[1]);
    const unit = m[2][0];
    total += unit === "h" ? n * 3_600_000 : unit === "m" ? n * 60_000 : n * 1000;
    matched += m[0];
  }
  if (!matched || matched.replace(/\s/g, "") !== s.replace(/\s/g, "")) return null;
  return total > 0 ? Math.round(total) : null;
}

export function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function describeDuration(ms: number): string {
  const totalSec = Math.round(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return [h && `${h}h`, m && `${m}m`, s && `${s}s`].filter(Boolean).join(" ") || "0s";
}

/* ---------- paths ---------- */

// Each timer runs as one detached process (countdown, sound and glow all live in
// rim-glow.js). A single shared menu bar process (menubar.js) lists every timer and
// dismisses one by dropping a live/<pid>.stop file that the timer process watches for.
// While a timer process runs, its shell keeps a marker file live/<pid> (removed on exit).
const MENUBAR_SCRIPT = path.join(environment.assetsPath, "menubar.js");
const LIVE_DIR = path.join(environment.supportPath, "live");
const PREVIEW_PID = path.join(environment.supportPath, "preview.json");
export const LOG_PATH = path.join(environment.supportPath, "glow.log");

const markerPath = (pid: number) => path.join(LIVE_DIR, String(pid));
const stopPath = (pid: number) => path.join(LIVE_DIR, `${pid}.stop`);

function ensureSupportDir() {
  fs.mkdirSync(LIVE_DIR, { recursive: true });
}

/* ---------- storage ---------- */

function readStore(): RimTimer[] {
  try {
    const list = JSON.parse(fs.readFileSync(STORE, "utf8"));
    return Array.isArray(list) ? (list as RimTimer[]) : [];
  } catch {
    return [];
  }
}

function writeStore(timers: RimTimer[]) {
  ensureSupportDir();
  // Write then rename, so the menu bar process never reads a half-written file.
  const tmp = `${STORE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(timers, null, 2));
  fs.renameSync(tmp, STORE);
}

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

// A just-started process may not have created its marker file yet.
const STARTUP_GRACE_MS = 5000;

/**
 * A timer process is running when its pid is alive AND its marker file exists (or it
 * started moments ago). Checking both guards against a recycled pid making a
 * finished timer look alive.
 */
function processRunning(pid: number, startedAt: number): boolean {
  if (!Number.isInteger(pid) || pid <= 1 || !pidAlive(pid)) return false;
  return fs.existsSync(markerPath(pid)) || Date.now() - startedAt < STARTUP_GRACE_MS;
}

/** Timers whose background process is still running (counting down or glowing). */
export function listTimers(): RimTimer[] {
  const all = readStore();
  const alive = all.filter((t) => processRunning(t.pid, t.startedAt));
  if (alive.length !== all.length) writeStore(alive);
  return alive.sort((a, b) => a.endsAt - b.endsAt);
}

export function timerState(t: RimTimer, now = Date.now()): TimerState {
  return now < t.endsAt ? "running" : "ringing";
}

/* ---------- background processes ---------- */

type EntryMode = "self" | "none";

function prefs(): RimPreferences {
  return getPreferenceValues<RimPreferences>();
}

function glowColor(p: RimPreferences): string {
  const custom = (p.customColor ?? "").trim();
  if (/^#?[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(custom)) return custom.startsWith("#") ? custom : `#${custom}`;
  return p.color || "#30D158";
}

function openLog(): number {
  ensureSupportDir();
  return fs.openSync(LOG_PATH, "a");
}

/**
 * Starts a timer process in its own process group, so it outlives the Raycast command
 * and can be stopped as a unit. rim-glow.js waits on the wall clock, so a timer still
 * fires on time after the Mac wakes from sleep.
 */
function spawnTimerProcess(opts: { endsAtSec: number; label: string; title: string; entry: EntryMode }): number {
  const p = prefs();
  const args = [
    path.join(environment.assetsPath, "rim-glow.js"),
    glowColor(p),
    p.thickness || "3",
    p.glowSeconds ?? "10",
    String(p.pulse ?? true),
    opts.label,
    opts.title,
    String(opts.endsAtSec),
    opts.entry,
    p.sound || "none",
  ];
  const script = [
    `marker="$RIM_LIVE_DIR/$$"`,
    // A stop file left over from an earlier process with the same pid must not stop this one.
    `rm -f "$marker.stop"`,
    `: > "$marker"`,
    `trap 'rm -f "$marker" "$marker.stop"' EXIT`,
    `trap 'exit 143' TERM INT HUP`,
    `echo "[$(date '+%H:%M:%S')] [$$] timer process started"`,
    `RIM_ID=$$ RIM_STOP_FILE="$marker.stop" /usr/bin/osascript -l JavaScript "$@"`,
    `echo "[$(date '+%H:%M:%S')] [$$] osascript exited with code $?"`,
  ].join("\n");

  const fd = openLog();
  try {
    const child = spawn("/bin/sh", ["-c", script, "rim-timer", ...args], {
      detached: true,
      stdio: ["ignore", fd, fd],
      env: { ...process.env, RIM_LIVE_DIR: LIVE_DIR },
    });
    child.unref();
    if (!child.pid) throw new Error("Could not start the background timer process");
    return child.pid;
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Starts the shared menu bar process. Safe to call every time: if one is already
 * running, the new one notices (lock + heartbeat in menubar.lock) and quits at once.
 */
function startMenuBar() {
  const fd = openLog();
  try {
    const child = spawn("/usr/bin/osascript", ["-l", "JavaScript", MENUBAR_SCRIPT, environment.supportPath], {
      detached: true,
      stdio: ["ignore", fd, fd],
    });
    child.unref();
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Asks a timer process to stop gracefully (cancels a countdown, fades out a glow),
 * then force-stops it if it is somehow still running 1.5 seconds later.
 */
function stopTimerProcess(pid: number, startedAt: number) {
  if (!processRunning(pid, startedAt)) return;
  try {
    fs.writeFileSync(stopPath(pid), "stop");
  } catch {
    // the fallback below still applies
  }
  setTimeout(() => {
    if (!processRunning(pid, startedAt)) return;
    try {
      process.kill(-pid, "SIGTERM");
    } catch {
      // already gone
    }
  }, 1500);
}

/* ---------- public actions ---------- */

export function startTimer(durationMs: number, label: string): RimTimer {
  const name = label.trim();
  const now = Date.now();
  const endsAt = now + durationMs;
  const p = prefs();
  const pid = spawnTimerProcess({
    endsAtSec: Math.ceil(endsAt / 1000),
    label: "Time’s up",
    title: name,
    entry: "none",
  });

  const timer: RimTimer = {
    id: randomUUID(),
    name,
    label: name || `${describeDuration(durationMs)} timer`,
    durationMs,
    startedAt: now,
    endsAt,
    pid,
    color: glowColor(p),
    showCountdown: p.showCountdown !== false,
  };
  writeStore([...listTimers(), timer]);
  startMenuBar();
  return timer;
}

export function cancelTimer(id: string) {
  const timers = readStore();
  const t = timers.find((x) => x.id === id);
  if (t) stopTimerProcess(t.pid, t.startedAt);
  writeStore(timers.filter((x) => x.id !== id));
}

export function cancelAllTimers() {
  for (const t of readStore()) cancelTimer(t.id);
}

/** Restart a timer from the beginning with the same duration and label. */
export function restartTimer(t: RimTimer): RimTimer {
  cancelTimer(t.id);
  return startTimer(t.durationMs, t.name ?? "");
}

function logSize(): number {
  try {
    return fs.statSync(LOG_PATH).size;
  } catch {
    return 0;
  }
}

function readLogFrom(offset: number): string {
  try {
    return fs.readFileSync(LOG_PATH, "utf8").slice(offset);
  } catch {
    return "";
  }
}

/**
 * Shows the glow now. Waits briefly and checks this preview's own log lines, so a
 * broken glow script surfaces as an error instead of silently doing nothing.
 */
export async function previewGlow(): Promise<void> {
  const offset = logSize();
  const startedAt = Date.now();
  const pid = spawnTimerProcess({ endsAtSec: 0, label: "Time’s up", title: "", entry: "self" });
  fs.writeFileSync(PREVIEW_PID, JSON.stringify({ pid, startedAt }));
  await new Promise((r) => setTimeout(r, 2500));

  const mine = readLogFrom(offset)
    .split("\n")
    .filter((l) => l.includes(`[${pid}]`) || l.includes(`[rim-glow ${pid}]`) || /execution error/i.test(l));
  const error = mine.find((l) => /execution error|exited with code [1-9]/i.test(l));
  if (error) throw new Error(error.trim());
  if (!mine.some((l) => l.includes("glow shown"))) {
    throw new Error(`The glow didn't appear. See ${LOG_PATH}`);
  }
}

/** Stop every glow on screen (finished timers and previews). Timers still counting down keep running. */
export async function dismissGlow(): Promise<void> {
  const now = Date.now();
  for (const t of listTimers()) {
    if (now >= t.endsAt) cancelTimer(t.id);
  }
  try {
    const preview = JSON.parse(fs.readFileSync(PREVIEW_PID, "utf8")) as { pid: number; startedAt: number };
    fs.unlinkSync(PREVIEW_PID);
    stopTimerProcess(Number(preview.pid), Number(preview.startedAt));
  } catch {
    // no preview running
  }
  // Give the graceful stop (and its fallback) time to run before a no-view command exits.
  await new Promise((r) => setTimeout(r, 1600));
}
