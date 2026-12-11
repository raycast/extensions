import { executeSQL } from "@raycast/utils";
import { readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  conversationRefreshInterval,
  sessionKey,
  uuid,
} from "./session-catalog";
import type { Session } from "./status";

const databasePattern = /^state_(\d+)\.sqlite$/;
let cached:
  | {
      root: string;
      expires: number;
      result: Promise<Map<string, string> | undefined>;
    }
  | undefined;

async function databaseThreadIds(root: string) {
  const names = await readdir(root);
  const database = names
    .flatMap((name) => {
      const version = databasePattern.exec(name);
      return version ? [{ name, version: Number(version[1]) }] : [];
    })
    .sort((a, b) => b.version - a.version)[0];
  if (!database) return undefined;
  const rows = await executeSQL<{ id: string }>(
    join(root, database.name),
    "SELECT id FROM threads",
  );
  return rows.map(({ id }) => id);
}

async function indexThreadIds(root: string) {
  const content = await readFile(join(root, "session_index.jsonl"), "utf8");
  return content.split("\n").flatMap((line) => {
    if (!line.trim()) return [];
    try {
      const entry = JSON.parse(line);
      return typeof entry?.id === "string" ? [entry.id] : [];
    } catch {
      // Codex can be appending a new entry while the view refreshes.
      return [];
    }
  });
}

async function savedCodexThreads(root: string) {
  const [database, index] = await Promise.all([
    databaseThreadIds(root).catch(() => undefined),
    indexThreadIds(root).catch(() => undefined),
  ]);
  if (!database && !index) return undefined;
  const valid = [...(database ?? []), ...(index ?? [])].filter((id) =>
    uuid.test(id),
  );
  return new Map(valid.map((id) => [sessionKey("codex", id), id]));
}

function readCodexThreads(force = false) {
  const root = process.env.CODEX_HOME || join(homedir(), ".codex");
  if (!force && cached?.root === root && Date.now() < cached.expires)
    return cached.result;
  const result = savedCodexThreads(root);
  cached = { root, expires: Date.now() + conversationRefreshInterval, result };
  return result;
}

export async function isSavedCodexThread(id: string) {
  if (!uuid.test(id)) return false;
  const threads = await readCodexThreads(true);
  return threads?.has(sessionKey("codex", id));
}

export async function withSavedCodexThreads(
  sessions: Session[],
  force = false,
) {
  if (!sessions.some(({ surface }) => surface.startsWith("codex-")))
    return sessions;
  const threads = await readCodexThreads(force);
  return sessions.flatMap((session) => {
    if (!session.surface.startsWith("codex-")) return [session];
    const sessionRef = threads?.get(session.parentId ?? session.id);
    return sessionRef ? [{ ...session, sessionRef }] : [];
  });
}
