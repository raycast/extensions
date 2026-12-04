import { callTool, CorsairError, NeedsRepoError } from "./mcp";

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

// ---- items ----

export type ItemChild = {
  id: string;
  app: string;
  title?: string;
  line?: string;
  url?: string;
  state?: string | null;
  done?: boolean;
  entityType?: string;
  entityId?: string;
  quote?: string | null;
  at?: string | null;
};

export type Item = {
  id: string;
  title: string | null;
  unread?: boolean;
  kind?: string;
  queuedFor?: string | null;
  latestAt?: string;
  done?: boolean;
  needsYou?: boolean;
  createdAt?: string;
  updatedAt?: string;
  apps?: string[];
  claimedBy?: string | null;
  resultUrl?: string | null;
  children?: ItemChild[];
  context?: { at?: string; source?: string; text: string }[];
  status?: { kind?: string; who?: string; at?: string; text?: string } | null;
};

// Without a connected repo these tools refuse in their own words; the person needs the one thing that fixes it.
const NO_REPO = /no such open-source plugin|live in the person's repo/i;

async function callRepoTool<T>(name: string, args: Record<string, unknown>, turn: string): Promise<T> {
  try {
    return await callTool<T>(name, args, turn);
  } catch (err) {
    if (err instanceof CorsairError && NO_REPO.test(err.message)) throw new NeedsRepoError();
    throw err;
  }
}

export const listItems = async () =>
  (await callRepoTool<{ items: Item[] }>("my_items", {}, "my items in Raycast")).items;

export const createItem = (title: string, records?: string[]) =>
  callRepoTool<{ id: string; title: string | null }>(
    "create_item",
    { title, ...(records?.length ? { records } : {}) },
    "add an item from Raycast",
  );

// Corsair closes an item on a "done" report only from the agent holding its claim, so Raycast claims it first.
// An item another agent is working on refuses the claim, and that refusal is what the person sees.
export async function completeItem(id: string) {
  await callRepoTool<{ id: string }>("claim_item", { id, agent: "raycast" }, "complete an item in Raycast");
  return callTool<{ id: string }>(
    "report_result",
    { id, agent: "raycast", status: "done" },
    "complete an item in Raycast",
  );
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

// ---- routines ----

/** A routine as view_routines lists it: an event trigger, a schedule, or a build still in progress. */
export type Routine = {
  id: string;
  kind?: "pending_build" | "schedule" | string;
  object?: string;
  workflow?: string;
  workflow_id?: string;
  workflow_name?: string;
  condition?: { integration?: string; event?: string; equals?: Record<string, unknown>; judge?: unknown } | null;
  schedule?: string;
  timezone?: string;
  at?: string;
  next_run_at?: string | null;
  status?: string;
  suspended_reason?: string | null;
  created?: string;
  delivery?: string;
  // Builds:
  prompt?: string;
  question?: string;
  needs?: string[];
  error?: string;
  result?: string;
};

export type RoutineRun = {
  id: string;
  status?: string;
  createdAt?: string;
  triggerType?: string;
  error?: string;
};

export const listRoutines = async () =>
  (await callTool<{ routines?: Routine[] }>("view_routines", {}, "routines in Raycast")).routines ?? [];

export const routineRuns = async (routine: string) =>
  (await callTool<{ runs?: RoutineRun[] }>("view_routines", { routine, runs: 15 }, "routine runs in Raycast")).runs ??
  [];

export const runDetail = async (run: string) =>
  (await callTool<{ run?: Record<string, unknown> }>("view_routines", { run }, "a routine run in Raycast")).run;

export type RoutineReply = {
  status?: string;
  trigger?: string;
  workflow?: string;
  job?: string;
  message?: string;
  question?: string;
  [key: string]: unknown;
};

export const createRoutine = (intent: string) =>
  callRepoTool<RoutineReply>(
    "update_routine",
    { intent: `${intent.trim()} (My time zone is ${timeZone()}.)` },
    "create a routine from Raycast",
  );

export const answerRoutine = (routine: string, answer: string) =>
  callTool<RoutineReply>("update_routine", { routine, answer }, "answer a routine question in Raycast");

export const changeRoutine = (routine: string, action: "pause" | "resume" | "remove") =>
  callTool<RoutineReply>("update_routine", { routine, action }, `${action} a routine from Raycast`);

// ---- memories ----

export type Memory = { id: string; name: string; text: string; updated_at?: string };

export const searchMemories = async (query?: string) =>
  (
    await callTool<{ memories: Memory[] }>(
      "memory_search",
      query?.trim() ? { query: query.trim() } : {},
      "memories in Raycast",
    )
  ).memories;

export const createMemory = (text: string, name?: string) =>
  callTool<Memory>("memory_create", { text, ...(name ? { name } : {}) }, "save a memory from Raycast");

export const updateMemory = (id: string, text: string) =>
  callTool<Memory>("memory_update", { id, text }, "edit a memory in Raycast");

export const deleteMemory = (id: string) =>
  callTool<{ id: string; deleted: boolean }>("memory_delete", { id }, "delete a memory in Raycast");

// ---- files ----

/** Where an upload landed: in the person's repo when they have one (`path`), in Corsair Files otherwise (`id`). */
export type SavedFile = { name: string; id?: string; path?: string };

// upload_file with no file returns a short-lived link that takes a multipart POST of any size,
// so files go straight from disk to Corsair instead of through a tool call.
export async function uploadFiles(paths: string[], folder?: string): Promise<SavedFile[]> {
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
    files?: { id: string; name: string }[];
    repo?: { name: string; path: string }[];
    error?: string;
    message?: string;
  };
  if (!res.ok || !body.files) throw new Error(body.message ?? body.error ?? `Upload failed (${res.status}).`);
  return [
    ...(body.repo ?? []).map(({ name, path }) => ({ name, path })),
    ...body.files.map(({ name, id }) => ({ name, id })),
  ];
}
