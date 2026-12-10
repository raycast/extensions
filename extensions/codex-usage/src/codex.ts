import { spawn } from "node:child_process";
import { constants } from "node:fs";
import { access, open, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, isAbsolute, join, relative, sep } from "node:path";
import { createInterface } from "node:readline";

type RecordValue = Record<string, unknown>;
type RateStatus = "ready" | "sign-in" | "api-key" | "unavailable";

export type Options = { codexPath?: string; codexHome?: string };
export type UsageWindow = { id: string; remaining: number; duration?: number; resetsAt?: number };
export type SessionUsage = { total: number; recordedAt?: number };
export type CreditUsage = {
  balance?: number | "unlimited";
  resetsAvailable?: number;
  monthlySpend?: { used: number; limit?: number; resetsAt?: number };
};
export type RecentChat = { id: string; title: string; directory?: string; updatedAt?: number };

export type Usage = {
  status?: "missing-codex" | "invalid-path";
  rateStatus: RateStatus;
  windows: UsageWindow[];
  session?: SessionUsage;
  credits?: CreditUsage;
  recentChats?: RecentChat[];
};

const appBundles = ["ChatGPT.app", "Codex.app"];
const binDirectories = [".local/bin", ".codex/bin", ".volta/bin", ".bun/bin", ".asdf/shims"];
const timeoutMs = 9_000;
const maxRolloutBytes = 8 * 1024 * 1024;
const maxResponseBytes = 8 * 1024 * 1024;
const maxUnixSeconds = 8_640_000_000_000;

function record(value: unknown): RecordValue | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as RecordValue) : undefined;
}

function number(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function unixSeconds(value: unknown): number | undefined {
  const timestamp = number(value);
  return timestamp && timestamp <= maxUnixSeconds ? timestamp : undefined;
}

function decode(line: string): RecordValue | undefined {
  try {
    return record(JSON.parse(line));
  } catch {
    return undefined;
  }
}

function absolutePath(value?: string): string | undefined {
  const path = value?.trim();
  return path?.startsWith("~/") ? join(homedir(), path.slice(2)) : path || undefined;
}

async function codexExecutable(preferred?: string): Promise<string | undefined> {
  const candidates = preferred
    ? [preferred]
    : [
        ...(process.env.PATH ?? "")
          .split(delimiter)
          .filter(isAbsolute)
          .map((dir) => join(dir, "codex")),
        ...binDirectories.map((dir) => join(homedir(), dir, "codex")),
        "/opt/homebrew/bin/codex",
        "/usr/local/bin/codex",
        ...["/Applications", join(homedir(), "Applications")].flatMap((dir) =>
          appBundles.map((app) => join(dir, app, "Contents/Resources/codex-cli/bin/codex")),
        ),
      ];

  for (const candidate of new Set(candidates)) {
    try {
      if (!(await stat(candidate)).isFile()) continue;
      await access(candidate, constants.X_OK);
      return candidate;
    } catch {
      // Continue discovering standard installs.
    }
  }
}

function quotaBuckets(result: unknown) {
  const response = record(result);
  const buckets = record(response?.rateLimitsByLimitId);
  return [record(buckets?.codex), record(response?.rateLimits)];
}

export function quotaWindows(result: unknown): UsageWindow[] {
  for (const bucket of quotaBuckets(result)) {
    const windows: UsageWindow[] = [];
    for (const id of ["primary", "secondary"]) {
      const window = record(bucket?.[id]);
      const used = number(window?.usedPercent);
      if (used === undefined) continue;
      windows.push({
        id,
        remaining: Math.max(0, 100 - used),
        duration: number(window?.windowDurationMins) || undefined,
        resetsAt: unixSeconds(window?.resetsAt),
      });
    }
    if (windows.length > 0) return windows;
  }
  return [];
}

function decimal(value: unknown): number | undefined {
  if (typeof value !== "string" || !/^-?\d+(?:\.\d+)?$/.test(value)) return;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function readCredits(result: unknown): CreditUsage | undefined {
  const resetsAvailable = number(record(record(result)?.rateLimitResetCredits)?.availableCount);
  let balance: CreditUsage["balance"];
  let monthlySpend: CreditUsage["monthlySpend"];

  for (const bucket of quotaBuckets(result)) {
    const credits = record(bucket?.credits);
    balance ??= credits?.unlimited === true ? "unlimited" : decimal(credits?.balance);

    const spend = record(bucket?.individualLimit);
    if (!monthlySpend && spend && (spend.unit === undefined || spend.unit === null || spend.unit === "credit")) {
      const used = decimal(spend.used);
      if (used !== undefined) {
        monthlySpend = { used, limit: decimal(spend.limit), resetsAt: unixSeconds(spend.resetsAt) };
      }
    }
  }
  if (balance !== undefined || resetsAvailable !== undefined || monthlySpend) {
    return { balance, resetsAvailable, monthlySpend };
  }
}

export function parseRecentChats(threads: unknown[]): RecentChat[] {
  const chats: RecentChat[] = [];
  const seen = new Set<string>();
  for (const entry of threads) {
    const thread = record(entry);
    if (!thread || thread.parentThreadId || thread.ephemeral || typeof thread.id !== "string") continue;
    const id = thread.id.toLowerCase();
    if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(id) || seen.has(id)) continue;
    seen.add(id);
    const directory = typeof thread.cwd === "string" && isAbsolute(thread.cwd) ? thread.cwd : undefined;
    const title = typeof thread.name === "string" ? thread.name.replace(/\s+/g, " ").trim().slice(0, 240) : "";
    chats.push({ id, title: title || "Untitled Chat", directory, updatedAt: unixSeconds(thread.updatedAt) });
  }
  return chats;
}

export function parseUsageEvent(line: string): SessionUsage | undefined {
  if (!line.includes('"token_count"')) return;
  const event = decode(line);
  const payload = record(event?.payload);
  if (event?.type !== "event_msg" || payload?.type !== "token_count") return;
  const info = record(payload.info);
  const total = number(record(info?.total_token_usage)?.total_tokens);
  if (total === undefined) return;
  const timestamp = typeof event.timestamp === "string" ? Date.parse(event.timestamp) : NaN;
  return { total, recordedAt: number(timestamp) };
}

export async function readSessionUsage(path: string, sessionsDirectory: string): Promise<SessionUsage | undefined> {
  if (!isAbsolute(path) || !path.endsWith(".jsonl")) return;
  const [root, resolvedPath] = await Promise.all([realpath(sessionsDirectory), realpath(path)]);
  const relativePath = relative(root, resolvedPath);
  if (!relativePath || relativePath === ".." || relativePath.startsWith(`..${sep}`) || isAbsolute(relativePath)) return;
  const file = await open(resolvedPath, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size === 0) return;
    const start = Math.max(0, stat.size - maxRolloutBytes);
    const buffer = Buffer.allocUnsafe(stat.size - start);
    const { bytesRead } = await file.read(buffer, 0, buffer.length, start);
    const tail = buffer.subarray(0, bytesRead);
    let end = tail.length;

    // Drop the leading partial line when reading a long rollout's tail.
    while (end > 0) {
      const newline = tail.lastIndexOf(10, end - 1);
      if (newline < 0 && start > 0) return;
      const usage = parseUsageEvent(tail.toString("utf8", newline + 1, end));
      if (usage) return usage;
      end = newline;
    }
  } finally {
    await file.close();
  }
}

type ServerResult = { quota?: unknown; threads?: unknown[]; rateStatus: RateStatus };

function serverEnvironment(home: string): NodeJS.ProcessEnv {
  const inherited = Object.entries(process.env).filter(([key]) =>
    /^(?:PATH|HOME|USER|LOGNAME|TMPDIR|LANG|LC_\w+|HTTPS?_PROXY|ALL_PROXY|NO_PROXY|SSL_CERT_(?:FILE|DIR)|OPENAI_API_KEY)$/i.test(
      key,
    ),
  );
  return { ...Object.fromEntries(inherited), CODEX_HOME: home };
}

function readServer(
  executable: string,
  home: string,
  threadLimit: number,
  signal?: AbortSignal,
): Promise<ServerResult> {
  return new Promise((resolve) => {
    const snapshot: ServerResult = { rateStatus: "unavailable" };
    const child = spawn(executable, ["app-server"], {
      cwd: homedir(),
      env: serverEnvironment(home),
      stdio: ["pipe", "pipe", "ignore"],
      signal,
    });
    const output = createInterface({ input: child.stdout });
    const pending = new Set([1, 2]);
    let responseBytes = 0;
    let finished = false;
    const timer = setTimeout(() => finish(true), timeoutMs);

    function finish(force = false) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      output.close();
      child.stdin.end();
      if (force) child.kill("SIGKILL");
      else {
        const grace = setTimeout(() => child.kill("SIGKILL"), 1_000);
        child.once("close", () => clearTimeout(grace));
      }
      resolve(snapshot);
    }

    child.on("error", () => finish(true));
    child.on("close", () => finish());
    child.stdin.on("error", () => finish(true));
    child.stdout.on("data", (chunk: Buffer) => {
      responseBytes += chunk.length;
      if (responseBytes > maxResponseBytes) finish(true);
    });
    const send = (method: string, id?: number, params?: unknown) => {
      child.stdin.write(JSON.stringify({ id, method, params }) + "\n");
    };
    output.on("line", (line) => {
      if (finished) return;
      const message = decode(line);
      if (!message) return;
      const result = record(message.result);
      if (message.id === 0) {
        if (!result) return finish();
        send("initialized", undefined, {});
        send("account/rateLimits/read", 1);
        send("thread/list", 2, {
          limit: threadLimit,
          sortKey: "updated_at",
          currentAccountOnly: true,
          modelProviders: [],
          sourceKinds: ["cli", "vscode", "appServer", "exec"],
        });
      }
      if (message.id === 1) {
        snapshot.quota = result;
        if (!result) {
          const error = record(message.error)?.message;
          const detail = typeof error === "string" ? error : "";
          if (/api[ -]?key|does not support.*rate limit/i.test(detail)) snapshot.rateStatus = "api-key";
          if (/login required|log in|logged in|not authenticated|authentication required/i.test(detail)) {
            snapshot.rateStatus = "sign-in";
          }
        }
        pending.delete(1);
      }
      if (message.id === 2) {
        if (Array.isArray(result?.data)) snapshot.threads = result.data.slice(0, threadLimit);
        pending.delete(2);
      }
      if (pending.size === 0) finish();
    });
    send("initialize", 0, {
      clientInfo: { name: "raycast_codex_usage", version: "0.3.0" },
      capabilities: { experimentalApi: false, requestAttestation: false, explicitGatewayOauth: true },
    });
  });
}

export async function getUsage(
  options: Options = {},
  signal?: AbortSignal,
  includeRecentChats = false,
): Promise<Usage> {
  const preferred = absolutePath(options.codexPath);
  const home = absolutePath(options.codexHome || process.env.CODEX_HOME) ?? join(homedir(), ".codex");
  const empty: Usage = { windows: [], rateStatus: "unavailable" };
  if ((preferred && !isAbsolute(preferred)) || !isAbsolute(home)) return { ...empty, status: "invalid-path" };
  const executable = await codexExecutable(preferred);
  if (!executable) return { ...empty, status: "missing-codex" };

  const snapshot = await readServer(executable, home, includeRecentChats ? 20 : 6, signal);
  const windows = quotaWindows(snapshot.quota);
  const credits = readCredits(snapshot.quota);
  const rateStatus = windows.length > 0 || credits ? "ready" : snapshot.rateStatus;
  const usage: Usage = { windows, rateStatus, credits };
  if (includeRecentChats && snapshot.threads) usage.recentChats = parseRecentChats(snapshot.threads);
  for (const entry of snapshot.threads?.slice(0, 6) ?? []) {
    if (signal?.aborted) break;
    const thread = record(entry);
    const path = thread?.path;
    if (thread?.parentThreadId || typeof path !== "string" || !isAbsolute(path) || !path.endsWith(".jsonl")) continue;
    const session = await readSessionUsage(path, join(home, "sessions")).catch(() => undefined);
    if (session) return { ...usage, session };
  }
  return usage;
}
