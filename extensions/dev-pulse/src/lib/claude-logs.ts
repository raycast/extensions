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

export async function listLogs(
  dir: string,
  since: number,
): Promise<Array<{ path: string; mtimeMs: number; size: number }>> {
  const out: Array<{ path: string; mtimeMs: number; size: number }> = [];
  async function walk(d: string) {
    let entries;
    try {
      entries = await readdir(d, { withFileTypes: true });
    } catch {
      return;
    }
    await Promise.all(
      entries.map(async (e) => {
        const p = join(d, e.name);
        if (e.isDirectory()) return walk(p);
        if (!e.name.endsWith(".jsonl")) return;
        const s = await stat(p);
        if (s.mtimeMs >= since) out.push({ path: p, mtimeMs: s.mtimeMs, size: s.size });
      }),
    );
  }
  await walk(dir);
  return out;
}

export async function parseLog(path: string): Promise<FileUsage> {
  const days: FileUsage = {};
  // Each content block of one API response is logged with the same usage, so count each response once.
  const seen = new Set<string>();
  const lines = createInterface({ input: createReadStream(path, { encoding: "utf8" }), crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line.includes('"usage"')) continue;
    let entry: Entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    const usage = entry.message?.usage;
    if (entry.type !== "assistant" || !usage || !entry.timestamp) continue;
    const id = `${entry.message?.id}:${entry.requestId}`;
    if (seen.has(id)) continue;
    seen.add(id);

    const key = dayKey(new Date(entry.timestamp));
    const day = (days[key] ??= { input: 0, output: 0, cacheRead: 0, sessions: [] });
    day.input += (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0);
    day.output += usage.output_tokens ?? 0;
    day.cacheRead += usage.cache_read_input_tokens ?? 0;
    if (entry.sessionId && !day.sessions.includes(entry.sessionId)) day.sessions.push(entry.sessionId);
  }
  return days;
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
