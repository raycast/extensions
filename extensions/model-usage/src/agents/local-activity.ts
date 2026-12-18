import { createReadStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { DAY, dayKey, type Activity } from "./activity.ts";
import { hashAuthKey } from "./usage-cache.ts";

type Provider = "claude" | "codex";
type FileCache = { get: (key: string) => string | undefined; set: (key: string, value: string) => void };

// Standard USD per million tokens, December 2026. No guessing for unknown models.
// https://platform.claude.com/docs/en/about-claude/pricing
// https://developers.openai.com/api/docs/pricing
function rates(model: string, input: number): number[] | undefined {
  const id = model.replace(/-20\d{6}$/, "");
  switch (id) {
    case "claude-fable-5-2":
    case "claude-mythos-5-2":
      return [8, 40, 0.2];
    case "claude-opus-5-5":
      return [4, 20, 0.2];
    case "claude-sonnet-5-5":
      return [2, 10, 0.1];
    case "claude-haiku-5-5":
      return input > 100000 ? [0.5, 2.5, 0.05] : [0.1, 0.5, 0.01];
    case "claude-fable-5-1":
    case "claude-mythos-5-1":
      return [10, 50, 0.25];
    case "claude-fable-5":
    case "claude-mythos-5":
      return [10, 50, 1];
    case "claude-opus-5":
    case "claude-opus-4-8":
    case "claude-opus-4-7":
    case "claude-opus-4-6":
    case "claude-opus-4-5":
      return [5, 25, 0.5];
    case "claude-sonnet-5":
      return [2, 10, 0.2];
    case "claude-sonnet-4-6":
    case "claude-sonnet-4-5":
    case "claude-sonnet-4":
      return [3, 15, 0.3];
    case "claude-haiku-4-5":
      return [1, 5, 0.1];
    case "gpt-6.2-astra":
    case "gpt-6.3-astra":
      return [8, 40, 0.4];
    case "gpt-6.2-sol":
      return [2, 10, 0.1];
    case "gpt-6.1-terra":
      return [1, 5, 0.05];
    case "gpt-6-luna":
      return [0.1, 0.5, 0.01];
  }
}

function count(n: unknown): number {
  return typeof n === "number" && Number.isSafeInteger(n) && n > 0 ? n : 0;
}

/** Extract counters only. Codex includes cached tokens in input, Claude reports them separately. */
export async function readSession(file: string, provider: Provider): Promise<Activity[]> {
  const totals = new Map<string, Activity>();
  const seen = new Set<string>();
  let model = "Unknown model";
  let lastTotal = 0;
  const stream = createReadStream(file, { encoding: "utf8" });
  const lines = createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const line of lines) {
      if (
        provider === "claude"
          ? !line.includes('"assistant"') || !line.includes('"usage"')
          : !line.includes('"token_count"') && !line.includes('"turn_context"')
      )
        continue;
      try {
        const event = JSON.parse(line);
        if (provider === "codex" && event.type === "turn_context") {
          model = typeof event.payload?.model === "string" ? event.payload.model : "Unknown model";
          continue;
        }
        if (typeof event.timestamp !== "string" || !Number.isFinite(Date.parse(event.timestamp))) continue;
        const date = dayKey(Date.parse(event.timestamp));
        let input: number,
          output: number,
          cached: number,
          written: number,
          longWrites = 0;
        if (provider === "claude") {
          const msg = event.message;
          if (event.type !== "assistant" || !msg?.usage || typeof msg.model !== "string" || msg.model === "<synthetic>")
            continue;
          if (msg.id) {
            const id = JSON.stringify([event.requestId, msg.id]);
            if (seen.has(id)) continue;
            seen.add(id);
          }
          model = msg.model;
          const u = msg.usage;
          cached = count(u.cache_read_input_tokens);
          written = count(u.cache_creation_input_tokens);
          longWrites = Math.min(written, count(u.cache_creation?.ephemeral_1h_input_tokens));
          input = count(u.input_tokens) + cached + written;
          output = count(u.output_tokens);
        } else {
          if (event.type !== "event_msg" || event.payload?.type !== "token_count") continue;
          const info = event.payload.info;
          const u = info?.last_token_usage;
          if (!u) continue;
          const cumulative = count(info.total_token_usage?.total_tokens);
          if (cumulative && cumulative === lastTotal) continue;
          lastTotal = cumulative;
          input = count(u.input_tokens);
          cached = Math.min(input, count(u.cached_input_tokens));
          written = Math.min(input - cached, count(u.cache_write_input_tokens));
          output = count(u.output_tokens);
        }
        if (!input && !output) continue;
        const key = date + model;
        const row: Activity = totals.get(key) ?? { date, model, input: 0, output: 0, cached: 0 };
        row.input += input;
        row.output += output;
        row.cached = (row.cached ?? 0) + cached;
        const price = rates(model, input);
        if (price) {
          const [base, out, read] = price;
          row.cost =
            (row.cost ?? 0) +
            (base * (input - cached + written * 0.25 + longWrites * 0.75) + cached * read + out * output) / 1e6;
        }
        totals.set(key, row);
      } catch {
        // Ignore a malformed line or an unfinished write at the end of a live session.
      }
    }
  } finally {
    stream.destroy();
  }
  return [...totals.values()];
}

async function* logs(root: string): AsyncGenerator<string> {
  const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const file = join(root, entry.name);
    if (entry.isDirectory()) yield* logs(file);
    else if (entry.isFile() && entry.name.endsWith(".jsonl")) yield file;
  }
}

/** No paths, prompt content or response text are persisted in the aggregate index. */
export async function localActivity(
  root: string,
  provider: Provider,
  cache: FileCache,
  now: number,
  signal?: AbortSignal,
): Promise<Activity[]> {
  const result: Activity[] = [];
  const start = Date.parse(dayKey(now - 29 * DAY));
  for await (const file of logs(root)) {
    if (signal?.aborted) break;
    try {
      const { size, mtimeMs } = await stat(file);
      if (mtimeMs < start) continue;
      const key = hashAuthKey(provider + ":" + file);
      const version = size + ":" + mtimeMs;
      const raw = cache.get(key);
      let index: { version: string; rows: Activity[] } | undefined;
      if (raw)
        try {
          index = JSON.parse(raw);
        } catch {
          /* rebuild below */
        }
      if (index?.version !== version || !Array.isArray(index.rows)) {
        index = { version, rows: (await readSession(file, provider)).filter((row) => row.date >= dayKey(start)) };
        cache.set(key, JSON.stringify(index));
      }
      result.push(...index.rows);
    } catch {
      // Individual logs can disappear during rotation.
    }
  }
  return result;
}
