// AI Agents' figures, for the page and the home-screen widget: the sizes off the disk (`du`), the rest out of Mint's
// files. Mint is never asked and nothing is written but Raycast's own cache. The kept answer is drawn before either.

import { Cache } from "@raycast/api";
import { spawn } from "node:child_process";
import { lstatSync, readdirSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  LINE_DAYS,
  OPENED_FOLDERS,
  agentFolders,
  agentsAnswer,
  moreSince,
  parseClaims,
  parseOffer,
  parseReport,
  unreadable,
  withMeasured,
} from "./agents-model";
import type { AgentsAnswer, LiveDay, LiveSizes, LiveTool, LookedOffer, MeasuredMore, SavedFile } from "./agents-model";
import { MORE_ROOTS } from "./agents-rows";
import { localDay, readFolderHistory } from "./growth-history";
import { mintCLIPresent } from "./mint-cli";
import { AGENT_ROOTS } from "./mint-model";

/** The files the figures come from: any of them written again means there is something new to read. */
export const AGENT_FILES = {
  history: "folder-shape-history.jsonl",
  offer: "clone-dedupe-scan.json",
  report: "ai-workspace-report.json",
  claims: "last-scan.json",
} as const;
/** A larger record than this is another Mint's: it is left unread rather than filling Raycast's memory. */
const MOST_BYTES = 64 * 1024 * 1024;
/** The disk's answer is waited for this long: a widget's run ends at 30 s, and Mint's record stands in for it. */
export const MEASURE_MS = 20_000;
/**
 * With no record to stand in, a page goes on measuring by itself: a new person's first look, with the largest AI folders
 * and nothing in the disk's cache, is the one 20 s is too short for (Yukun, 2027-01-01: never "could not measure").
 */
export const PAGE_MEASURE_MS = 5 * 60_000;
/** How often it asks the disk again after the first wait, and the pause before each. */
const MEASURES_AGAIN = 2;
const AGAIN_AFTER_MS = 2_000;
/** What is kept: a few kilobytes. */
const cache = new Cache({ namespace: "mint-agents", capacity: 1024 * 1024 });
const ANSWER_KEY = "answer-v2";
const LOOK_KEY = "look";
const DAYS_KEY = "days";
const MEASURED_KEY = "measured";

const support = () => join(homedir(), "Library", "Application Support", "Mint");

const mark = (mint: boolean): string => (mint ? "mint|" : "alone|");
/** Whether Mint is here, and which of its files, by size and time: the same word means nothing changed since. */
export function agentsStamp(folder = support(), mint = mintCLIPresent()): string {
  const files = Object.values(AGENT_FILES)
    .map((name) => {
      try {
        const stat = statSync(join(folder, name));
        return `${stat.size}:${Math.round(stat.mtimeMs)}`;
      } catch {
        return "-";
      }
    })
    .join("|");
  return mark(mint) + files;
}

/** `du -k -d 2`'s lines: kibibytes, a tab, the folder. */
export function parseDu(text: string): Map<string, number> {
  const sizes = new Map<string, number>();
  for (const line of text.split("\n")) {
    const tab = line.indexOf("\t");
    const kib = Number(line.slice(0, tab).trim());
    if (tab > 0 && Number.isFinite(kib)) sizes.set(line.slice(tab + 1), kib * 1024);
  }
  return sizes;
}

/**
 * What each AI tool keeps now: the blocks its folders take on the disk, as Mint counts them, and what is directly in
 * them. Undefined when the disk did not answer in time.
 */
export async function measureAgents(
  home = homedir(),
  signal?: AbortSignal,
  waitMs = MEASURE_MS,
): Promise<LiveSizes | undefined> {
  const there = (relative: string[]) =>
    relative
      .map((root) => join(home, root))
      .filter((root) => {
        if (unreadable(root, home)) return false;
        try {
          return lstatSync(root).isDirectory();
        } catch {
          return false;
        }
      });
  const found = AGENT_ROOTS.map(([tool, relative]) => ({
    tool,
    roots: there(relative),
    more: there(MORE_ROOTS[tool] ?? []),
  })).filter((entry) => entry.roots.length);
  const at = Date.now();
  if (!found.length) return { at, tools: {} };
  const output = await new Promise<string | undefined>((resolve) => {
    let text = "";
    // It ends 1 when a file went while it looked: what it printed stands.
    const child = spawn(
      "/usr/bin/du",
      ["-k", "-d", "2", ...found.flatMap((entry) => [...entry.roots, ...entry.more])],
      {
        stdio: ["ignore", "pipe", "ignore"],
        signal,
        timeout: waitMs,
      },
    );
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => (text += chunk));
    child.on("error", () => resolve(undefined));
    child.on("close", (_code, stopped) => resolve(stopped ? undefined : text));
  });
  if (output === undefined) return undefined;
  const sizes = parseDu(output);
  const tools: Record<string, LiveTool> = {};
  for (const { tool, roots, more } of found) {
    const known = roots.filter((root) => sizes.has(root));
    if (!known.length) continue;
    const parts: LiveTool["parts"] = [];
    for (const root of known) {
      const inside = [...sizes].flatMap(([path, bytes]) =>
        path.startsWith(`${root}/`) ? [{ name: path.slice(root.length + 1), bytes, path }] : [],
      );
      const opened = OPENED_FOLDERS[tool] ?? [];
      for (const part of inside) {
        const parent = part.name.split("/")[0];
        // A folder that is opened is listed by what is in it, any other as itself.
        if (opened.includes(parent) ? part.name !== parent : part.name === parent) parts.push(part);
      }
      parts.push({ name: "databases", bytes: databaseBytes(root) });
    }
    tools[tool] = {
      bytes: known.reduce((sum, root) => sum + sizes.get(root)!, 0),
      parts,
      folder: known[0],
      more: more.flatMap((path) => {
        const bytes = sizes.get(path);
        return bytes ? [{ name: path.slice(path.lastIndexOf("/") + 1), bytes, path }] : [];
      }),
    };
  }
  return { at, tools };
}

/** The databases a tool keeps directly in its folder (Codex's conversation index is one, 285 MB on Yukun's Mac). */
function databaseBytes(root: string): number {
  try {
    return readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isFile() && /\.(sqlite|db|sqlite3)(-wal|-shm)?$/i.test(entry.name))
      .reduce((sum, entry) => sum + lstatSync(join(root, entry.name)).blocks * 512, 0);
  } catch {
    return 0;
  }
}

export type AgentsRead = {
  answer: AgentsAnswer;
  /** Mint's files as they were read (`agentsStamp`). */
  stamp: string;
  /** Whether Mint has ever scanned this Mac: without, there is no trend and nothing to get back yet. */
  scanned: boolean;
};

async function readJSON(file: string): Promise<unknown> {
  try {
    if (statSync(file).size > MOST_BYTES) return undefined;
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    // Not there yet, or caught half written: the figures it holds are left out, the rest are said.
    return undefined;
  }
}

/** An offered file Mint measured that is still that file: one gone or written since gives nothing back. */
export function unchangedFile(file: SavedFile): boolean {
  try {
    const stat = statSync(file.path);
    if (file.size !== undefined && stat.size !== file.size) return false;
    return file.modifiedMs === undefined || Math.abs(stat.mtimeMs - file.modifiedMs) < 1_000;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code;
    return code !== "ENOENT" && code !== "ENOTDIR";
  }
}

/** Whether a row of the Scan is still on the disk (its link, never what it points to). */
function isThere(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code;
    return code !== "ENOENT" && code !== "ENOTDIR";
  }
}

/**
 * A page's read: when neither the disk nor Mint's files answered, it measures again by itself before it says anything.
 * `onStill` hears that the first wait was not enough. Undefined when it was stopped, or after the last try.
 */
export async function readAgentsPatiently(
  options: ReadOptions & { onStill?: () => void; pauseMs?: number } = {},
): Promise<AgentsRead | undefined> {
  const { onStill, pauseMs = AGAIN_AFTER_MS, ...rest } = options;
  const from = Date.now();
  let read = await readAgents(rest);
  for (let again = 0; !read && again < MEASURES_AGAIN; again++) {
    const left = PAGE_MEASURE_MS - (Date.now() - from);
    if (rest.signal?.aborted || left <= 0) return undefined;
    if (!again) onStill?.();
    await new Promise((resolve) => setTimeout(resolve, pauseMs));
    if (rest.signal?.aborted) return undefined;
    read = await readAgents({ ...rest, waitMs: left });
  }
  return read;
}

type ReadOptions = {
  folder?: string;
  home?: string;
  mint?: boolean;
  signal?: AbortSignal;
  waitMs?: number;
  /** A test's disk. */
  measure?: typeof measureAgents;
};

/** Everything read again and kept for the next opening. Undefined when neither the disk nor Mint's files answered. */
export async function readAgents(options: ReadOptions = {}): Promise<AgentsRead | undefined> {
  const folder = options.folder ?? support();
  const home = options.home ?? homedir();
  const mint = options.mint ?? mintCLIPresent();
  const stamp = agentsStamp(folder, mint);
  const [live, history, offer, report, claims] = await Promise.all([
    (options.measure ?? measureAgents)(home, options.signal, options.waitMs),
    readFolderHistory(join(folder, AGENT_FILES.history), {
      lineDays: LINE_DAYS,
      signal: options.signal,
      only: agentFolders(home),
    }),
    readJSON(join(folder, AGENT_FILES.offer)),
    readJSON(join(folder, AGENT_FILES.report)),
    readJSON(join(folder, AGENT_FILES.claims)),
  ]);
  if (options.signal?.aborted) return undefined;
  const answer = agentsAnswer({
    home,
    mint,
    live,
    days: keptDays(),
    history: history.status === "ok" ? history.history : undefined,
    offer: withMeasured(parseOffer(offer, home), keptMeasured()),
    look: keptLook(),
    report: parseReport(report),
    claims: parseClaims(claims, home),
    unchanged: unchangedFile,
    present: isThere,
  });
  if (!answer) return undefined;
  if (live) keepDay(live);
  const read: AgentsRead = { answer, stamp, scanned: offer !== undefined || claims !== undefined };
  keep(ANSWER_KEY, read);
  return read;
}

function keep(key: string, value: unknown): void {
  try {
    cache.set(key, JSON.stringify(value));
  } catch {
    // Not kept: the next opening reads it again before it draws.
  }
}

function kept<T>(key: string, usable: (value: T) => boolean): T | undefined {
  try {
    const value = JSON.parse(cache.get(key) ?? "null") as T | null;
    return value && usable(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/** Sizes this fresh are not measured again just because the widget came on screen (many times an hour). */
const FRESH_MS = 10 * 60_000;
/** With no AI tool here there is nothing to add up, and the first one is worth seeing at once. */
const FRESH_EMPTY_MS = 30_000;
export function isFresh(read: AgentsRead | undefined, now = Date.now(), stamp = agentsStamp()): boolean {
  if (!read) return false;
  const age = now - read.answer.at;
  return age >= 0 && age < (read.answer.agents.length ? FRESH_MS : FRESH_EMPTY_MS) && read.stamp === stamp;
}

/** The last answer, drawn at once while everything is read again: with Mint, or without it, as it is now. */
export const keptAgents = (mint = mintCLIPresent()): AgentsRead | undefined =>
  kept<AgentsRead>(
    ANSWER_KEY,
    (read) =>
      Array.isArray(read.answer?.agents) &&
      Number.isFinite(read.answer.at) &&
      Boolean(read.stamp?.startsWith(mark(mint))),
  );

/** What a look at Optimizable from Raycast found for each tool, less what an Optimize then took (`LookedOffer`). */
export const keptLook = (): LookedOffer | undefined =>
  kept<LookedOffer>(
    LOOK_KEY,
    // One from after now was kept under a wrong clock: it would stand before every look since.
    (look) =>
      Number.isFinite(look.at) &&
      look.at <= Date.now() + 60_000 &&
      Boolean(look.back) &&
      typeof look.back === "object" &&
      Object.values(look.back).every((tool) => Number.isFinite(tool?.bytes)),
  );
export const keepLook = (look: LookedOffer): void => keep(LOOK_KEY, look);

/**
 * Mint records what an Optimize was expected to give back, and answers what it gave: 582 MB recorded, 787 MB answered
 * (walk 10). The difference of each tool's runs from Raycast is kept, so the page repeats the figure the run ended with,
 * until a Scan of Mint's measures the files itself.
 */
const keptMeasured = (): Record<string, MeasuredMore> =>
  kept<Record<string, MeasuredMore>>(MEASURED_KEY, (value) => typeof value === "object") ?? {};

export type RecordedGiven = { bytes: number; measuredAt?: number };
/** What Mint has recorded as given back by one tool. */
export async function recordedGiven(tool: string, folder = support()): Promise<RecordedGiven> {
  const offer = parseOffer(await readJSON(join(folder, AGENT_FILES.offer)), homedir());
  return { bytes: offer?.given[tool] ?? 0, measuredAt: offer?.givenMeasuredAt };
}

/** A run of one tool ended: `gave` as Mint measured it, with its record as it stood `before` and `after`. */
export function keepMeasured(tool: string, gave: number, before: RecordedGiven, after: RecordedGiven, at = Date.now()) {
  // A Scan measured the files while the run went on: its figure has the run in it.
  if (before.measuredAt !== after.measuredAt) return;
  const all = keptMeasured();
  const bytes = moreSince(all[tool], after.measuredAt) + gave - (after.bytes - before.bytes);
  keep(MEASURED_KEY, { ...all, [tool]: { bytes, at } });
}

const keptDays = (): LiveDay[] => kept<LiveDay[]>(DAYS_KEY, Array.isArray) ?? [];

/** One reading a day, the day's first: with Mint's own record it is never read, and without it the trend starts here. */
function keepDay(live: LiveSizes): void {
  const days = keptDays();
  const today = localDay(live.at);
  if (days.some((day) => localDay(day.at) === today)) return;
  const tools = Object.fromEntries(Object.entries(live.tools).map(([tool, { bytes }]) => [tool, bytes]));
  keep(DAYS_KEY, [...days, { at: live.at, tools }].slice(-(LINE_DAYS + 5)));
}
