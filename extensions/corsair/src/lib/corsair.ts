import { callTool, requireRepoTool } from "./mcp";

export const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

// ---- search ----

export type SearchHit = {
  pointer: { plugin: string; entityType: string; entityId: string };
  title?: string;
  occurredAt?: string;
  what?: string;
  who?: { from?: string; to?: string[] };
  when?: { at?: string };
  excerpt?: { text?: string };
  open?: { id: string; url?: string };
  relevance?: number;
  why?: { by?: string; strength?: "strong" | "possible" | string };
  thread?: { key?: string; count?: number; latest?: { who?: string; at?: string } };
  account?: { email?: string; name?: string };
  summary?: string;
};

export type CoverageApp = {
  app: string;
  source?: string;
  syncedAt?: string;
  note?: string;
  failed?: boolean;
};

export type SearchReply = {
  query?: string;
  hits?: SearchHit[];
  near_misses?: SearchHit[];
  coverage?: { apps?: CoverageApp[]; notConnected?: string[]; answerable?: boolean };
  live_failed?: { app: string; reason: string; code?: string; skipped?: boolean }[];
};

export type FullRecord = {
  id: string;
  title?: string;
  app: string;
  type?: string;
  occurredAt?: string;
  updatedAt?: string;
  url?: string;
  fields?: Record<string, unknown>;
  text?: string;
  page?: number;
  pages?: number;
};

export type SearchOptions = {
  query: string;
  sort?: "relevance" | "recent";
  apps?: string[];
  limit?: number;
};

export function search({ query, sort, apps, limit }: SearchOptions) {
  const recent = sort === "recent" || !query.trim();
  return callTool<SearchReply>(
    "search",
    {
      ...(query.trim() ? { query: query.trim() } : {}),
      ...(recent ? { sort: "recent" } : {}),
      ...(apps?.length ? { apps } : {}),
      limit: limit ?? 30,
      timeZone: timeZone(),
    },
    query.trim() ? "search from Raycast" : "recent activity in Raycast",
  );
}

export async function openRecord(id: string, page?: number): Promise<FullRecord | undefined> {
  const reply = await callTool<{ found?: boolean; records?: FullRecord[]; record?: FullRecord }>(
    "search",
    { ids: [id], ...(page ? { page } : {}), timeZone: timeZone() },
    "open a record in Raycast",
  );
  return reply.records?.[0] ?? reply.record;
}

// ---- apps ----

export type Account = { id: string; label: string };

export type Integration = {
  id: string;
  name?: string;
  on_instance?: boolean;
  connected?: boolean;
  available_to_add?: boolean;
  account?: Account | null;
  accounts?: Account[];
};

export type CorsairAccount = {
  organization: string | null;
  plan: string | null;
  credits_left: number;
  free_credits: number;
  paid_credits: number;
  free_credits_reset_on: string | null;
  spent_this_month: number;
};

export const listApps = (search?: string) =>
  callTool<{ integrations: Integration[]; corsair?: CorsairAccount }>(
    "list_integrations",
    search ? { filter: "available", search } : {},
    "manage apps in Raycast",
  );

export type ConnectLink = {
  plugin: string;
  connected: boolean;
  connect_url: string | null;
  expires_at: string | null;
  connect_blocked_by?: string;
  already_connected?: boolean;
  message?: string;
};

export const connectLink = (integration: string) =>
  callTool<ConnectLink>("get_connect_link", { integration }, "connect an app from Raycast");

export const listOperations = (integration: string, search?: string) =>
  callTool<{ operations: Record<string, string> }>(
    "list_operations",
    { integrations: integration, ...(search ? { search } : {}) },
    "browse what an app can do in Raycast",
  );

// ---- memories ----

/** A memory: one short markdown file in the person's Corsair repo, `id` being its search id (`repo:<path>`). */
export type Memory = { id: string; name: string; text: string; updated_at?: string };

// Where memories live: <space>/memory/ for each link, and memory/ in older repos.
const MEMORY_PATHS = ["memory/**", "*/memory/**"];

const stripFrontmatter = (text: string) => text.replace(/^---\n[\s\S]*?\n---\n?/, "").trim();

/** Memories matching `query`, or the newest ones. Found with search, which covers the repo they live in. */
export async function searchMemories(query?: string): Promise<Memory[]> {
  await requireRepoTool("memory");
  const reply = await callTool<SearchReply>(
    "search",
    {
      ...(query?.trim() ? { query: query.trim() } : { sort: "recent" }),
      paths: MEMORY_PATHS,
      limit: 50,
      timeZone: timeZone(),
    },
    "memories in Raycast",
  );
  return (reply.hits ?? [])
    .filter((hit) => hit.open?.id)
    .map((hit) => ({
      id: hit.open!.id,
      name: hit.title ?? "",
      text: stripFrontmatter(hit.excerpt?.text ?? hit.summary ?? ""),
      updated_at: hit.occurredAt ?? hit.when?.at,
    }));
}

/** A memory's whole text, for editing: search shows only the part that matched. */
export async function memoryText(id: string): Promise<string> {
  const record = await openRecord(id);
  return stripFrontmatter(record?.text ?? "");
}

export async function createMemory(text: string) {
  await requireRepoTool("memory");
  return callTool<Memory>("memory", { text }, "save a memory from Raycast");
}

export async function updateMemory(id: string, text: string) {
  await requireRepoTool("memory");
  return callTool<Memory>("memory", { id, text }, "edit a memory in Raycast");
}

export async function deleteMemory(id: string) {
  await requireRepoTool("memory");
  return callTool<{ id: string; deleted: boolean }>("memory", { id }, "delete a memory in Raycast");
}

// ---- files ----

/** Where an upload landed in the person's Corsair repo. */
export type SavedFile = { name: string; path: string };

// upload_file with no file returns a short-lived link that takes a multipart POST of any size,
// so files go straight from disk to Corsair instead of through a tool call.
export async function uploadFiles(paths: string[], folder?: string): Promise<SavedFile[]> {
  await requireRepoTool("upload_file");
  const { url } = await callTool<{ url?: string }>(
    "upload_file",
    folder ? { folder } : {},
    "upload files from Raycast",
  );
  if (!url) throw new Error("Corsair didn't return an upload link.");
  const { openAsBlob } = await import("node:fs");
  const { basename } = await import("node:path");
  const form = new FormData();
  for (const path of paths) form.append("file", await openAsBlob(path), basename(path));
  const res = await fetch(url, { method: "POST", headers: { accept: "application/json" }, body: form });
  const body = (await res.json().catch(() => ({}))) as {
    repo?: { name: string; path: string }[];
    error?: string;
    message?: string;
  };
  if (!res.ok || !body.repo) throw new Error(body.message ?? body.error ?? `Upload failed (${res.status}).`);
  return body.repo.map(({ name, path }) => ({ name, path }));
}
