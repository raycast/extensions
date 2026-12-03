import { environment, getPreferenceValues } from "@raycast/api";
import { runPowerShellScript } from "@raycast/utils";
import { execFileSync, spawn } from "child_process";
import { randomBytes } from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { message } from "./discover";
import { ensureFfmpeg } from "./ffmpeg";
import { adapterFor, Device, Playback } from "./protocols";
import { CAST_LOG, protocolLog } from "./protocols/log";
import { screenCaptureAccess } from "swift:../../swift";

// Per-cast files, named by session id: cleaning up one cast can never delete another cast's files.
const hlsDir = (session: string) => path.join(environment.supportPath, `hls-${session}`);
const mirrorStatus = (session: string) => path.join(environment.supportPath, `mirror-status-${session}.json`);

/** Files from earlier versions, which shared one folder between casts. */
function removeLegacyFiles() {
  fs.rmSync(path.join(environment.supportPath, "hls"), { recursive: true, force: true });
  fs.rmSync(path.join(environment.supportPath, "mirror-status.json"), { force: true });
}

function readMirrorStatus(session: string): { castSessionId?: string; relaunchUntil?: number } {
  try {
    return JSON.parse(fs.readFileSync(mirrorStatus(session), "utf8"));
  } catch {
    return {};
  }
}

function latestMirrorSession(session: string): Playback {
  const { castSessionId } = readMirrorStatus(session);
  return castSessionId ? { castSessionId } : {};
}

/** Delete a cast's temporary files (captured screen contents and status). */
function removeSessionFiles(session: string) {
  fs.rmSync(hlsDir(session), { recursive: true, force: true });
  fs.rmSync(mirrorStatus(session), { force: true });
}

const LOG_FILE = path.join(environment.supportPath, "ffmpeg.log");

/** Thrown when macOS isn't delivering screen frames (Screen Recording permission missing). */
export class ScreenPermissionError extends Error {}

/** Thrown when a newer cast or Stop Casting took over while this cast was still starting. */
export class CancelledError extends Error {
  constructor() {
    super("Cancelled by a newer cast or Stop Casting");
  }
}

/** Latency preference: the receiver's playout buffer, in ms (Auto starts here and adjusts it live). */
const TARGET_DELAY_MS = { auto: 200, lowest: 100, balanced: 200, smooth: 400 } as const;

/** Mirroring settings from the preferences (the receiver may lower the frame rate further). */
function mirrorSettings() {
  const { latency, frameRate, castAudio } = getPreferenceValues<Preferences>();
  return {
    targetDelayMs: TARGET_DELAY_MS[latency] ?? TARGET_DELAY_MS.auto,
    auto: latency === "auto",
    fps: frameRate === "30" ? 30 : 60,
    audio: castAudio !== false, // used by the native encoder only
  };
}
type MirrorSettings = ReturnType<typeof mirrorSettings>;

/**
 * The native capture helper (swift/: ScreenCaptureKit + VideoToolbox), built into the extension's assets.
 * Undefined when it can't run here (e.g. macOS older than 13), in which case ffmpeg is used.
 */
async function nativeHelper(): Promise<string | undefined> {
  if (process.platform !== "darwin") return undefined;
  const helper = path.join(environment.assetsPath, "compiled_raycast_swift", "swift");
  if (!fs.existsSync(helper)) return undefined;
  const access = await screenCaptureAccess().catch((e) => {
    protocolLog("mirror", false)(`native capture unavailable: ${message(e)}`);
    return undefined;
  });
  if (access === false) throw screenPermissionError();
  return access ? helper : undefined;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const ALLOW_SCREEN_RECORDING = "Allow Raycast under Screen Recording, then quit and reopen Raycast.";

function screenPermissionError() {
  return new ScreenPermissionError(`Screen Recording permission is missing. ${ALLOW_SCREEN_RECORDING}`);
}

function noFramesError(): Error {
  // ffmpeg is running but never started encoding: on macOS this means no screen frames (Screen Recording).
  // ffmpeg doesn't say it was denied; it just never gets a frame.
  if (process.platform === "darwin" && !logIncludes("Output #0")) {
    return new ScreenPermissionError(`No screen frames received. ${ALLOW_SCREEN_RECORDING}`);
  }
  return new Error(`Screen capture produced no output: ${ffmpegFailure()}`);
}

function isAlive(pid: number): boolean {
  if (!(pid > 0)) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/**
 * Whether `pid` is still the worker started for `session`. Every worker has its session id on its
 * command line, so a PID the OS has since reused for another app never matches.
 */
async function ownsProcess(pid: number, session: string | undefined): Promise<boolean> {
  if (!session || !Number.isInteger(pid) || pid <= 0 || !isAlive(pid)) return false;
  try {
    const commandLine =
      process.platform === "win32"
        ? await runPowerShellScript(`(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}").CommandLine`)
        : execFileSync("ps", ["-o", "command=", "-p", String(pid)], { encoding: "utf8" });
    return commandLine.includes(session);
  } catch {
    return false;
  }
}

/** Kill a worker (and its ffmpeg), but only after confirming it belongs to `session`. */
async function killOwned(pid: number, session: string | undefined) {
  if (!(await ownsProcess(pid, session))) return;
  // Ask first: mirror.js then stops the receiver app it's using now (it may have relaunched it).
  if (process.platform !== "win32") {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      return; // already gone
    }
    // Normally it's gone within 1.5 s. While it's relaunching the receiver app, it first waits for that launch to
    // finish so it can stop the new session too: its status says until when at the latest.
    for (let waited = 0; isAlive(pid); waited += 100) {
      const relaunchUntil = (session && readMirrorStatus(session).relaunchUntil) || 0;
      if (waited >= 1500 && Date.now() > relaunchUntil + 500) break;
      await sleep(100);
    }
  }
  killTree(pid); // whatever is left of it
}

/** Kill the streamer and everything it spawned (ffmpeg). Callers must check ownership first. */
function killTree(pid: number) {
  try {
    if (process.platform === "win32") execFileSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore" });
    else process.kill(-pid, "SIGKILL"); // the detached streamer leads its own process group
  } catch {
    // already gone
  }
}

function logIncludes(text: string): boolean {
  try {
    return fs.readFileSync(LOG_FILE, "utf8").includes(text);
  } catch {
    return false;
  }
}

/** The most relevant lines of ffmpeg's log, for error messages. */
function ffmpegFailure(): string {
  let lines: string[] = [];
  try {
    lines = fs
      .readFileSync(LOG_FILE, "utf8")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
  } catch {
    return "ffmpeg did not start";
  }
  const errors = lines.filter((l) => /error|denied|not permitted|failed|invalid|unable|cannot|could not/i.test(l));
  return (errors.length ? errors : lines).slice(-2).join(" — ") || "ffmpeg produced no output";
}

interface ActiveCast {
  /** Random id for this cast; also on the worker's command line (see ownsProcess). */
  session: string;
  /** Worker PID, 0 while still starting. */
  pid: number;
  device: Device;
  /** What was started on the device, so Stop only stops that. */
  playback: Playback;
}

// --- Active-cast record ------------------------------------------------------------------------
// One record describes the cast in progress. Cast Screen and Stop Casting run as separate commands,
// so every read-modify-write happens under a lock (an atomically created directory) with synchronous
// file I/O: claiming, updating and clearing the record can never interleave or overwrite each other.
const STATE_FILE = path.join(environment.supportPath, "active-cast.json");
const LOCK_DIR = `${STATE_FILE}.lock`;
const pause = new Int32Array(new SharedArrayBuffer(4));

function withStateLock<T>(fn: (current: ActiveCast | undefined) => T): T {
  fs.mkdirSync(environment.supportPath, { recursive: true });
  for (let waited = 0; ; waited += 5) {
    try {
      fs.mkdirSync(LOCK_DIR);
      break;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      // A holder only does a few file operations; a lock this old was left by a crashed process.
      try {
        if (Date.now() - fs.statSync(LOCK_DIR).mtimeMs > 5000) fs.rmSync(LOCK_DIR, { recursive: true, force: true });
      } catch {
        // released meanwhile
      }
      if (waited > 5000) throw new Error("Timed out waiting for another Screen Casting command");
      Atomics.wait(pause, 0, 0, 5);
    }
  }
  try {
    let current: ActiveCast | undefined;
    try {
      current = JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) as ActiveCast;
    } catch {
      current = undefined;
    }
    return fn(current);
  } finally {
    fs.rmSync(LOCK_DIR, { recursive: true, force: true });
  }
}

function writeState(next: ActiveCast | undefined) {
  if (!next) return fs.rmSync(STATE_FILE, { force: true });
  const tmp = `${STATE_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next), { mode: 0o600 });
  fs.renameSync(tmp, STATE_FILE);
}

/** Atomically make `next` the active cast; returns the one it replaced (which the caller must clean up). */
function swapActive(next: ActiveCast): ActiveCast | undefined {
  return withStateLock((current) => {
    writeState(next);
    return current;
  });
}

/** Atomically remove the active cast (only if it's `session`, when given) and return it. */
function takeActive(session?: string): ActiveCast | undefined {
  return withStateLock((current) => {
    if (!current || (session && current.session !== session)) return undefined;
    writeState(undefined);
    return current;
  });
}

/**
 * Update this session's record. If another cast or Stop Casting replaced it in the meantime, this
 * start has been cancelled: kill the worker it just started and stop.
 */
async function updateActive(session: string, update: Partial<ActiveCast>, ownPid = 0): Promise<void> {
  const updated = withStateLock((current) => {
    if (current?.session !== session) return false;
    writeState({ ...current, ...update });
    return true;
  });
  if (!updated) {
    await killOwned(ownPid, session);
    throw new CancelledError();
  }
}

async function ensureCurrent(session: string, ownPid = 0): Promise<void> {
  await updateActive(session, {}, ownPid);
}

/** The local IPv4 address on the same subnet as the device (falls back to the first external one). */
export function localIp(deviceHost: string): string {
  const toInt = (ip: string) => ip.split(".").reduce((n, o) => (n << 8) + Number(o), 0) >>> 0;
  const all = Object.values(os.networkInterfaces())
    .flat()
    .filter((a): a is os.NetworkInterfaceInfo => !!a && a.family === "IPv4" && !a.internal);
  const same = all.find((a) => ((toInt(a.address) ^ toInt(deviceHost)) & toInt(a.netmask)) === 0);
  const hit = same ?? all[0];
  if (!hit) throw new Error("Could not determine local network address.");
  return hit.address;
}

function captureArgs(ffmpeg: string, fps: number): string[] {
  if (process.platform === "win32") return ["-f", "gdigrab", "-framerate", String(fps), "-i", "desktop"];
  // macOS: find the "Capture screen 0" avfoundation index (cameras are listed first).
  let listing = "";
  try {
    execFileSync(ffmpeg, ["-f", "avfoundation", "-list_devices", "true", "-i", ""], { stdio: "pipe" });
  } catch (e) {
    listing = String((e as { stderr?: Buffer }).stderr ?? "");
  }
  const m = listing.match(/\[(\d+)\] Capture screen 0/);
  if (!m) throw new Error("Could not find a screen capture device. Grant Raycast Screen Recording permission.");
  // The screen input may ignore -framerate and report a 1,000,000 fps timebase; the fps filter below fixes that.
  return [
    "-f",
    "avfoundation",
    "-framerate",
    String(fps),
    "-pixel_format",
    "nv12",
    "-capture_cursor",
    "1",
    "-i",
    `${m[1]}:none`,
  ];
}

function spawnDetached(script: string, args: string[]): number {
  // The last argument always carries the session id (see ownsProcess).
  const child = spawn(process.execPath, [path.join(environment.assetsPath, script), ...args], {
    detached: true,
    stdio: "ignore",
  });
  child.unref();
  return child.pid ?? 0;
}

export async function startCast(device: Device, onProgress?: (message: string) => void): Promise<void> {
  // Atomically claim the record and take over from any previous cast. A newer cast or Stop Casting
  // replacing the record later cancels this one (see updateActive).
  const session = randomBytes(12).toString("hex");
  const previous = swapActive({ session, pid: 0, device, playback: {} });
  if (previous) await cleanUp(previous);
  removeLegacyFiles();
  try {
    const bindIp = localIp(device.host);
    if (device.protocol === "googlecast" && (await mirror(session, device, bindIp, onProgress))) return;

    const ffmpeg = await ensureFfmpeg(onProgress);
    await ensureCurrent(session);
    if (device.protocol !== "googlecast") onProgress?.("Starting stream…");
    await startHls(session, device, ffmpeg, captureArgs(ffmpeg, 30), bindIp);
  } catch (e) {
    // Clean up only if this cast still owns the record; otherwise whoever replaced it already did.
    const mine = takeActive(session);
    if (mine) await cleanUp(mine);
    else removeSessionFiles(session); // cancelled: its worker is already stopped, only its files remain
    throw e;
  }
}

/**
 * Google Cast screen mirroring: the native encoder first, then ffmpeg (which the native encoder doesn't need, so
 * it's only downloaded if that fails or the device wants VP8). Resolves false when the device can't mirror, so the
 * caller falls back to the HLS video stream.
 */
async function mirror(session: string, device: Device, bindIp: string, onProgress?: (message: string) => void) {
  onProgress?.("Starting screen mirroring…");
  protocolLog("mirror")(`mirroring to ${device.name} (${device.host}:${device.port})`); // starts a fresh cast.log
  const settings = mirrorSettings();
  const helper = await nativeHelper();
  if (helper) {
    const failed = await startMirror(session, device, bindIp, settings, { helper });
    if (!failed) return true;
    if (failed.next === "video-stream") return unavailable(failed, onProgress);
    protocolLog("mirror", false)(`native encoder failed (${failed.message}), trying ffmpeg`);
  }
  const ffmpeg = await ensureFfmpeg(onProgress);
  await ensureCurrent(session);
  const capture = { ffmpeg, captureArgs: captureArgs(ffmpeg, settings.fps) };
  const failed = await startMirror(session, device, bindIp, settings, capture);
  return failed ? unavailable(failed, onProgress) : true;
}

function unavailable(failed: { message: string }, onProgress?: (message: string) => void): false {
  protocolLog("mirror", false)(`mirroring unavailable: ${failed.message}`);
  onProgress?.("Mirroring unavailable on this device, using video stream…");
  return false;
}

/**
 * Cast Streaming, the low-latency protocol Chrome uses. Resolves `undefined` once frames are flowing, or what
 * mirror.js says to try next when another attempt could work: "ffmpeg" (the native encoder couldn't start, or the
 * device declined its codec) or "video-stream" (the device can't mirror). Throws for failures a fallback can't fix
 * (device unreachable, screen capture broken or not permitted).
 */
async function startMirror(
  session: string,
  device: Device,
  bindIp: string,
  settings: MirrorSettings,
  encoder: { helper: string } | { ffmpeg: string; captureArgs: string[] },
): Promise<{ next: "ffmpeg" | "video-stream"; message: string } | undefined> {
  const statusFile = mirrorStatus(session);
  fs.rmSync(statusFile, { force: true });
  const config = {
    session,
    host: device.host,
    port: device.port,
    bindIp,
    castLog: CAST_LOG,
    ffmpegLog: LOG_FILE,
    statusFile,
    ...settings,
    ...encoder,
  };
  const pid = spawnDetached("mirror.js", [JSON.stringify(config)]);
  await updateActive(session, { pid }, pid);

  let status:
    | {
        state: string;
        stage?: string;
        next?: "ffmpeg" | "video-stream" | "permission";
        message?: string;
        castSessionId?: string;
      }
    | undefined;
  for (let i = 0; i < 120 && !status && isAlive(pid); i++) {
    await sleep(500);
    await ensureCurrent(session, pid);
    try {
      status = JSON.parse(fs.readFileSync(statusFile, "utf8"));
    } catch {
      // not written yet
    }
  }
  if (status?.state === "streaming") {
    await updateActive(session, { playback: { castSessionId: status.castSessionId } }, pid);
    return undefined;
  }

  const stillRunning = isAlive(pid);
  await killOwned(pid, session); // this attempt only; the caller decides what else to clean up
  const lost = stillRunning ? "Mirroring timed out" : "Mirroring stopped unexpectedly (see cast.log)";
  if (status?.next === "permission") throw screenPermissionError();
  // The native encoder hanging, crashing or producing no frames is worth one more try with ffmpeg.
  const native = "helper" in encoder;
  const next = status?.next ?? (native && (!status || status.stage === "capture") ? "ffmpeg" : undefined);
  if (next) {
    fs.copyFileSync(CAST_LOG, CAST_LOG.replace(/\.log$/, "-mirror.log")); // keep the trace; a retry starts a new one
    return { next, message: status ? `${status.stage}: ${status.message ?? "mirroring unavailable"}` : lost };
  }
  if (!status) throw new Error(lost);
  if (status.stage === "capture") {
    throw status.message === "no screen frames"
      ? noFramesError()
      : new Error(`Screen capture failed: ${ffmpegFailure()}`);
  }
  throw new Error(status.message ?? "Mirroring failed");
}

/** HLS: the device plays the screen like a live video (DLNA, Roku, and Google Cast fallback). */
async function startHls(session: string, device: Device, ffmpeg: string, capture: string[], bindIp: string) {
  const dir = hlsDir(session);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const token = randomBytes(24).toString("hex");

  const args = [
    "-hide_banner", "-nostats",
    ...capture,
    "-vf", "fps=30,scale=-2:1080,format=yuv420p", "-r", "30",
    "-c:v", "libx264", "-preset", "ultrafast", "-tune", "zerolatency", "-g", "30",
    "-f", "hls", "-hls_time", "1", "-hls_list_size", "4",
    "-hls_flags", "delete_segments+independent_segments",
    path.join(dir, "index.m3u8"),
  ]; // prettier-ignore

  const pid = spawnDetached("streamer.js", [
    bindIp,
    device.host,
    token,
    dir,
    ffmpeg,
    JSON.stringify(args),
    LOG_FILE,
    session,
  ]);
  await updateActive(session, { pid, playback: { streamToken: token } }, pid);

  // Wait for the server's port and the first playlist before telling the device to load it.
  const playlist = path.join(dir, "index.m3u8");
  const portFile = path.join(dir, ".port");
  const ready = () => fs.existsSync(playlist) && fs.existsSync(portFile);
  for (let i = 0; i < 30 && !ready() && isAlive(pid); i++) {
    await sleep(500);
    await ensureCurrent(session, pid);
  }
  if (!ready()) {
    throw isAlive(pid) ? noFramesError() : new Error(`Screen capture failed: ${ffmpegFailure()}`);
  }

  const port = fs.readFileSync(portFile, "utf8").trim();
  const base = `http://${bindIp}:${port}/${token}`;
  const playback = await adapterFor(device.protocol).play(device, { hls: `${base}/index.m3u8`, ts: `${base}/live.ts` });
  await updateActive(session, { playback: { ...playback, streamToken: token } }, pid);
}

/**
 * Stop the active cast: the worker (only if it's really ours), RameCast's playback on the device
 * (never other apps), and the temporary screen recordings.
 */
export async function stopCast(): Promise<ActiveCast | undefined> {
  const active = takeActive();
  if (active) await cleanUp(active);
  return active;
}

async function cleanUp(active: ActiveCast): Promise<void> {
  await killOwned(active.pid, active.session);
  // mirror.js may have relaunched the receiver app since the cast started; its status names the current one. Read it
  // once the worker has stopped, so it can't change afterwards.
  const playback = { ...active.playback, ...latestMirrorSession(active.session) };
  try {
    await adapterFor(active.device.protocol ?? "googlecast").stop(active.device, playback);
  } catch {
    // device unreachable; the stream itself is already stopped locally
  }
  // Don't leave captured screen contents on disk.
  removeSessionFiles(active.session);
}
