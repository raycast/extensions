import { getPreferenceValues } from "@raycast/api";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";

export type Item = {
  id: number;
  title: string | null;
  description: string | null;
  category: string | null;
  tags: string[];
  source: string;
  source_url: string | null;
  panel_url: string;
  thumb_url: string | null;
  image_url: string | null;
  saved_at: string | null;
};

export type SaveResult = { message: string; url: string | null };

function site(): { base: string; key: string } {
  const { apiKey, siteUrl } = getPreferenceValues<Preferences>();
  return { base: siteBase(siteUrl), key: apiKey.trim() };
}

function siteBase(siteUrl?: string): string {
  return (siteUrl?.trim() || "https://cuelore.com").replace(/\/+$/, "");
}

/** Where the API key is made, on the instance the preferences point to. */
export function keySettingsUrl(): string {
  return `${siteBase(getPreferenceValues<Preferences>().siteUrl)}/settings/developer`;
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { base, key } = site();
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${key}`, Accept: "application/json", ...(init.headers ?? {}) },
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    throw new Error(String(data.message ?? data.error ?? `Cuelore answered ${response.status}.`));
  }
  return data as T;
}

export async function search(query: string): Promise<Item[]> {
  const params = new URLSearchParams({ limit: "40" });
  if (query.trim()) params.set("q", query.trim());
  return (await call<{ results: Item[] }>(`/api/search?${params}`)).results;
}

export async function boards(): Promise<string[]> {
  return (await call<{ boards: { name: string }[] }>("/api/boards")).boards.map((board) => board.name);
}

/** One save: a link, or an image file from disk, with an optional note and board. */
export async function save(fields: {
  url?: string;
  file?: string;
  note?: string;
  board?: string;
  title?: string;
}): Promise<SaveResult> {
  const body = new FormData();
  if (fields.url) body.append("url", fields.url);
  if (fields.note) body.append("note", fields.note);
  if (fields.board) body.append("moodboard", fields.board);
  if (fields.title) body.append("title", fields.title);
  if (fields.file) {
    body.append("image", new Blob([await readFile(fields.file)]), basename(fields.file));
  }
  const data = await call<{ message: string; saved?: { url: string }[] }>("/api/save", { method: "POST", body });
  return { message: data.message, url: data.saved?.[0]?.url ?? null };
}

export function isUrl(value: string | undefined): value is string {
  return !!value && /^https?:\/\/\S+$/i.test(value.trim());
}
