import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Service, Target } from "./targets.ts";

const verdicts = ["good", "soft", "poor", "unusable"] as const;

/** What the helper calls the size given with `--max`. */
const customID = "custom";

export type Verdict = (typeof verdicts)[number];

export interface Video {
  path: string;
  name: string;
  bytes: number;
  duration: number;
}

export interface Problem {
  path: string;
  message: string;
}

export interface Destination {
  id: string;
  name: string;
  megabytes: number;
  alreadyFits: boolean;
  resolution?: string;
  verdict: Verdict;
  /** Seconds of video that would still look good at this size. */
  goodFor: number;
}

/** What `tinyclip --forecast` prints. Fields the extension doesn't use are left out. */
export interface Forecast {
  videos: Video[];
  problems: Problem[];
  destinations: Destination[];
}

export async function runForecast(
  helper: string,
  videos: string[],
  size?: number,
  signal?: AbortSignal,
): Promise<Forecast> {
  const limit = size === undefined ? [] : ["--max", String(size)];
  let json: string;
  try {
    ({ stdout: json } = await promisify(execFile)(helper, [...videos, "--forecast", ...limit], { signal }));
  } catch (error) {
    if (signal?.aborted) throw error;
    const { code, stdout, stderr } = error as { code?: number | string; stdout?: string; stderr?: string };
    // None of the files could be read. The report says why.
    if (code === 1 && stdout) return parseForecast(stdout);
    if (code === "ENOENT") throw new Error("This version of TinyClip is too old. Update it and try again.");
    // Node's own message is the whole command line, with every path in it.
    const reason = stderr?.trim().split("\n")[0];
    const what = reason ? `TinyClip's helper said: ${reason}` : "TinyClip's helper stopped unexpectedly.";
    throw new Error(`You can still compress. ${what}`, { cause: error });
  }
  return parseForecast(json);
}

export function parseForecast(json: string): Forecast {
  const report = parseJSON(json);
  if (!isForecast(report)) throw new Error("TinyClip sent a forecast this extension doesn't understand. Update both.");
  return report;
}

function parseJSON(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function findForecast(forecast: Forecast | undefined, target: Target): Destination | undefined {
  return forecast?.destinations.find(({ id, megabytes }) =>
    // The helper rounds sizes to whole bytes.
    typeof target === "number" ? id === customID && Math.abs(megabytes - target) < 0.000_001 : id === target.id,
  );
}

/** Every service this version of TinyClip knows, in its order. Empty when it couldn't read any of the videos. */
export function reportedServices(forecast: Forecast): Service[] {
  return forecast.destinations.filter(({ id }) => id !== customID).map(({ id, name }) => ({ id, name }));
}

/** The videos the helper could read, or all of them while the forecast is loading. */
export function readableVideos(videos: string[], forecast: Forecast | undefined): string[] {
  // The helper spells accented letters the way the file system does, which can differ from what Finder gave us.
  const unreadable = new Set(forecast?.problems.map((problem) => problem.path.normalize()));
  return videos.filter((path) => !unreadable.has(path.normalize()));
}

function isForecast(value: unknown): value is Forecast {
  return (
    isRecord(value) &&
    isListOf(value.videos, isVideoRow) &&
    isListOf(value.problems, isProblem) &&
    isListOf(value.destinations, isDestination)
  );
}

function isVideoRow(value: unknown): value is Video {
  return (
    isRecord(value) &&
    typeof value.path === "string" &&
    typeof value.name === "string" &&
    typeof value.bytes === "number" &&
    typeof value.duration === "number"
  );
}

function isProblem(value: unknown): value is Problem {
  return isRecord(value) && typeof value.path === "string" && typeof value.message === "string";
}

function isDestination(value: unknown): value is Destination {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.megabytes === "number" &&
    typeof value.alreadyFits === "boolean" &&
    (value.resolution === undefined || typeof value.resolution === "string") &&
    verdicts.some((verdict) => verdict === value.verdict) &&
    typeof value.goodFor === "number"
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isListOf<T>(value: unknown, isItem: (item: unknown) => item is T): value is T[] {
  return Array.isArray(value) && value.every(isItem);
}
