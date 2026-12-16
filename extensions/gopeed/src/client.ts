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
  const url = URL.parse(value?.trim() ?? "");
  if (!url || url.username || url.password || url.search || url.hash) {
    throw new Error(
      "Enter a server URL without credentials, query parameters or fragments.",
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

export async function listTasks(config: Server) {
  const result = await request(config, "GET");
  if (!Array.isArray(result)) throw new Error(badResponse);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(
    new URL(config.server).hostname,
  );
  const tasks = result.map((row) => parseTask(row, local));
  return tasks.sort(
    (a, b) =>
      priority.indexOf(a.status) - priority.indexOf(b.status) ||
      b.created - a.created,
  );
}

export function validLink(raw: string) {
  const value = raw.trim();
  const url = URL.parse(value);
  if (!url || url.username || url.password || /\s/.test(value)) return false;
  if (url.protocol === "magnet:")
    return url.searchParams
      .getAll("xt")
      .some((v) => /^urn:(btih|btmh):[a-z0-9]+$/i.test(v));
  return /^https?:\/\//i.test(value) && !!url.hostname;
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
