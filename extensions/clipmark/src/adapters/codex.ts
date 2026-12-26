import { promises as fs } from "node:fs";
import { homedir } from "node:os";
import { basename, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Link } from "../link";

export type CodexChat = { link: Link; updatedAt?: Date };

export function codexRoute(url: URL) {
  let route: string;
  if (url.protocol === "codex:" && url.hostname === "threads") route = "/threads" + url.pathname;
  else if ((url.protocol === "app:" && url.hostname === "-") || (url.protocol === "file:" && url.hash)) {
    route = url.hash ? url.hash.replace(/^#\/?/, "/") : url.pathname;
  } else return;
  const [path, query] = route.split("?");
  const match = path.match(
    /^\/(?:local|threads?|hotkey-window\/thread)\/([\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12})\/?$/i,
  );
  if (!match) return;
  const host = new URLSearchParams(query).get("hostId") || url.searchParams.get("hostId");
  return { id: match[1], host };
}

// The app can put hostId in the document query, the renderer route, or both.
export function localCodexDocument(input: string): URL | undefined {
  if (!URL.canParse(input)) return;
  const url = new URL(input);
  if (url.username || url.password || url.port) return;
  if (url.protocol === "file:" && url.hostname) return;
  const query = url.hash.indexOf("?");
  for (const parameters of [url.searchParams, new URLSearchParams(query < 0 ? "" : url.hash.slice(query + 1))]) {
    for (const [key, value] of parameters) {
      if (key.toLowerCase() === "hostid" && value !== "local") return;
    }
  }
  return url;
}

export function localCodexId(input: string): string | undefined {
  const url = localCodexDocument(input);
  if (url) return codexRoute(url)?.id.toLowerCase();
}

export function chatTitle(value: string) {
  const title = value.trim();
  if (isAbsolute(title) || title.startsWith("~/")) return basename(title);
  if (title.startsWith("file://")) {
    try {
      return basename(fileURLToPath(title));
    } catch {
      return "";
    }
  }
  return title;
}

export function visibleChats(chats: CodexChat[], query: string) {
  // The title index has no thread type. An exact search keeps even a user chat with this name reachable.
  const review = "guardian review";
  if (query.trim().toLowerCase() === review) return chats;
  return chats.filter(({ link }) => link.title.toLowerCase() !== review);
}

// Automatic matching needs the original title because shortening a path can produce a false match.
export async function codexChats(exactTitles = false): Promise<CodexChat[]> {
  const index = await fs.readFile(join(homedir(), ".codex", "session_index.jsonl"), "utf8");
  const latest = new Map<string, CodexChat>();
  for (const line of index.split("\n")) {
    if (!line) continue;
    try {
      const { id, thread_name: title, updated_at: updated } = JSON.parse(line);
      if (typeof id !== "string" || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) continue;
      if (typeof title !== "string" || !title.trim()) continue;
      latest.delete(id);
      const time = typeof updated === "string" ? Date.parse(updated) : NaN;
      latest.set(id, {
        link: {
          kind: "item",
          app: "Codex",
          title: exactTitles ? title.trim() : chatTitle(title) || "Codex",
          url: "codex://threads/" + id,
        },
        updatedAt: Number.isFinite(time) ? new Date(time) : undefined,
      });
    } catch {
      // The app may still be writing the last line.
    }
  }
  return [...latest.values()].reverse().sort((a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0));
}
