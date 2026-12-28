import { getPreferenceValues } from "@raycast/api";
import { randomUUID } from "node:crypto";

export const API_URL = "https://api.inittasks.com/v1";

export type Todo = {
  id: string;
  title: string;
  parentId: string | null;
  description: string | null;
  tags: string[];
  whenDate: string | null;
  whenTime: string | null;
  deadline: string | null;
  status: "open" | "someday" | "done";
  priority: "low" | "medium" | "high" | null;
  recurrenceRule: string | null;
  occurrenceDate: string | null;
  completedAt: string | null;
  subtasks: { id: string; title: string; done: boolean }[];
};

export type Container = {
  id: string;
  kind: "area" | "project" | "subproject";
  name: string;
  parentId: string | null;
  status: "active" | "archived";
  colorHex: string | null;
  deadline: string | null;
  list: object | null;
  trashedAt: string | null;
};

export type Tag = { id: string; name: string; colorHex: string | null; trashedAt: string | null };

export type InboxItem = {
  id: string;
  kind: "text" | "url" | "note" | "file" | "image" | "voice" | string;
  text: string | null;
  url: string | null;
  title: string | null;
  whenDate: string | null;
  capturedAt: string;
  mime: string | null;
  sizeBytes: number | null;
  /** A file shared before its upload finished: its bytes are not on the server yet. */
  pending: boolean;
  linkKind: string | null;
};

export type Note = {
  id: string;
  title: string | null;
  body: string | null;
  parentId: string | null;
  placeIds: string[];
  pinned: boolean;
  tags: string[];
  editedAt: string | null;
  updatedAt: string;
};

export type Filter = {
  id: string;
  name: string;
  symbol: string | null;
  inert: boolean;
  trashedAt: string | null;
};

export type SearchHit = {
  kind: "todo" | "container" | "note" | "inbox" | "attachment";
  id: string;
  label: string;
  field: string;
  crumb: string | null;
};

type Page<T> = { data: T[]; next_cursor: string | null };

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

function preferences() {
  return getPreferenceValues<Preferences>();
}

/** The profile set in preferences, or undefined for every profile. */
export function profile(): string | undefined {
  return preferences().profile?.trim() || undefined;
}

export async function request<T>(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  options: {
    query?: Record<string, string | undefined>;
    body?: unknown;
    /** Sent as it is, instead of a JSON body. */
    raw?: { data: Uint8Array; contentType: string };
    idempotencyKey?: string;
  } = {},
): Promise<T> {
  const url = new URL(API_URL + path);
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined) url.searchParams.set(key, value);
  }
  const headers: Record<string, string> = { Authorization: `Bearer ${preferences().apiKey.trim()}` };
  if (options.raw) headers["Content-Type"] = options.raw.contentType;
  else if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (method === "POST") headers["Idempotency-Key"] = options.idempotencyKey ?? randomUUID();

  const response = await fetch(url, {
    method,
    headers,
    body: options.raw ? options.raw.data : options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  if (!response.ok) throw await toError(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/** Downloads a file the API serves, such as a capture's recording. */
export async function download(path: string): Promise<Uint8Array> {
  const response = await fetch(API_URL + path, {
    headers: { Authorization: `Bearer ${preferences().apiKey.trim()}` },
  });
  if (!response.ok) throw await toError(response);
  return new Uint8Array(await response.arrayBuffer());
}

async function toError(response: Response): Promise<ApiError> {
  if (response.status === 401) {
    return new ApiError("The API key was refused. Check it in the extension’s settings.", 401);
  }
  if (response.status === 403) {
    return new ApiError("This API key can’t do that. Give it read and write access to tasks in init.Tasks.", 403);
  }
  if (response.status === 429) {
    return new ApiError("Too many requests. Try again in a minute.", 429);
  }
  try {
    const problem = (await response.json()) as { title?: string; detail?: string };
    return new ApiError(problem.detail || problem.title || `Request failed (${response.status})`, response.status);
  } catch {
    return new ApiError(`Request failed (${response.status})`, response.status);
  }
}

/** Reads every page of a list, one page after another. */
export async function listAll<T>(path: string, query: Record<string, string | undefined> = {}): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | null = null;
  do {
    const page: Page<T> = await request<Page<T>>("GET", path, {
      query: { ...query, limit: "200", cursor: cursor ?? undefined },
    });
    out.push(...page.data);
    cursor = page.next_cursor;
  } while (cursor);
  return out;
}
