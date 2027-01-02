/** Finding things, and the spaces and tags to choose from. */

import type { Caute } from "./http";

export interface Result {
  item: { id: string; title: string | null; kind: string; captured_at: string; url?: string | null };
  space: { id: string; name: string; workspace_name: string; is_inbox?: boolean };
  match: { snippet: string };
  provenance: { text: string };
}

export interface Space {
  id: string;
  name: string;
  team?: string | null;
  access: string;
  is_inbox: boolean;
}

export interface Tag {
  id: string;
  path: string;
}

export async function search(api: Caute, query: string, signal?: AbortSignal): Promise<Result[]> {
  const found = await api<{ results: Result[] }>("/v1/search", {
    method: "POST",
    json: { query, mode: "search", limit: 25 },
    signal,
  });
  return found.results;
}

async function every<T>(api: Caute, path: string): Promise<T[]> {
  const all: T[] = [];
  let cursor: string | null = null;
  do {
    const page: { data: T[]; next_cursor: string | null } = await api(
      `${path}?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    );
    all.push(...page.data);
    cursor = page.next_cursor;
  } while (cursor && all.length < 2000);
  return all;
}

export async function spacesToSaveIn(api: Caute): Promise<Space[]> {
  return (await every<Space>(api, "/v1/spaces")).filter((s) => s.access === "write");
}

export async function tags(api: Caute): Promise<Tag[]> {
  return (await every<Tag>(api, "/v1/tags")).sort((a, b) => a.path.localeCompare(b.path));
}

const KINDS: Record<string, string> = {
  web_page: "Page",
  document: "Document",
  email: "Email",
  note: "Note",
  image: "Image",
  audio: "Audio",
  video: "Video",
  conversation: "Conversation",
  thread: "Thread",
};

export function kindName(kind: string): string {
  const words = kind.replace(/_/g, " ");
  return KINDS[kind] ?? words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * A saved passage, for a view that reads Markdown. It is somebody else's words, so nothing in it may act as Markdown:
 * a picture in it would be fetched from wherever it says, telling that site what was being read.
 */
export function plain(words: string): string {
  return words
    .replace(/[\\`*_{}[\]()#+\-.!|<>~&:$]/g, "\\$&")
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean)
    .join("\n\n");
}
