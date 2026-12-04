import { getPreferenceValues } from "@raycast/api";
import { createHash } from "node:crypto";
import type { Priority } from "./quick-add-parse";

export type { Priority };
export type Status = "TODO" | "IN_PROGRESS" | "DONE";
export type Energy = "LOW" | "MID" | "HIGH";

export interface Task {
  id: string;
  title: string;
  description: string | null;
  status: Status;
  priority: Priority | null;
  energy_level: Energy | null;
  due_date: string | null;
  due_date_has_time: boolean;
  tags: string[] | null;
  is_archived: boolean;
  deleted_at: string | null;
  recurrence_rule: string | null;
  completed_at: string | null;
}

export interface NewTask {
  id: string;
  title: string;
  status?: Status;
  priority?: Priority;
  energy_level?: Energy;
  due_date?: string;
  due_date_has_time?: boolean;
  tags?: string[];
}

/** PUT body: only the changed fields; null clears a nullable field. */
export type TaskPatch = Partial<{
  title: string;
  status: Status;
  priority: Priority | null;
  energy_level: Energy | null;
  due_date: string | null;
  due_date_has_time: boolean;
  tags: string[];
}>;

const DEFAULT_API_URL = "https://api.kombine.dev/v1";

export class KombineError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export const isAuthError = (e: unknown) => e instanceof KombineError && e.status === 401;

async function toError(res: Response): Promise<KombineError> {
  let problem: { error_code?: number | string; detail?: string; title?: string } = {};
  try {
    problem = (await res.json()) as typeof problem;
  } catch {
    // not problem+json; fall back to the status line
  }
  const code = Number(problem.error_code);
  let message: string;
  if (res.status === 401 && code === 1013) message = "Token expired, create a new one";
  else if (res.status === 401 && (code === 1011 || code === 1004)) message = "Token revoked or unknown";
  else if (res.status === 403 && code === 1014) message = "Token lacks Tasks write permission";
  else if (res.status === 429)
    message = `Rate limited, try again in ${res.headers.get("Retry-After") ?? "a few"} seconds`;
  else message = problem.detail || problem.title || `Request failed (${res.status} ${res.statusText})`;
  return new KombineError(message, res.status);
}

/** Identifies the server + token in cache keys without storing the token itself. */
export function accountKey(): string {
  const { token, apiUrl } = getPreferenceValues<Preferences>();
  return `${apiUrl || DEFAULT_API_URL}#${createHash("sha256").update(token).digest("hex").slice(0, 16)}`;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const { token, apiUrl } = getPreferenceValues<Preferences>();
  const res = await fetch(`${(apiUrl || DEFAULT_API_URL).replace(/\/+$/, "")}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw await toError(res);
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** All tasks, paged. There is no server-side status/date filter, so callers filter. */
export async function fetchAllTasks(): Promise<Task[]> {
  const all: Task[] = [];
  for (;;) {
    const page = await request<{ data: Task[] | null; total: number }>("GET", `/tasks?limit=500&offset=${all.length}`);
    const data = page.data ?? [];
    all.push(...data);
    if (data.length === 0 || all.length >= page.total) return all;
  }
}

export const createTask = (task: NewTask) => request<Task>("POST", "/tasks", task);
export const updateTask = (id: string, patch: TaskPatch) =>
  request<Task>("PUT", `/tasks/${encodeURIComponent(id)}`, patch);
export const skipTask = (id: string) => request<Task>("POST", `/tasks/${encodeURIComponent(id)}/skip`);
export const deleteTask = (id: string) => request<void>("DELETE", `/tasks/${encodeURIComponent(id)}`);

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
