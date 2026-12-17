import { randomUUID } from "crypto";
import { mkdir, open, readdir, readFile, rename, stat, writeFile } from "fs/promises";
import { homedir } from "os";
import { basename, dirname, join } from "path";
import { format, startOfWeek } from "date-fns";
import type {
  Block,
  DailyUsageResponse,
  MonthlyUsageResponse,
  SessionResponse,
  WeeklyUsageResponse,
} from "../types/usage-types";

/** [epoch ms, model, input, output, cache write 5m, cache write 1h, cache read, dedupe key] */
type Entry = [number, string, number, number, number, number, number, string];
type IndexedFile = { mtimeMs: number; offset: number; project: string; entries: Entry[] };
type Index = { version: 1; files: Record<string, IndexedFile> };
export type Price = { input: number; output: number; cacheRead?: number; cacheWrite?: number; cacheWrite1h?: number };

export type LocalUsage = {
  daily: DailyUsageResponse[];
  weekly: WeeklyUsageResponse[];
  monthly: MonthlyUsageResponse[];
  sessions: SessionResponse[];
  totals: Totals;
  blocks: Block[];
};
type Totals = {
  inputTokens: number;
  outputTokens: number;
  cacheCreationTokens: number;
  cacheReadTokens: number;
  totalTokens: number;
  totalCost: number;
};

const PRICES_URL = "https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json";
const PRICES_MAX_AGE = 24 * 60 * 60 * 1000;
const BLOCK_MS = 5 * 60 * 60 * 1000;
const USAGE = Buffer.from('"usage"');

export function logRoots(home = homedir(), env = process.env): string[] {
  const configured = env.CLAUDE_CONFIG_DIR?.split(",")
    .map((dir) => dir.trim())
    .filter(Boolean);
  const dirs = configured?.length ? configured : [join(home, ".claude"), join(home, ".config", "claude")];
  return dirs.map((dir) => join(dir, "projects"));
}

async function listLogs(root: string): Promise<string[]> {
  try {
    const names = await readdir(root, { recursive: true });
    return names.filter((name) => name.endsWith(".jsonl")).map((name) => join(root, name));
  } catch {
    return [];
  }
}

export function parseLine(line: string): { entry: Entry; cwd?: string } | undefined {
  let row: Record<string, unknown>;
  try {
    row = JSON.parse(line);
  } catch {
    return undefined;
  }
  const message = row.message as Record<string, unknown> | undefined;
  const usage = message?.usage as Record<string, unknown> | undefined;
  const model = message?.model;
  const at = typeof row.timestamp === "string" ? Date.parse(row.timestamp) : NaN;
  if (row.type !== "assistant" || !usage || typeof model !== "string" || model === "<synthetic>" || isNaN(at)) {
    return undefined;
  }
  const n = (value: unknown) => (typeof value === "number" && isFinite(value) ? value : 0);
  const hour = n((usage.cache_creation as Record<string, unknown> | undefined)?.ephemeral_1h_input_tokens);
  const created = n(usage.cache_creation_input_tokens);
  const key =
    typeof message?.id === "string" ? `${message.id}:${typeof row.requestId === "string" ? row.requestId : ""}` : "";
  return {
    entry: [
      at,
      model,
      n(usage.input_tokens),
      n(usage.output_tokens),
      Math.max(0, created - hour),
      hour,
      n(usage.cache_read_input_tokens),
      key,
    ],
    cwd: typeof row.cwd === "string" ? row.cwd : undefined,
  };
}

/** Reads complete lines from `start` to `end` and returns the offset just past the last one. */
async function readNewLines(path: string, start: number, end: number, onLine: (line: string) => void): Promise<number> {
  const handle = await open(path, "r");
  try {
    const chunk = Buffer.allocUnsafe(8 << 20);
    let consumed = start;
    let position = start;
    let carry = Buffer.alloc(0);
    while (position < end) {
      const { bytesRead } = await handle.read(chunk, 0, Math.min(chunk.length, end - position), position);
      if (!bytesRead) break;
      position += bytesRead;
      const data = carry.length ? Buffer.concat([carry, chunk.subarray(0, bytesRead)]) : chunk.subarray(0, bytesRead);
      // Only lines that mention usage can carry tokens, so skip straight between them.
      let from = 0;
      for (let hit = data.indexOf(USAGE, from); hit !== -1; hit = data.indexOf(USAGE, from)) {
        const lineEnd = data.indexOf(10, hit);
        if (lineEnd === -1) break;
        onLine(data.toString("utf8", data.lastIndexOf(10, hit) + 1, lineEnd));
        from = lineEnd + 1;
      }
      const done = data.lastIndexOf(10) + 1;
      consumed += done;
      carry = Buffer.from(data.subarray(done));
    }
    return consumed;
  } finally {
    await handle.close();
  }
}

/** Brings the index up to date, reading only what was appended to each log since the last pass. */
export async function updateIndex(index: Index, roots: string[]): Promise<boolean> {
  let changed = false;
  const seen = new Set<string>();
  for (const root of roots) {
    for (const path of await listLogs(root)) {
      seen.add(path);
      const info = await stat(path).catch(() => undefined);
      if (!info) continue;
      let file = index.files[path];
      if (file && file.mtimeMs === info.mtimeMs && file.offset <= info.size) continue;
      if (!file || info.size < file.offset) {
        file = { mtimeMs: 0, offset: 0, project: basename(dirname(path)), entries: [] };
      }
      const current = file;
      current.offset = await readNewLines(path, current.offset, info.size, (line) => {
        const parsed = parseLine(line);
        if (!parsed) return;
        current.entries.push(parsed.entry);
        if (parsed.cwd) current.project = basename(parsed.cwd);
      });
      current.mtimeMs = info.mtimeMs;
      index.files[path] = current;
      changed = true;
    }
  }
  for (const path of Object.keys(index.files)) {
    if (!seen.has(path)) {
      delete index.files[path];
      changed = true;
    }
  }
  return changed;
}

export function priceFor(model: string, prices: Record<string, Price>): Price | undefined {
  const undated = model.replace(/-\d{8}$/, "");
  return prices[model] ?? prices[undated] ?? FALLBACK_PRICES[undated];
}

export function costOf(entry: Entry, price: Price | undefined): number {
  if (!price) return 0;
  const [, , input, output, write, write1h, read] = entry;
  return (
    input * price.input +
    output * price.output +
    read * (price.cacheRead ?? price.input) +
    write * (price.cacheWrite ?? price.input) +
    write1h * (price.cacheWrite1h ?? price.cacheWrite ?? price.input)
  );
}

export function parsePrices(table: unknown): Record<string, Price> {
  const prices: Record<string, Price> = {};
  if (!table || typeof table !== "object") return prices;
  const num = (value: unknown) => (typeof value === "number" && value >= 0 ? value : undefined);
  for (const [model, value] of Object.entries(table as Record<string, Record<string, unknown>>)) {
    if (!/^(claude-|gpt-|codex-)/.test(model) || !value || typeof value !== "object") continue;
    const input = num(value.input_cost_per_token);
    const output = num(value.output_cost_per_token);
    if (input === undefined || output === undefined) continue;
    prices[model] = {
      input,
      output,
      cacheRead: num(value.cache_read_input_token_cost),
      cacheWrite: num(value.cache_creation_input_token_cost),
      cacheWrite1h: num(value.cache_creation_input_token_cost_above_1hr),
    };
  }
  return prices;
}

/** Claude's prices per million tokens, for when the table can't be downloaded or has dropped a retired model. */
const perMillion = (input: number, output: number, cacheRead: number): Price => ({
  input: input / 1e6,
  output: output / 1e6,
  cacheRead: cacheRead / 1e6,
  cacheWrite: (input * 1.25) / 1e6,
  cacheWrite1h: (input * 2) / 1e6,
});
export const FALLBACK_PRICES: Record<string, Price> = {
  "claude-fable-5-2": perMillion(8, 40, 0.2),
  "claude-fable-5-1": perMillion(10, 50, 0.25),
  "claude-fable-5": perMillion(10, 50, 1),
  "claude-mythos-5-2": perMillion(8, 40, 0.2),
  "claude-mythos-5-1": perMillion(10, 50, 0.25),
  "claude-mythos-5": perMillion(10, 50, 1),
  "claude-opus-5-5": perMillion(4, 20, 0.2),
  "claude-opus-5": perMillion(5, 25, 0.5),
  "claude-opus-4-8": perMillion(5, 25, 0.5),
  "claude-opus-4-7": perMillion(5, 25, 0.5),
  "claude-opus-4-6": perMillion(5, 25, 0.5),
  "claude-opus-4-5": perMillion(5, 25, 0.5),
  "claude-sonnet-5-5": perMillion(2, 10, 0.1),
  "claude-sonnet-5": perMillion(2, 10, 0.2),
  "claude-sonnet-4-6": perMillion(3, 15, 0.3),
  "claude-sonnet-4-5": perMillion(3, 15, 0.3),
  "claude-haiku-5-5": perMillion(0.1, 0.5, 0.01),
  "claude-haiku-4-5": perMillion(1, 5, 0.1),
  "claude-opus-4-1": perMillion(15, 75, 1.5),
  "claude-opus-4": perMillion(15, 75, 1.5),
  "claude-sonnet-4": perMillion(3, 15, 0.3),
  "claude-3-7-sonnet": perMillion(3, 15, 0.3),
  "claude-3-5-sonnet": perMillion(3, 15, 0.3),
  "claude-3-5-haiku": perMillion(0.8, 4, 0.08),
  "claude-3-opus": perMillion(15, 75, 1.5),
};

/** Shares Brim's price table, so the two never download it twice. */
export async function loadPrices(home: string, now: number): Promise<Record<string, Price>> {
  const path = join(home, ".brim", "model-prices.json");
  let saved: Record<string, Price> | undefined;
  try {
    saved = JSON.parse(await readFile(path, "utf8"));
    if (now - (await stat(path)).mtimeMs < PRICES_MAX_AGE) return saved!;
  } catch {
    // No saved table yet.
  }
  try {
    const response = await fetch(PRICES_URL, { signal: AbortSignal.timeout(10_000) });
    const fresh = response.ok ? parsePrices(await response.json()) : {};
    if (Object.keys(fresh).length === 0) return saved ?? FALLBACK_PRICES;
    await mkdir(dirname(path), { recursive: true, mode: 0o700 });
    await writeFile(path, JSON.stringify(fresh));
    return fresh;
  } catch {
    return saved ?? FALLBACK_PRICES;
  }
}

type Row = Totals & {
  models: Map<string, { input: number; output: number; write: number; read: number; cost: number }>;
};

const emptyRow = (): Row => ({
  inputTokens: 0,
  outputTokens: 0,
  cacheCreationTokens: 0,
  cacheReadTokens: 0,
  totalTokens: 0,
  totalCost: 0,
  models: new Map(),
});

function add(row: Row, entry: Entry, cost: number) {
  const [, model, input, output, write, write1h, read] = entry;
  row.inputTokens += input;
  row.outputTokens += output;
  row.cacheCreationTokens += write + write1h;
  row.cacheReadTokens += read;
  row.totalTokens += input + output + write + write1h + read;
  row.totalCost += cost;
  const breakdown = row.models.get(model) ?? { input: 0, output: 0, write: 0, read: 0, cost: 0 };
  breakdown.input += input;
  breakdown.output += output;
  breakdown.write += write + write1h;
  breakdown.read += read;
  breakdown.cost += cost;
  row.models.set(model, breakdown);
}

function finish({ models, ...totals }: Row) {
  return {
    ...totals,
    modelsUsed: [...models.keys()],
    modelBreakdowns: [...models].map(([modelName, b]) => ({
      modelName,
      inputTokens: b.input,
      outputTokens: b.output,
      cacheCreationTokens: b.write,
      cacheReadTokens: b.read,
      cost: b.cost,
    })),
  };
}

function grouped(entries: Entry[], costs: number[], key: (at: number) => string) {
  const rows = new Map<string, Row>();
  entries.forEach((entry, i) => {
    const k = key(entry[0]);
    const row = rows.get(k) ?? emptyRow();
    add(row, entry, costs[i]);
    rows.set(k, row);
  });
  return [...rows].sort(([a], [b]) => a.localeCompare(b)).map(([k, row]) => ({ key: k, ...finish(row) }));
}

/** Five-hour blocks from each block's first hour, as Claude Code counts its session window. */
function blocks(entries: Entry[], costs: number[], now: number): Block[] {
  const result: Block[] = [];
  let current: { start: number; last: number; first: number; row: Row } | undefined;
  const close = () => {
    if (!current) return;
    const { start, first, last, row } = current;
    const isActive = now - last < BLOCK_MS && now < start + BLOCK_MS;
    const minutes = (last - first) / 60_000;
    const costPerHour = minutes > 0 ? row.totalCost / (minutes / 60) : 0;
    const remainingMinutes = Math.max(0, (start + BLOCK_MS - now) / 60_000);
    result.push({
      id: new Date(start).toISOString(),
      startTime: new Date(start).toISOString(),
      endTime: new Date(start + BLOCK_MS).toISOString(),
      actualEndTime: new Date(last).toISOString(),
      isActive,
      isGap: false,
      totalTokens: row.totalTokens,
      costUSD: row.totalCost,
      models: [...row.models.keys()],
      burnRate: isActive && minutes > 0 ? { costPerHour, tokensPerMinute: row.totalTokens / minutes } : null,
      projection:
        isActive && minutes > 0
          ? {
              remainingMinutes,
              totalCost: row.totalCost + (costPerHour * remainingMinutes) / 60,
              totalTokens: row.totalTokens + (row.totalTokens / minutes) * remainingMinutes,
            }
          : null,
    });
  };
  entries.forEach((entry, i) => {
    const at = entry[0];
    if (!current || at - current.start >= BLOCK_MS || at - current.last >= BLOCK_MS) {
      close();
      const hour = new Date(at);
      hour.setUTCMinutes(0, 0, 0);
      current = { start: hour.getTime(), first: at, last: at, row: emptyRow() };
    }
    current.last = at;
    add(current.row, entry, costs[i]);
  });
  close();
  return result;
}

export function summarize(index: Index, prices: Record<string, Price>, now: number): LocalUsage {
  const seen = new Set<string>();
  const all: Entry[] = [];
  const bySession = new Map<string, { project: string; entries: Entry[] }>();
  for (const [path, file] of Object.entries(index.files)) {
    const session = { project: file.project, entries: [] as Entry[] };
    for (const entry of file.entries) {
      const key = entry[7];
      if (key) {
        if (seen.has(key)) continue;
        seen.add(key);
      }
      all.push(entry);
      session.entries.push(entry);
    }
    if (session.entries.length) bySession.set(basename(path, ".jsonl"), session);
  }
  all.sort((a, b) => a[0] - b[0]);
  const costs = all.map((entry) => costOf(entry, priceFor(entry[1], prices)));
  const totals = emptyRow();
  all.forEach((entry, i) => add(totals, entry, costs[i]));

  const recent = all.findIndex((entry) => entry[0] >= now - 3 * 24 * 60 * 60 * 1000);
  return {
    daily: grouped(all, costs, (at) => format(at, "yyyy-MM-dd")).map(({ key, ...row }) => ({ date: key, ...row })),
    weekly: grouped(all, costs, (at) => format(startOfWeek(at, { weekStartsOn: 1 }), "yyyy-MM-dd")).map(
      ({ key, ...row }) => ({ week: key, ...row }),
    ),
    monthly: grouped(all, costs, (at) => format(at, "yyyy-MM")).map(({ key, ...row }) => ({ month: key, ...row })),
    sessions: [...bySession].map(([, { project, entries }]) => {
      const row = emptyRow();
      entries.forEach((entry) => add(row, entry, costOf(entry, priceFor(entry[1], prices))));
      const last = Math.max(...entries.map((entry) => entry[0]));
      return { sessionId: project, lastActivity: new Date(last).toISOString(), ...finish(row) };
    }),
    totals: {
      inputTokens: totals.inputTokens,
      outputTokens: totals.outputTokens,
      cacheCreationTokens: totals.cacheCreationTokens,
      cacheReadTokens: totals.cacheReadTokens,
      totalTokens: totals.totalTokens,
      totalCost: totals.totalCost,
    },
    blocks: recent === -1 ? [] : blocks(all.slice(recent), costs.slice(recent), now),
  };
}

let pending: Promise<LocalUsage> | undefined;

/**
 * Claude Code's usage, read straight from its logs. Each log is read once and only its new lines after
 * that, so a refresh costs little however long the history grows.
 */
export function readLocalUsage(indexPath: string, home = homedir()): Promise<LocalUsage> {
  pending ??= (async () => {
    let index: Index = { version: 1, files: {} };
    try {
      const saved = JSON.parse(await readFile(indexPath, "utf8"));
      if (saved?.version === 1 && saved.files) index = saved;
    } catch {
      // First pass, or an unreadable index: read every log again.
    }
    const now = Date.now();
    const [changed, prices] = await Promise.all([updateIndex(index, logRoots(home)), loadPrices(home, now)]);
    if (changed) {
      await mkdir(dirname(indexPath), { recursive: true });
      // Several widgets can refresh at once, each in its own process, so none may read a half-written index.
      const draft = `${indexPath}.${randomUUID()}`;
      await writeFile(draft, JSON.stringify(index));
      await rename(draft, indexPath);
    }
    return summarize(index, prices, now);
  })().finally(() => {
    pending = undefined;
  });
  return pending;
}
