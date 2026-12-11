import { Cache } from "@raycast/api";
import { randomUUID } from "node:crypto";
import { API_BASE_URL } from "./config";
import { localTimeZone } from "./format";
import { clearStoredTokens, getStoredAccessToken } from "./oauth";
import type {
  CompleteTaskReply,
  CreateCaptureInput,
  CreateCaptureReply,
  CreateTaskInput,
  CreateTaskReply,
  RaycastSnapshot,
} from "./types";

const SNAPSHOT_CACHE_KEY = "raycast-snapshot.v1";
const SNAPSHOT_DEDUPE_MS = 20_000;

const cache = new Cache();

export type ApiErrorCode = "unauthenticated" | "pro_required" | "invalid" | "conflict" | "unavailable";

export class ApiError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

interface CachedSnapshot {
  fetchedAt: number;
  timeZone: string;
  snapshot: RaycastSnapshot;
}

export function readCachedSnapshot(): RaycastSnapshot | null {
  const raw = cache.get(SNAPSHOT_CACHE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as CachedSnapshot;
    return parsed.snapshot ?? null;
  } catch {
    return null;
  }
}

export function clearSnapshotCache(): void {
  cache.remove(SNAPSHOT_CACHE_KEY);
}

function writeCachedSnapshot(snapshot: RaycastSnapshot, timeZone: string): void {
  const payload: CachedSnapshot = { fetchedAt: Date.now(), timeZone, snapshot };
  cache.set(SNAPSHOT_CACHE_KEY, JSON.stringify(payload));
}

function readFreshCachedSnapshot(timeZone: string): RaycastSnapshot | null {
  const raw = cache.get(SNAPSHOT_CACHE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as CachedSnapshot;
    if (parsed.timeZone === timeZone && Date.now() - parsed.fetchedAt < SNAPSHOT_DEDUPE_MS) {
      return parsed.snapshot;
    }
  } catch {
    return null;
  }
  return null;
}

async function parseError(response: Response): Promise<ApiError> {
  let codeFromBody = "";
  let message = response.statusText || "Request failed.";
  try {
    const body = (await response.json()) as { error?: string; error_description?: string };
    codeFromBody = body.error ?? "";
    if (body.error_description) message = body.error_description;
  } catch {
    // Non-JSON error body.
  }

  if (response.status === 401) {
    await clearStoredTokens();
    clearSnapshotCache();
    return new ApiError("unauthenticated", message, 401);
  }
  if (response.status === 403 && codeFromBody === "pro_required") {
    return new ApiError("pro_required", message, 403);
  }
  if (response.status === 400 || response.status === 404 || response.status === 422) {
    return new ApiError("invalid", message, response.status);
  }
  if (response.status === 409) {
    return new ApiError("conflict", message, 409);
  }
  return new ApiError("unavailable", message, response.status);
}

async function requestJson<T>(
  path: string,
  options: { method?: "GET" | "POST"; body?: unknown; token?: string | null },
): Promise<T> {
  const token = options.token ?? (await getStoredAccessToken());
  if (!token) {
    throw new ApiError("unauthenticated", "Sign in to Little Monk to continue.", 401);
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
  };
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new ApiError("unavailable", "Couldn't reach Little Monk. Check your connection and try again.");
  }

  if (!response.ok) {
    throw await parseError(response);
  }

  return (await response.json()) as T;
}

export async function fetchSnapshot(options: { force?: boolean; token?: string } = {}): Promise<RaycastSnapshot> {
  const timeZone = localTimeZone();
  if (!options.force) {
    const fresh = readFreshCachedSnapshot(timeZone);
    if (fresh) return fresh;
  }

  const params = new URLSearchParams({ tz: timeZone });
  const snapshot = await requestJson<RaycastSnapshot>(`/api/raycast/snapshot?${params.toString()}`, {
    method: "GET",
    token: options.token,
  });
  writeCachedSnapshot(snapshot, timeZone);
  return snapshot;
}

export async function createTask(input: CreateTaskInput): Promise<CreateTaskReply> {
  const reply = await requestJson<CreateTaskReply>("/api/raycast/tasks", {
    method: "POST",
    body: {
      ...input,
      timeZone: input.timeZone ?? localTimeZone(),
      idempotencyKey: input.idempotencyKey ?? randomUUID(),
    },
  });
  clearSnapshotCache();
  return reply;
}

export async function completeTask(taskId: string, done: boolean): Promise<CompleteTaskReply> {
  const reply = await requestJson<CompleteTaskReply>(`/api/raycast/tasks/${encodeURIComponent(taskId)}/complete`, {
    method: "POST",
    body: { done },
  });
  clearSnapshotCache();
  return reply;
}

export async function createCapture(input: CreateCaptureInput): Promise<CreateCaptureReply> {
  const reply = await requestJson<CreateCaptureReply>("/api/raycast/captures", {
    method: "POST",
    body: {
      ...input,
      idempotencyKey: input.idempotencyKey ?? randomUUID(),
    },
  });
  clearSnapshotCache();
  return reply;
}
