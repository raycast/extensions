import { Cache, getPreferenceValues, openExtensionPreferences } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useSyncExternalStore } from "react";
import { createHash, randomUUID } from "node:crypto";
import { parseBookmark, parseCollection, record, webUrl } from "./validation";
import type { Bookmark, SaveInput } from "../types";

export const DASHBOARD = "https://www.linkshelf.tech/dashboard";
const API = "https://www.linkshelf.tech/api/integrations/raycast/";
const denied = new Cache({ namespace: "authorization" });

function credential() {
  const token = getPreferenceValues<Preferences>().apiToken?.trim();
  return token && /^ls_it_[0-9a-f]{64}$/.test(token) ? token : undefined;
}

export function accountKey() {
  const token = credential();
  return token ? createHash("sha256").update(token).digest("hex") : "";
}

const subscribeToAccess = (notify: () => void) => denied.subscribe(notify);
export function useAccessDenied(key: string) {
  return useSyncExternalStore(subscribeToAccess, () => !key || key !== accountKey() || denied.has(key));
}

type Failure = "auth" | "network" | "invalid" | "rate" | "quota" | "input" | "missing" | "server";
const messages: Record<Failure, string> = {
  auth: "Check LinkShelf API Token in Raycast preferences. To get a new token, click your name in the LinkShelf dashboard → Integrations → Raycast → Generate.",
  network: "Could not reach LinkShelf. Check your connection and try again.",
  invalid: "LinkShelf returned an unreadable response. Try refreshing.",
  rate: "Too many requests. Wait a minute before trying again.",
  quota: "Your free library is full. Remove a bookmark to make room.",
  input: "Check the URL, tags, and field lengths before saving.",
  missing: "This item is no longer available. Refresh your library.",
  server: "LinkShelf is temporarily unavailable. Try again shortly.",
};
export class ApiError extends Error {
  constructor(public kind: Failure) {
    super(messages[kind]);
  }
}
export function reportError(error: unknown) {
  const safe = error instanceof ApiError ? error : new ApiError("server");
  return showFailureToast(safe, {
    title: safe.kind === "auth" ? "Check Your API Token" : "LinkShelf",
    message: safe.message,
    primaryAction:
      safe.kind === "auth" ? { title: "Open Extension Preferences", onAction: openExtensionPreferences } : undefined,
  });
}

// Bound the decoded stream as well as the request time, including error responses.
async function readJson(response: Response): Promise<Record<string, unknown>> {
  const reader = response.body?.getReader();
  if (!reader) throw new ApiError("invalid");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 8 * 1024 * 1024) throw new ApiError("invalid");
      chunks.push(value);
    }
    const data: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!record(data)) throw new ApiError("invalid");
    return data;
  } catch {
    throw new ApiError("invalid");
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

async function request(key: string, path: string, method = "GET", body?: SaveInput, signal?: AbortSignal) {
  const token = credential();
  if (!token || key !== accountKey()) throw new ApiError("auth");
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), 12000);
  try {
    const response = await fetch(API + path, {
      method,
      redirect: "error",
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: signal ? AbortSignal.any([signal, timeout.signal]) : timeout.signal,
    });
    if (response.status === 403 || response.status === 401) {
      const data = response.status === 403 ? await readJson(response).catch(() => undefined) : undefined;
      if (record(data?.error) && data.error.code === "FREE_BOOKMARK_LIMIT") throw new ApiError("quota");
      if (data?.code === "WAF_BLOCKED") throw new ApiError("input");
      denied.set(key, "1");
      throw new ApiError("auth");
    }
    if (response.status === 429) throw new ApiError("rate");
    if (response.status === 404) throw new ApiError("missing");
    if (response.status === 400 || response.status === 413) throw new ApiError("input");
    if (!response.ok) throw new ApiError("server");
    const data = await readJson(response);
    if (data.success !== true) throw new ApiError("invalid");
    if (denied.has(key)) denied.remove(key);
    return data;
  } catch (error) {
    if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
    if (error instanceof ApiError && !timeout.signal.aborted) throw error;
    throw new ApiError("network");
  } finally {
    clearTimeout(timer);
    timeout.abort();
  }
}

export async function loadCollections(key: string, withTags: boolean, signal?: AbortSignal) {
  const data = await request(key, withTags ? "collections?includeTags=1" : "collections", "GET", undefined, signal);
  if (!Array.isArray(data.collections)) throw new ApiError("invalid");
  const collections = data.collections.map(parseCollection);
  if (collections.some((c) => !c)) throw new ApiError("invalid");
  const tags = Array.isArray(data.tags)
    ? data.tags.filter((tag): tag is string => typeof tag === "string" && tag.length > 0 && tag.length <= 50)
    : [];
  return { tags, collections: collections.filter((c) => c !== undefined) };
}

type BookmarkPagePosition = { page: number; cursor?: string };

async function loadBookmarkPage(
  key: string,
  search: string,
  collection: string,
  position: BookmarkPagePosition,
  signal?: AbortSignal,
) {
  const query = new URLSearchParams({ limit: "100", search, collectionId: collection });
  if (position.cursor) query.set("cursor", position.cursor);
  else query.set("page", String(position.page));
  const data = await request(key, "bookmarks?" + query, "GET", undefined, signal);
  if (!Array.isArray(data.bookmarks) || !record(data.pagination) || typeof data.pagination.hasMore !== "boolean")
    throw new ApiError("invalid");
  const cursor = data.pagination.nextCursor;
  // Check the raw page because legacy bookmarks with invalid URLs may be filtered out below.
  const lastRow: unknown = data.bookmarks.at(-1);
  const lastId = record(lastRow) && typeof lastRow.id === "string" ? lastRow.id : undefined;
  const next = data.pagination.hasMore
    ? { page: position.page + 1, cursor: typeof cursor === "string" && cursor ? cursor : undefined }
    : undefined;
  if (next && (!lastId || (position.cursor && position.cursor === next.cursor))) throw new ApiError("invalid");
  return {
    bookmarks: data.bookmarks.map(parseBookmark).filter((b) => b !== undefined),
    lastId,
    next,
  };
}

export async function loadFirstBookmarkPage(key: string, search: string, collection: string, signal?: AbortSignal) {
  const page = await loadBookmarkPage(key, search, collection, { page: 1 }, signal);
  return { ...page, search, collection, loadId: randomUUID() };
}

export async function* loadRemainingBookmarkPages(
  key: string,
  first: Awaited<ReturnType<typeof loadFirstBookmarkPage>>,
  signal: AbortSignal,
): AsyncGenerator<Bookmark[]> {
  const lastIds = new Set([first.lastId]);
  let next = first.next;
  while (next && !signal.aborted) {
    const page = await loadBookmarkPage(key, first.search, first.collection, next, signal);
    if (page.lastId && lastIds.has(page.lastId)) throw new ApiError("invalid");
    lastIds.add(page.lastId);
    next = page.next;
    yield page.bookmarks;
  }
}

export async function saveBookmark(key: string, input: SaveInput) {
  const url = webUrl(input.url);
  if (!url) throw new ApiError("input");
  const data = await request(key, "bookmarks", "POST", { ...input, url });
  if (!parseBookmark(data.bookmark) || (typeof data.isDuplicate !== "boolean" && data.isDuplicate !== undefined))
    throw new ApiError("invalid");
  return data.isDuplicate === true;
}

export async function deleteBookmark(key: string, id: string) {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) throw new ApiError("input");
  await request(key, "bookmarks/" + encodeURIComponent(id), "DELETE");
}
