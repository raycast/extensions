import { getPreferenceValues } from "@raycast/api";

export interface QueryResponse {
  response: string;
  sources?: string[] | null;
  model_used?: string;
  credits_used?: number;
  credits_remaining?: number;
}

export interface EntryResponse {
  id?: string;
  entry_id?: string;
  title?: string;
  created_at?: string;
}

export type TodoStatus = "open" | "in_progress" | "blocked" | "done";

export interface Todo {
  todo_id: string;
  title: string;
  description?: string | null;
  notes?: string | null;
  status: TodoStatus;
  priority?: string | null;
  due_date?: string | null;
  project_id?: string | null;
  project_title?: string | null;
  updated_at?: string | null;
}

export interface TodoListResponse {
  todos: Todo[];
  total?: number;
}

export class MindApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "MindApiError";
  }
}

export function baseUrl(): string {
  const { baseUrl } = getPreferenceValues<Preferences>();
  return (baseUrl || "https://m-i-n-d.ai").trim().replace(/\/+$/, "");
}

function describeError(status: number, body: string): string {
  if (status === 401 || status === 403) {
    return "MIND rejected the API key. Check it in the extension preferences.";
  }
  if (status === 402) {
    return "Your MIND account is out of credits.";
  }
  if (status === 429) {
    return "MIND is rate limiting requests. Try again in a moment.";
  }
  try {
    const parsed = JSON.parse(body) as { detail?: unknown; message?: unknown; error?: unknown };
    const detail = parsed.detail ?? parsed.message ?? parsed.error;
    if (typeof detail === "string") return detail;
    if (detail && typeof detail === "object" && "message" in detail) {
      return String((detail as { message: unknown }).message);
    }
  } catch {
    // Body was not JSON; fall through.
  }
  return `MIND returned HTTP ${status}`;
}

export async function mindRequest<T>(method: string, path: string, body?: unknown): Promise<T> {
  const { apiKey } = getPreferenceValues<Preferences>();
  const res = await fetch(`${baseUrl()}/developer/v1${path}`, {
    method,
    headers: {
      "X-API-Key": apiKey.trim(),
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new MindApiError(res.status, describeError(res.status, text));
  }
  return (text ? JSON.parse(text) : {}) as T;
}

export function askMind(question: string): Promise<QueryResponse> {
  return mindRequest<QueryResponse>("POST", "/query", { query: question, retrieve_only: false });
}

export function rememberEntry(title: string, content: string, tags: string[]): Promise<EntryResponse> {
  // Entries are PRIVATE to the user's knowledge graph. This extension never writes public feed posts.
  return mindRequest<EntryResponse>("POST", "/entries", {
    title: title || undefined,
    content,
    tags: tags.length ? tags : undefined,
  });
}

const PAGE_SIZE = 100;
const MAX_TODOS_PER_STATUS = 1000;

async function listTodosByStatus(status: TodoStatus): Promise<Todo[]> {
  const all: Todo[] = [];
  for (let offset = 0; offset < MAX_TODOS_PER_STATUS; offset += PAGE_SIZE) {
    const page = await mindRequest<TodoListResponse>(
      "GET",
      `/todos?status=${status}&limit=${PAGE_SIZE}&offset=${offset}`,
    );
    const todos = page.todos ?? [];
    all.push(...todos);
    const total = page.total ?? 0;
    if (todos.length < PAGE_SIZE || all.length >= total) break;
  }
  return all;
}

export async function listOpenTodos(): Promise<Todo[]> {
  const [inProgress, open] = await Promise.all([listTodosByStatus("in_progress"), listTodosByStatus("open")]);
  return [...inProgress, ...open];
}

export function transitionTodo(todoId: string, verb: "start" | "complete" | "reopen"): Promise<Todo> {
  return mindRequest<Todo>("POST", `/todos/${encodeURIComponent(todoId)}/${verb}`, {});
}
