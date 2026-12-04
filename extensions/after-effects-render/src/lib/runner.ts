// Starts aerender in the background and keeps track of it on disk.
//
// Each render gets its own folder:
//   meta.json   what was rendered, with what, and when
//   log.txt     everything aerender prints
//   exit        aerender's exit code, written when it ends
//   stopped     written when you stop it from the extension
//   notified    written once you've been told it ended, so it's only announced once
//
// aerender runs detached from Raycast, so closing Raycast doesn't stop it,
// and its exit code still gets written when Raycast isn't running.
// No Raycast imports here, so this can be tested with a fake aerender.

import { execFileSync, spawn } from "node:child_process";
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";
import { StringDecoder } from "node:string_decoder";

import { summarize, type LogSummary } from "./log";

export type RenderMeta = {
  id: string;
  projectPath: string;
  aerenderPath: string;
  /** "Adobe After Effects 2026", for showing. */
  appName: string;
  startedAt: number;
  pid: number;
  /** Set when one comp is rendered instead of the render queue. */
  comp?: string;
  outputDir?: string;
};

export type RenderStatus = "running" | "done" | "failed" | "stopped" | "lost";

export type Render = RenderMeta & {
  dir: string;
  status: RenderStatus;
  exitCode: number | null;
  endedAt: number | null;
  log: string;
  /** What the log says, parsed once per change of the log (see readLog). */
  summary: LogSummary;
};

const KEEP = 30;

const rendersDir = (base: string) => join(base, "renders");

/** The aerender arguments: the whole render queue, or one comp written to a folder. */
export function aerenderArgs({ projectPath, comp, outputDir }: Pick<RenderMeta, "projectPath" | "comp" | "outputDir">) {
  // aerender starts its own After Effects and quits it when done. -close is spelled out (it is also the default)
  // so the project is never saved over, even if Adobe changes that default.
  const args = ["-project", projectPath, "-sound", "OFF", "-close", "DO_NOT_SAVE_CHANGES"];
  if (comp && outputDir) {
    // aerender adds the comp to the queue with your default render settings and output module.
    // The bracketed names are After Effects' own file name templates, so the file gets the comp's
    // name and whatever extension the output module uses.
    args.push("-comp", comp, "-output", join(outputDir, "[compName].[fileExtension]"));
  }
  return args;
}

export function startRender(
  base: string,
  render: Pick<RenderMeta, "projectPath" | "aerenderPath" | "appName" | "comp" | "outputDir">,
): RenderMeta {
  const id = `${Date.now()}`;
  const dir = join(rendersDir(base), id);
  mkdirSync(dir, { recursive: true });

  // A small shell runs aerender and writes its exit code afterwards. The render folder is $0 and
  // aerender with its arguments is "$@", passed as arguments and never pasted into the script,
  // so spaces and quotes in names are safe.
  const script = '"$@" > "$0/log.txt" 2>&1; echo $? > "$0/exit"';
  const child = spawn("/bin/sh", ["-c", script, dir, render.aerenderPath, ...aerenderArgs(render)], {
    detached: true,
    stdio: "ignore",
  });
  child.unref();

  const meta: RenderMeta = {
    ...render,
    id,
    startedAt: Date.now(),
    pid: child.pid ?? -1,
  };
  writeFileSync(join(dir, "meta.json"), JSON.stringify(meta, null, 2));
  prune(base);
  return meta;
}

/**
 * Whether the process is still the one this extension started. macOS reuses process IDs,
 * so the ID alone isn't enough: the command line has to mention this render's folder.
 */
export function isOurs(pid: number, dir: string): boolean {
  if (pid <= 0) return false;
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  try {
    const args = execFileSync("ps", ["-o", "args=", "-p", String(pid)], {
      encoding: "utf8",
    });
    return args.includes(dir);
  } catch {
    return false;
  }
}

function read(path: string) {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
}

const mtime = (path: string) => (existsSync(path) ? statSync(path).mtimeMs : null);

const exitCodeIn = (dir: string) => {
  const text = read(join(dir, "exit"));
  return text === null ? null : Number(text.trim());
};

// Logs only grow while a render runs and never change after it ends. Views poll every second or two,
// and a long render writes a line per frame, so:
// - a log whose size and modified time haven't changed (every finished render) isn't read again;
// - a log that grew is read only from where the last read stopped, and the new text is appended.
// The decoder keeps a character that's split between two reads (like aerender's “ quotes) whole.
type CachedLog = { size: number; mtimeMs: number; log: string; summary: LogSummary; decoder: StringDecoder };
const logCache = new Map<string, CachedLog>();

function readBytes(path: string, from: number, to: number): Buffer {
  const buf = Buffer.alloc(to - from);
  const fd = openSync(path, "r");
  try {
    let done = 0;
    while (done < buf.length) {
      const n = readSync(fd, buf, done, buf.length - done, from + done);
      if (n === 0) break;
      done += n;
    }
    return buf.subarray(0, done);
  } finally {
    closeSync(fd);
  }
}

function readLog(dir: string): { log: string; summary: LogSummary } {
  const path = join(dir, "log.txt");
  let size = 0;
  let mtimeMs = 0;
  try {
    ({ size, mtimeMs } = statSync(path));
  } catch {
    // No log yet: aerender hasn't written anything.
  }
  const cached = logCache.get(dir);
  if (cached && cached.size === size && cached.mtimeMs === mtimeMs) return cached;

  // Only new bytes when the log grew; from the start when it's new or somehow got shorter.
  const grew = cached && size >= cached.size;
  const decoder = grew ? cached.decoder : new StringDecoder("utf8");
  const from = grew ? cached.size : 0;
  let added = "";
  try {
    added = size > from ? decoder.write(readBytes(path, from, size)) : "";
  } catch {
    // Unreadable right now: keep what we had and try again on the next poll.
    if (cached) return cached;
  }
  const log = (grew ? cached.log : "") + added;
  const entry = { size, mtimeMs, log, summary: summarize(log), decoder };
  logCache.set(dir, entry);
  return entry;
}

export function getRender(base: string, id: string): Render | null {
  const dir = join(rendersDir(base), id);
  const metaText = read(join(dir, "meta.json"));
  if (!metaText) return null;
  const meta = JSON.parse(metaText) as RenderMeta;

  let exitCode = exitCodeIn(dir);
  const stoppedAt = mtime(join(dir, "stopped"));
  const running = !stoppedAt && exitCode === null && isOurs(meta.pid, dir);
  // The shell may have written the exit code and quit between the first read and the process check.
  // Read it again so a render that just finished isn't taken for an interrupted one.
  if (!stoppedAt && exitCode === null && !running) exitCode = exitCodeIn(dir);
  const { log, summary } = readLog(dir);

  let status: RenderStatus;
  let endedAt: number | null = null;
  if (stoppedAt) {
    status = "stopped";
    endedAt = stoppedAt;
  } else if (exitCode !== null) {
    // aerender can exit with 0 even when the render failed (missing footage, an export error), so the log decides too.
    status = exitCode === 0 && !summary.failed ? "done" : "failed";
    endedAt = mtime(join(dir, "exit"));
  } else if (running) {
    status = "running";
  } else {
    // No exit code and no process: the Mac restarted or aerender was killed some other way.
    status = "lost";
    endedAt = mtime(join(dir, "log.txt"));
  }

  return { ...meta, dir, status, exitCode, endedAt, log, summary };
}

/** Newest first. */
export function listRenders(base: string): Render[] {
  let ids: string[];
  try {
    ids = readdirSync(rendersDir(base));
  } catch {
    return [];
  }
  return ids
    .map((id) => getRender(base, id))
    .filter((r): r is Render => r !== null)
    .sort((a, b) => b.startedAt - a.startedAt);
}

/** Stops a running render. Refuses if the process isn't ours anymore. */
export function stopRender(render: Render): boolean {
  if (!isOurs(render.pid, render.dir)) return false;
  writeFileSync(join(render.dir, "stopped"), "");
  try {
    // The shell was started as its own process group, so this stops aerender with it.
    process.kill(-render.pid, "SIGTERM");
  } catch {
    process.kill(render.pid, "SIGTERM");
  }
  return true;
}

export function removeRender(render: Render) {
  if (render.status === "running") return;
  rmSync(render.dir, { recursive: true, force: true });
  logCache.delete(render.dir);
}

/** Keeps the newest renders and anything still running. */
function prune(base: string) {
  const finished = listRenders(base).filter((r) => r.status !== "running");
  finished.slice(KEEP).forEach(removeRender);
}

/**
 * Claims the right to announce that a render ended. True only for the first caller, so the background
 * check and the progress view never both announce the same render. Creating the file with "wx" fails
 * if it's already there, which makes this safe when both run at once.
 */
export function claimNotice(render: Pick<Render, "dir">): boolean {
  try {
    writeFileSync(join(render.dir, "notified"), "", { flag: "wx" });
    return true;
  } catch {
    return false;
  }
}

export const projectName = (render: Pick<RenderMeta, "projectPath">) => basename(render.projectPath);
