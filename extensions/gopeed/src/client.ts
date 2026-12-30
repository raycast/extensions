import { basename, isAbsolute, join } from "node:path";

export type Server = { server: string; token?: string };
export type Task = {
  id: string;
  name: string;
  status: string;
  size?: number;
  downloaded?: number;
  speed?: number;
  file?: string;
  created: number;
};

export class AuthenticationError extends Error {}

export function baseURL(value: string) {
  const raw = value?.trim() ?? "";
  const url = URL.parse(raw);
  // URL.search and URL.hash are empty even for a trailing "?" or "#".
  // Both would swallow the API path we append to the base URL.
  if (
    !url ||
    !/^https?:\/\/[^/]/i.test(raw) ||
    /[\s\\?#]/.test(raw) ||
    url.username ||
    url.password
  ) {
    throw new Error(
      "Enter a full URL without credentials, query parameters or fragments.",
    );
  }
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) {
    throw new Error("Use HTTPS for remote servers or HTTP on localhost.");
  }
  return url.href.replace(/\/+$/, "");
}

const badResponse =
  "Check your Gopeed server URL. Expected a Gopeed API response.";

async function request(
  config: Server,
  method: "GET" | "POST" | "PUT",
  path = "",
  body?: unknown,
) {
  const url = baseURL(config.server) + "/api/v1/tasks" + path;
  const token = config.token?.trim();
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      signal: AbortSignal.timeout(method === "GET" ? 6000 : 15000),
      redirect: "error",
      headers: {
        Accept: "application/json",
        ...(token && { "X-Api-Token": token }),
        ...(body !== undefined && { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    // A timed-out POST may have succeeded. Never retry a mutation automatically.
    throw new Error(
      method === "GET"
        ? "Start Gopeed and check the HTTP API address in Preferences."
        : "Check the Gopeed queue before trying again.",
    );
  }
  if ([401, 403].includes(response.status))
    throw new AuthenticationError("Check the Gopeed API token in Preferences.");
  if (!response.ok)
    throw new Error(
      "Gopeed returned HTTP " + response.status + ". Check the server address.",
    );
  const result = (await response.json().catch(() => null)) as {
    code?: unknown;
    data?: unknown;
  } | null;
  if (typeof result?.code !== "number") throw new Error(badResponse);
  if (result.code !== 0)
    throw new Error(
      "Gopeed rejected this request (code " +
        result.code +
        "). Check Gopeed for details.",
    );
  return result.data;
}

type RawTask = {
  id?: unknown;
  name?: unknown;
  status?: unknown;
  createdAt?: unknown;
  meta?: {
    opts?: { name?: unknown; path?: unknown };
    res?: { name?: unknown; size?: unknown; files?: { name?: unknown }[] };
  };
  progress?: { downloaded?: unknown; speed?: unknown };
};

function bytes(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : undefined;
}

function taskID(value: unknown): string {
  if (typeof value !== "string" || !/^[a-zA-Z0-9_-]+$/.test(value))
    throw new Error(badResponse);
  return value;
}

function parseTask(value: unknown, local: boolean): Task {
  if (!value || typeof value !== "object") throw new Error(badResponse);
  const { id, status, meta, name, progress, createdAt } = value as RawTask;
  if (typeof status !== "string" || !status) throw new Error(badResponse);
  const { opts, res } = meta ?? {};
  const filename = [name, opts?.name, res?.name, res?.files?.[0]?.name].find(
    (item): item is string => typeof item === "string" && !!item.trim(),
  );
  const file =
    local &&
    status === "done" &&
    typeof opts?.path === "string" &&
    isAbsolute(opts.path) &&
    filename &&
    basename(filename) === filename &&
    filename !== ".." &&
    filename !== "."
      ? join(opts.path, filename)
      : undefined;
  return {
    id: taskID(id),
    name: filename?.trim() || "Download " + String(id).slice(0, 7),
    status,
    size: bytes(res?.size) || undefined,
    downloaded: bytes(progress?.downloaded),
    // Gopeed may retain the last speed after a download is paused.
    speed: status === "running" ? bytes(progress?.speed) : undefined,
    file,
    created: typeof createdAt === "string" ? Date.parse(createdAt) || 0 : 0,
  };
}

const priority = ["running", "wait", "ready", "error", "pause", "done"];

function rank(status: string) {
  const index = priority.indexOf(status);
  return index < 0 ? priority.length : index;
}

export type TaskScope = "all" | "unfinished";

export async function listTasks(config: Server, scope: TaskScope = "all") {
  const unfinished = scope === "unfinished";
  const result = await request(
    config,
    "GET",
    unfinished ? "?notStatus=done" : "",
  );
  if (!Array.isArray(result)) throw new Error(badResponse);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(
    new URL(config.server).hostname,
  );
  // Older servers can ignore the filter. Keep completed tasks off the widget.
  const tasks = result
    .filter((row) => !unfinished || row?.status !== "done")
    .map((row) => parseTask(row, local));
  return tasks.sort(
    (a, b) => rank(a.status) - rank(b.status) || b.created - a.created,
  );
}

export function validLink(raw: string) {
  const value = raw.trim();
  const url = URL.parse(value);
  if (!url || url.username || url.password || /[\s\\]/.test(value))
    return false;
  if (/^magnet:\?/i.test(value)) {
    // BEP 9: v1 uses hex or base32. The v2 multihash includes a 1220 prefix.
    return url.searchParams
      .getAll("xt")
      .some(
        (topic) =>
          /^urn:btih:(?:[a-f0-9]{40}|[a-z2-7]{32})$/i.test(topic) ||
          /^urn:btmh:1220[a-f0-9]{64}$/i.test(topic),
      );
  }
  return /^https?:\/\/[^/]/i.test(value) && !!url.hostname;
}

export async function addTask(config: Server, raw: string) {
  if (!validLink(raw)) throw new Error("Enter an HTTP, HTTPS or magnet link.");
  const id = await request(config, "POST", "", { req: { url: raw.trim() } });
  return taskID(id);
}

export async function updateTask(
  config: Server,
  id: string,
  change: "pause" | "continue",
) {
  await request(config, "PUT", "/" + taskID(id) + "/" + change);
}
