import { execFile } from "node:child_process";
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { BaseSource, buildTimeline, Category, Source, TimelineEvent } from "./events";
import { parseInstallHistory } from "./installHistory";
import { addVersions, createInstallLogParser, needsVersion } from "./installLog";
import { readLines } from "./readLines";
import { parseBootTime, parseReboots } from "./reboots";

const run = promisify(execFile);
const INSTALL_HISTORY = "/Library/Receipts/InstallHistory.plist";
const LOG_DIRECTORY = "/var/log";
/** Well beyond the longest range, so that records shown have a predecessor to compare with. */
const LOG_DAYS = 60;

export interface Problem {
  source: Source | "Install Log";
  message: string;
  /** Set for a normal limit rather than a fault: the category whose events are incomplete. */
  note?: Category;
}

export interface Timeline {
  events: TimelineEvent[];
  problems: Problem[];
}

async function output(command: string, args: string[]): Promise<string> {
  const { stdout } = await run(command, args, {
    env: { ...process.env, LC_ALL: "C" },
    maxBuffer: 32 * 1024 * 1024,
    timeout: 15_000,
  });
  return stdout;
}

interface SourceResult {
  events: TimelineEvent[];
  skipped: number;
  note?: Problem;
}

/** `last` lists nothing for most accounts without admin rights, so then the kernel tells the last start. */
export async function readRestarts(
  readLast = () => output("/usr/bin/last", ["-y", "reboot"]),
  readBootTime = () => output("/usr/sbin/sysctl", ["-n", "kern.boottime"]),
): Promise<SourceResult> {
  const result = parseReboots(await readLast());
  if (result.events.length > 0 || result.skipped > 0) return result;
  const boot = parseBootTime(await readBootTime().catch(() => ""));
  if (!boot) return result;
  const message =
    "The restart log has no entries that your account can read. On most Macs only administrators can read it. Only the last start of this Mac is known, earlier restarts are missing.";
  return { events: [boot], skipped: 0, note: { source: "Restart Log", message, note: "system" } };
}

const SOURCES: Record<BaseSource, () => Promise<SourceResult>> = {
  "Install History": async () =>
    parseInstallHistory(await output("/usr/bin/plutil", ["-convert", "xml1", "-o", "-", INSTALL_HISTORY])),
  "Restart Log": () => readRestarts(),
};

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Streams the recent install logs oldest first and returns what could not be read. */
export type LogReader = (onLine: (line: string) => void) => Promise<string[]>;

export async function readInstallLog(
  onLine: (line: string) => void,
  directory = LOG_DIRECTORY,
  now = Date.now(),
): Promise<string[]> {
  const failures: string[] = [];
  const files: { path: string; modified: number }[] = [];
  const names = (await readdir(directory)).filter((name) => /^install\.log(\..+\.gz)?$/.test(name));
  for (const name of names) {
    try {
      const path = join(directory, name);
      const modified = (await stat(path)).mtimeMs;
      if (now - modified <= LOG_DAYS * 24 * 60 * 60 * 1000) files.push({ path, modified });
    } catch (error) {
      failures.push(errorMessage(error));
    }
  }
  for (const { path } of files.sort((a, b) => a.modified - b.modified)) {
    try {
      await readLines(path, onLine);
    } catch (error) {
      failures.push(`${path}: ${errorMessage(error)}`);
    }
  }
  return failures;
}

async function completeVersions(
  events: TimelineEvent[],
  readLog: LogReader,
): Promise<{ events: TimelineEvent[]; problem?: Problem }> {
  if (!events.some(needsVersion)) return { events };
  const parser = createInstallLogParser();
  let failures: string[];
  try {
    failures = await readLog(parser.addLine);
  } catch (error) {
    failures = [errorMessage(error)];
  }
  const message = `Could not be read, so versions may be missing: ${failures.join("; ")}`;
  return {
    events: addVersions(events, parser.blocks),
    problem: failures.length > 0 ? { source: "Install Log", message } : undefined,
  };
}

/** Reads every source on its own: one that fails or is empty is reported and does not hide the others. */
export async function loadTimeline(
  sources = SOURCES,
  readLog: LogReader = readInstallLog,
  loadProfiles?: () => Promise<Timeline>,
): Promise<Timeline> {
  const events: TimelineEvent[] = [];
  const problems: Problem[] = [];
  await Promise.all(
    (Object.keys(sources) as BaseSource[]).map(async (source) => {
      try {
        const result = await sources[source]();
        events.push(...result.events);
        if (result.note) problems.push(result.note);
        if (result.skipped > 0) {
          problems.push({ source, message: `${result.skipped} entries could not be read and are not shown.` });
        } else if (result.events.length === 0) {
          problems.push({ source, message: "The source was read but contains no entries." });
        }
      } catch (error) {
        problems.push({ source, message: `Could not be read: ${errorMessage(error)}` });
      }
    }),
  );
  const [completed, profiles] = await Promise.all([
    completeVersions(events, readLog),
    loadProfiles?.().catch((error): Timeline => {
      return { events: [], problems: [{ source: "Installed Profiles", message: errorMessage(error) }] };
    }),
  ]);
  if (completed.problem) problems.push(completed.problem);
  problems.push(...(profiles?.problems ?? []));
  problems.sort((a, b) => a.source.localeCompare(b.source));
  return { events: buildTimeline([...completed.events, ...(profiles?.events ?? [])]), problems };
}
