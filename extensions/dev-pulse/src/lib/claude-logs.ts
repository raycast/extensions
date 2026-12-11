import { createReadStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";

export type DayUsage = { input: number; output: number; cacheRead: number; sessions: string[] };
export type FileUsage = Record<string, DayUsage>;

type Entry = {
  type?: string;
  timestamp?: string;
  sessionId?: string;
  requestId?: string;
  message?: {
    id?: string;
    usage?: {
      input_tokens?: number;
      output_tokens?: number;
      cache_creation_input_tokens?: number;
      cache_read_input_tokens?: number;
    };
  };
};

export function dayKey(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

type LogFile = { path: string; mtimeMs: number; size: number };

export async function listLogs(dir: string, since: number): Promise<LogFile[]> {
  const out: LogFile[] = [];
  async function walk(d: string, isRoot: boolean) {
    let entries;
    try {
      entries = await readdir(d, { withFileTypes: true });
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (isRoot && code === "ENOENT") throw new Error(`No Claude Code logs at ${d}`);
      // A subfolder removed mid-scan is fine; anything else means the totals would be incomplete.
      if (!isRoot && code === "ENOENT") return;
      throw new Error(`Can't read ${d} (${code ?? "unknown error"})`);
    }
    await Promise.all(
      entries.map(async (e) => {
        const p = join(d, e.name);
        if (e.isDirectory()) return walk(p, false);
        if (!e.name.endsWith(".jsonl")) return;
        const s = await stat(p);
        if (s.mtimeMs >= since) out.push({ path: p, mtimeMs: s.mtimeMs, size: s.size });
      }),
    );
  }
  await walk(dir, true);
  return out;
}

type Usage = NonNullable<NonNullable<Entry["message"]>["usage"]>;

export async function parseLog(path: string): Promise<FileUsage> {
  // One API response is logged once per content block. Keep only its last record, which carries the final totals.
  const responses = new Map<string, { timestamp: string; sessionId?: string; usage: Usage }>();
  let lineNo = 0;
  const lines = createInterface({ input: createReadStream(path, { encoding: "utf8" }), crlfDelay: Infinity });
  for await (const line of lines) {
    lineNo++;
    if (!line.includes('"usage"')) continue;
    let entry: Entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    const usage = entry.message?.usage;
    if (entry.type !== "assistant" || !usage || !entry.timestamp) continue;
    const id = entry.message?.id && entry.requestId ? `${entry.message.id}:${entry.requestId}` : `line:${lineNo}`;
    responses.set(id, { timestamp: entry.timestamp, sessionId: entry.sessionId, usage });
  }

  const days: FileUsage = {};
  for (const { timestamp, sessionId, usage } of responses.values()) {
    const key = dayKey(new Date(timestamp));
    const day = (days[key] ??= { input: 0, output: 0, cacheRead: 0, sessions: [] });
    day.input += (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0);
    day.output += usage.output_tokens ?? 0;
    day.cacheRead += usage.cache_read_input_tokens ?? 0;
    if (sessionId && !day.sessions.includes(sessionId)) day.sessions.push(sessionId);
  }
  return days;
}

export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

export function mergeDays(
  files: FileUsage[],
): Map<string, { input: number; output: number; cacheRead: number; sessions: Set<string> }> {
  const merged = new Map<string, { input: number; output: number; cacheRead: number; sessions: Set<string> }>();
  for (const file of files) {
    for (const [key, d] of Object.entries(file)) {
      const m = merged.get(key) ?? { input: 0, output: 0, cacheRead: 0, sessions: new Set<string>() };
      m.input += d.input;
      m.output += d.output;
      m.cacheRead += d.cacheRead;
      d.sessions.forEach((s) => m.sessions.add(s));
      merged.set(key, m);
    }
  }
  return merged;
}
