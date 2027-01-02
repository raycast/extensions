import { executeSQL } from "@raycast/utils";
import { open, readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import {
  conversationRefreshInterval,
  needsCompletion,
  reconcileCompletion,
  sessionKey,
  uuid,
} from "./session-catalog";
import type { Completion } from "./session-catalog";
import type { Session } from "./status";

type Thread = { id: string; rollout_path?: string };
const databasePattern = /^state_(\d+)\.sqlite$/;
const rolloutTailBytes = 256 * 1024;
let cached:
  | {
      root: string;
      expires: number;
      result: Promise<Map<string, Thread> | undefined>;
    }
  | undefined;

async function newestDatabase(root: string) {
  const names = await readdir(root);
  const database = names
    .flatMap((name) => {
      const version = databasePattern.exec(name);
      return version ? [{ name, version: Number(version[1]) }] : [];
    })
    .sort((a, b) => b.version - a.version)[0];
  return database && join(root, database.name);
}

async function databaseThreads(root: string) {
  const database = await newestDatabase(root);
  if (!database) return undefined;
  return executeSQL<Thread>(
    database,
    "SELECT id, rollout_path FROM threads",
  ).catch(() => executeSQL<Thread>(database, "SELECT id FROM threads"));
}

async function rolloutCompletion(
  path?: string,
): Promise<Completion | undefined> {
  if (!path || !isAbsolute(path)) return;
  const file = await open(path, "r");
  try {
    const { size } = await file.stat();
    const start = Math.max(0, size - rolloutTailBytes);
    const data = Buffer.alloc(size - start);
    const { bytesRead } = await file.read(data, 0, data.length, start);
    if (bytesRead !== data.length) return;
    const lines = data.toString("utf8").trimEnd().split("\n");
    for (let i = lines.length - 1; i >= (start ? 1 : 0); i--) {
      if (!lines[i].trim()) continue;
      // A partial append may contain a new turn. Try again on the next refresh.
      const event = JSON.parse(lines[i]);
      if (event?.type !== "event_msg") continue;
      const type = event.payload?.type;
      if (type === "task_started" || type === "user_message") return;
      if (type === "task_complete" || type === "turn_aborted") {
        const updatedAt = Date.parse(event.timestamp);
        if (Number.isFinite(updatedAt))
          return {
            updatedAt,
            state: type === "task_complete" ? "done" : "interrupted",
          };
        return;
      }
    }
  } finally {
    await file.close();
  }
}

export async function codexWorkDirectory(id: string) {
  if (!uuid.test(id)) return undefined;
  try {
    const database = await newestDatabase(
      process.env.CODEX_HOME || join(homedir(), ".codex"),
    );
    if (!database) return undefined;
    const [thread] = await executeSQL<{ cwd: string }>(
      database,
      `SELECT cwd FROM threads WHERE id = '${id}'`,
    );
    return thread?.cwd;
  } catch {
    return undefined;
  }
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
    databaseThreads(root).catch(() => undefined),
    indexThreadIds(root).catch(() => undefined),
  ]);
  if (!database && !index) return undefined;
  const valid = [
    ...(index ?? []).map((id): Thread => ({ id })),
    ...(database ?? []),
  ].filter(({ id }) => uuid.test(id));
  return new Map(
    valid.map((thread) => [sessionKey("codex", thread.id), thread]),
  );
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
  const visible: Session[] = [];
  for (let i = 0; i < sessions.length; i += 16) {
    const batch = await Promise.all(
      sessions.slice(i, i + 16).map(async (session) => {
        if (!session.surface.startsWith("codex-")) return session;
        const thread = threads?.get(session.parentId ?? session.id);
        if (!thread) return;
        const completion =
          !session.parentId && needsCompletion(session)
            ? await rolloutCompletion(thread.rollout_path).catch(
                () => undefined,
              )
            : undefined;
        return {
          ...reconcileCompletion(session, completion),
          sessionRef: thread.id,
        };
      }),
    );
    for (const session of batch) if (session) visible.push(session);
  }
  return visible;
}
