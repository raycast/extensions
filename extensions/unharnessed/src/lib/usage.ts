import { Cache } from "@raycast/api";
import fs from "fs";
import path from "path";
import { getSessionsDir } from "@/lib/sessions";

/**
 * Token and cost history across every Unharnessed session, read from the usage each
 * assistant message records in its session file.
 *
 * Session files only grow, so each one is read once: the index keeps, per file, how far
 * it was read and its usage per local hour, and later reads start where the last one
 * stopped. The index lives in Raycast's cache so widgets, which start fresh on every
 * refresh, only read what was appended since.
 */

export const HISTORY_DAYS = 14;
const HOUR_MS = 60 * 60 * 1000;
const CACHE_KEY = "usage-index-v1";
/** Stop reading after this long and finish on the next call, so a first scan of a large history cannot time out. */
const SCAN_BUDGET_MS = 12_000;
const CHUNK_BYTES = 1024 * 1024;

export interface Usage {
  /** Input plus output tokens, the count a goal's token budget is charged with. */
  tokens: number;
  cost: number;
  /** Assistant messages. */
  turns: number;
}

interface FileIndex {
  /** Bytes read so far; always the end of a whole line. */
  offset: number;
  /** Usage per local hour, keyed by the hour's start in milliseconds. */
  hours: Record<string, Usage>;
}

interface UsageIndex {
  version: 1;
  files: Record<string, FileIndex>;
}

export interface DayUsage extends Usage {
  /** Local midnight. */
  start: number;
  /** Sessions that answered at least once that day. */
  sessions: number;
}

export interface HourUsage extends Usage {
  start: number;
}

export interface UsageHistory {
  /** The last `HISTORY_DAYS` days, oldest first, today last. */
  days: DayUsage[];
  /** The last 24 hours, oldest first, the current hour last. */
  hours: HourUsage[];
  today: DayUsage;
  /** Whether any session answered in the window. */
  hasUsage: boolean;
  /** False while some files are still to be read: call again to finish. */
  complete: boolean;
}

const cache = new Cache();

function emptyIndex(): UsageIndex {
  return { version: 1, files: {} };
}

function readIndex(): UsageIndex {
  const stored = cache.get(CACHE_KEY);
  if (!stored) return emptyIndex();
  try {
    const parsed = JSON.parse(stored) as UsageIndex;
    return parsed?.version === 1 && parsed.files ? parsed : emptyIndex();
  } catch {
    return emptyIndex();
  }
}

function writeIndex(index: UsageIndex): void {
  cache.set(CACHE_KEY, JSON.stringify(index));
}

export function localHourStart(time: number): number {
  const date = new Date(time);
  date.setMinutes(0, 0, 0);
  return date.getTime();
}

export function localDayStart(time: number): number {
  const date = new Date(time);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/** Local midnight `days - 1` days before today: the first moment the history covers. */
export function windowStart(now: number, days = HISTORY_DAYS): number {
  const date = new Date(localDayStart(now));
  date.setDate(date.getDate() - (days - 1));
  return date.getTime();
}

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** The usage one session line records, when it is an assistant message that reports some. */
export function usageOfLine(line: string): { time: number; usage: Usage } | null {
  // Most lines are tool results and other entries: skip them before parsing.
  if (!line.includes('"usage"') || !line.includes('"assistant"')) return null;
  let entry: unknown;
  try {
    entry = JSON.parse(line);
  } catch {
    return null;
  }
  if (!isObject(entry) || entry.type !== "message" || !isObject(entry.message)) return null;
  const message = entry.message;
  if (message.role !== "assistant" || !isObject(message.usage)) return null;
  const time =
    typeof message.timestamp === "number"
      ? message.timestamp
      : typeof entry.timestamp === "string"
        ? Date.parse(entry.timestamp)
        : NaN;
  if (!Number.isFinite(time)) return null;
  const usage = message.usage;
  const cost = isObject(usage.cost) ? num(usage.cost.total) : num(usage.cost);
  return { time, usage: { tokens: num(usage.input) + num(usage.output), cost, turns: 1 } };
}

function addTo(target: Usage, usage: Usage): void {
  target.tokens += usage.tokens;
  target.cost += usage.cost;
  target.turns += usage.turns;
}

/** Folds whole lines into an hourly record; returns how many bytes of `text` were whole lines. */
export function foldLines(text: string, hours: Record<string, Usage>, since: number): number {
  const end = text.lastIndexOf("\n");
  if (end === -1) return 0;
  for (const line of text.slice(0, end).split("\n")) {
    const found = usageOfLine(line);
    if (!found || found.time < since) continue;
    const key = String(localHourStart(found.time));
    hours[key] ??= { tokens: 0, cost: 0, turns: 0 };
    addTo(hours[key], found.usage);
  }
  return Buffer.byteLength(text.slice(0, end + 1), "utf8");
}

/** Reads a file from `entry.offset` to its end, in chunks, until `deadline`. Returns false if it ran out of time. */
async function readNewLines(file: string, size: number, entry: FileIndex, since: number, deadline: number) {
  const handle = await fs.promises.open(file, "r");
  try {
    let carry = Buffer.alloc(0);
    let position = entry.offset;
    while (position < size) {
      if (Date.now() > deadline) return false;
      const length = Math.min(CHUNK_BYTES, size - position);
      const chunk = Buffer.alloc(length);
      const { bytesRead } = await handle.read(chunk, 0, length, position);
      if (bytesRead === 0) break;
      position += bytesRead;
      const buffer = carry.length ? Buffer.concat([carry, chunk.subarray(0, bytesRead)]) : chunk.subarray(0, bytesRead);
      // Cut at the last newline in bytes, so a multi-byte character is never split.
      const cut = buffer.lastIndexOf(0x0a);
      if (cut === -1) {
        carry = buffer;
        continue;
      }
      foldLines(buffer.subarray(0, cut + 1).toString("utf8"), entry.hours, since);
      entry.offset += cut + 1;
      carry = buffer.subarray(cut + 1);
      // A line longer than the window (a huge tool result) is skipped as a whole.
      if (carry.length > 64 * CHUNK_BYTES) {
        entry.offset += carry.length;
        carry = Buffer.alloc(0);
      }
    }
    return true;
  } finally {
    await handle.close();
  }
}

/** Brings the index up to date with the session files changed in the window. */
async function updateIndex(now: number): Promise<{ index: UsageIndex; complete: boolean }> {
  const since = windowStart(now);
  const deadline = now + SCAN_BUDGET_MS;
  const dir = await getSessionsDir();
  let names: string[] = [];
  try {
    names = (await fs.promises.readdir(dir)).filter((name) => name.endsWith(".jsonl"));
  } catch {
    return { index: emptyIndex(), complete: true };
  }
  const stats = await Promise.all(
    names.map(async (name) => {
      const file = path.join(dir, name);
      try {
        const stat = await fs.promises.stat(file);
        return { file, size: stat.size, mtime: stat.mtimeMs };
      } catch {
        return null;
      }
    }),
  );
  const recent = stats
    .filter((entry): entry is { file: string; size: number; mtime: number } => Boolean(entry && entry.mtime >= since))
    // Newest first: if time runs out, today's numbers are the ones already right.
    .sort((a, b) => b.mtime - a.mtime);

  const previous = readIndex();
  const index = emptyIndex();
  let complete = true;
  for (const { file, size } of recent) {
    const known = previous.files[file];
    // A file that shrank was rewritten: read it again from the start.
    const entry: FileIndex = known && known.offset <= size ? known : { offset: 0, hours: {} };
    for (const key of Object.keys(entry.hours)) if (Number(key) < since) delete entry.hours[key];
    index.files[file] = entry;
    if (entry.offset >= size || !complete) continue;
    try {
      if (!(await readNewLines(file, size, entry, since, deadline))) complete = false;
    } catch {
      // Unreadable for now: keep what was read and try again next time.
    }
  }
  writeIndex(index);
  return { index, complete };
}

/** Sums the index into the daily and hourly history the widgets draw. */
export function summarize(index: UsageIndex, now: number): Omit<UsageHistory, "complete"> {
  const since = windowStart(now);
  const days: DayUsage[] = [];
  const dayIndex = new Map<number, DayUsage>();
  for (let date = new Date(since); date.getTime() <= now; date.setDate(date.getDate() + 1)) {
    const day = { start: date.getTime(), tokens: 0, cost: 0, turns: 0, sessions: 0 };
    days.push(day);
    dayIndex.set(day.start, day);
  }
  const currentHour = localHourStart(now);
  const hours: HourUsage[] = [];
  const hourIndex = new Map<number, HourUsage>();
  for (let offset = 23; offset >= 0; offset--) {
    const hour = { start: localHourStart(currentHour - offset * HOUR_MS), tokens: 0, cost: 0, turns: 0 };
    hours.push(hour);
    hourIndex.set(hour.start, hour);
  }

  let hasUsage = false;
  for (const entry of Object.values(index.files)) {
    const activeDays = new Set<number>();
    for (const [key, usage] of Object.entries(entry.hours)) {
      const start = Number(key);
      if (start < since) continue;
      hasUsage = true;
      const dayStart = localDayStart(start);
      const day = dayIndex.get(dayStart);
      if (day) {
        addTo(day, usage);
        activeDays.add(dayStart);
      }
      const hour = hourIndex.get(start);
      if (hour) addTo(hour, usage);
    }
    for (const dayStart of activeDays) {
      const day = dayIndex.get(dayStart);
      if (day) day.sessions += 1;
    }
  }
  const today = days[days.length - 1];
  return { days, hours, today, hasUsage };
}

/** The usage history, reading only what the session files gained since the last call. */
export async function loadUsageHistory(): Promise<UsageHistory> {
  const now = Date.now();
  const { index, complete } = await updateIndex(now);
  return { ...summarize(index, now), complete };
}
