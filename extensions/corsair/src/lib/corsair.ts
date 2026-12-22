import { basename } from "node:path";
import { openAsBlob, statSync } from "node:fs";

import { callTool, CorsairError } from "./mcp";

export const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

// ---- search ----

/** One result. Corsair names the app and the kind of record only inside `open.id` (`gmail:messages:123`). */
export type SearchHit = {
  id: string;
  app: string;
  kind: string;
  title?: string;
  what?: string;
  who?: { from?: string; to?: string[] };
  where?: string;
  state?: string;
  when?: { at?: string };
  /** The record's own words, or a summary of it. */
  text: string;
  possible: boolean;
  thread?: { count?: number; latest?: { who?: string; at?: string } };
  account?: { email?: string; name?: string };
};

type RawHit = Omit<SearchHit, "id" | "app" | "kind" | "text" | "possible"> & {
  open?: { id?: string };
  answer?: string;
  text?: string;
  summary?: string;
  strength?: string;
};

type RawReply = {
  hits?: RawHit[];
  near_misses?: RawHit[];
  coverage?: { apps?: { app: string; note?: string; failed?: boolean }[] };
};

export type SearchReply = {
  hits: SearchHit[];
  nearMisses: SearchHit[];
  /** Apps whose live read failed, with Corsair's reason. */
  failed: { app: string; reason: string }[];
};

/** A result with no id can't be opened or named, so it is left out. */
export function toHit(raw: RawHit): SearchHit | undefined {
  const { open, answer, text, summary, strength, ...rest } = raw;
  if (!open?.id) return undefined;
  const [app = "", kind = ""] = open.id.split(":");
  return {
    ...rest,
    id: open.id,
    app,
    kind,
    text: answer || text || summary || "",
    possible: strength === "possible",
  };
}

const toHits = (raw: RawHit[] | undefined) => (raw ?? []).flatMap((h) => toHit(h) ?? []);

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

export async function search({ query, sort, apps, limit }: SearchOptions): Promise<SearchReply> {
  const recent = sort === "recent" || !query.trim();
  const reply = await callTool<RawReply>(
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
  return {
    hits: toHits(reply.hits),
    nearMisses: toHits(reply.near_misses),
    failed: (reply.coverage?.apps ?? []).flatMap((a) => (a.failed ? [{ app: a.app, reason: a.note ?? "" }] : [])),
  };
}

export async function openRecord(id: string, page?: number): Promise<FullRecord | undefined> {
  const reply = await callTool<{ found?: boolean; records?: FullRecord[]; record?: FullRecord }>(
    "search",
    { ids: [id], ...(page ? { page } : {}), timeZone: timeZone() },
    "open a record in Raycast",
  );
  const record = reply.records?.[0] ?? reply.record;
  return record && { ...record, url: record.url ?? linkIn(record.fields) ?? gmailLink(record.id) };
}

/** Gmail gives no link, but opens a message by its id. */
const gmailLink = (id: string) => {
  const message = id.match(/^gmail:messages:([0-9a-f]+)$/)?.[1];
  return message && `https://mail.google.com/mail/#all/${message}`;
};

// A record's web page is one of its fields, under the name its app gives it.
const LINK_FIELD = /^(url|permalink|link|html_?url|html_?link|web_?url|web_?link|webViewLink)$/i;

export function linkIn(fields: Record<string, unknown> | undefined): string | undefined {
  const link = Object.entries(fields ?? {}).find(
    ([key, value]) => LINK_FIELD.test(key) && typeof value === "string" && /^https?:\/\//.test(value),
  );
  return link?.[1] as string | undefined;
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

// ---- files ----

export const MAX_FILE_BYTES = 25 * 1024 * 1024;

/** A file Corsair took. It holds it for a day under `fileId`; a link with a Corsair repo keeps it there, at `path`. */
export type UploadedFile = { name: string; fileId?: string; path?: string; expiresAt?: string };

type UploadReply = {
  files?: { name: string; fileId: string; expiresAt?: string | null }[];
  repo?: { name: string; path: string }[];
  error?: { message?: string };
};

/** A link that takes files straight from disk for ten minutes, so their bytes stay out of the tool call. */
export async function uploadLink(): Promise<string> {
  const { url } = await callTool<{ url?: string }>("upload_file", {}, "upload files from Raycast");
  if (!url) throw new CorsairError("Corsair didn't return an upload link. Try again in a moment.");
  return url;
}

/** Sends one file. One at a time, because Corsair caps a whole request at about the size of one large file. */
export async function uploadFile(url: string, path: string): Promise<UploadedFile> {
  const name = basename(path);
  if (statSync(path).size > MAX_FILE_BYTES) {
    throw new CorsairError(`${name} is over ${MAX_FILE_BYTES / (1024 * 1024)} MB, the most Corsair takes.`);
  }
  const form = new FormData();
  form.append("file", await openAsBlob(path), name);
  const res = await fetch(url, { method: "POST", headers: { accept: "application/json" }, body: form });
  const body = (await res.json().catch(() => ({}))) as UploadReply;
  const held = body.files?.[0];
  const kept = body.repo?.[0];
  if (!res.ok || !(held || kept)) {
    throw new CorsairError(body.error?.message ?? `Corsair didn't take ${name} (${res.status}).`);
  }
  return kept
    ? { name: kept.name, path: kept.path }
    : { name: held!.name, fileId: held!.fileId, expiresAt: held!.expiresAt ?? undefined };
}
