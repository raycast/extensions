import { executeSQL } from "@raycast/utils";
import { open, readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  antigravityFolders,
  claudeDesktopSessions,
  claudeMetadata,
  conversationRefreshInterval,
  openCodeDatabase,
  reconcileCompletion,
  sessionKey,
  uuid,
} from "./session-catalog";
import type { Completion } from "./session-catalog";
import type { Session } from "./status";

type ThreadRecord = {
  id: string;
  parent?: string | null;
  completion?: Completion;
};
type SavedKeys =
  | Set<string>
  | Map<string, { key: string; ref: string; completion?: Completion }>
  | undefined;
type Catalog = () => Promise<SavedKeys>;
const catalogs = new Map<
  Catalog,
  { expires: number; keys: Promise<SavedKeys> }
>();

async function directories(path: string) {
  return (await readdir(path, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(path, entry.name));
}

function uuidFile(name: string, extensions: string[]) {
  const dot = name.lastIndexOf(".");
  if (dot < 0 || !extensions.includes(name.slice(dot + 1))) return [];
  const id = name.slice(0, dot);
  return uuid.test(id) ? [id] : [];
}

async function transcriptKeys(provider: string, projects: string) {
  const folders = await directories(projects);
  const keys = new Set<string>();
  for (const folder of folders) {
    for (const name of await readdir(folder)) {
      for (const id of uuidFile(name, ["jsonl"]))
        keys.add(sessionKey(provider, id));
    }
  }
  return keys;
}

function claudeCliKeys() {
  return transcriptKeys(
    "claude",
    join(
      process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"),
      "projects",
    ),
  );
}

async function claudeDesktopKeys() {
  await readdir(claudeMetadata);
  const keys = new Set<string>();
  for await (const session of claudeDesktopSessions()) keys.add(session.id);
  return keys;
}

async function claudeUnknownKeys() {
  const [desktop, cli] = await Promise.all([
    claudeDesktopKeys().catch(() => undefined),
    claudeCliKeys().catch(() => undefined),
  ]);
  if (!desktop && !cli) return undefined;
  return new Set([...(desktop ?? []), ...(cli ?? [])]);
}

type AntigravitySummary = {
  id: string;
  parent: string;
  status?: string;
  last_modified_time?: string;
  last_user_input_time?: string;
  not_fully_idle?: number;
  killed?: number;
};

function summaryTime(value?: string) {
  return value ? Date.parse(value.replace(" ", "T")) : NaN;
}

async function antigravitySummaries(root: string) {
  const database = join(root, "conversation_summaries.db");
  const columns = "conversation_id AS id, parent_conversation_id AS parent";
  try {
    return await executeSQL<AntigravitySummary>(
      database,
      `SELECT ${columns}, status, last_modified_time, last_user_input_time, not_fully_idle, killed FROM conversation_summaries`,
    );
  } catch {
    // Older builds may only expose the conversation IDs and parent links.
    return executeSQL<AntigravitySummary>(
      database,
      `SELECT ${columns} FROM conversation_summaries WHERE parent_conversation_id <> ''`,
    ).catch(() => []);
  }
}

async function antigravityKeys() {
  const stores = await Promise.all(
    antigravityFolders.map((folder) => {
      const root = join(homedir(), ".gemini", folder);
      return Promise.all([
        readdir(join(root, "conversations")).catch(() => undefined),
        antigravitySummaries(root),
      ]);
    }),
  );
  if (stores.every(([files]) => files === undefined)) return undefined;
  const ids = new Set(
    stores.flatMap(([files]) =>
      (files ?? []).flatMap((name) => uuidFile(name, ["db", "pb"])),
    ),
  );
  const summaries = new Map<string, AntigravitySummary>();
  for (const [, rows] of stores) {
    for (const row of rows) {
      const previous = summaries.get(row.id);
      const previousTime = summaryTime(previous?.last_modified_time);
      const observedTime = summaryTime(row.last_modified_time);
      if (
        !previous ||
        !Number.isFinite(previousTime) ||
        observedTime >= previousTime
      )
        summaries.set(row.id, row);
    }
  }
  return threadKeys(
    "antigravity",
    [...ids].flatMap((id) => {
      const summary = summaries.get(id);
      const parent =
        summary?.parent && uuid.test(summary.parent)
          ? summary.parent
          : undefined;
      if (parent && !ids.has(parent)) return [];
      const updatedAt = summaryTime(summary?.last_modified_time);
      const completion: Completion | undefined =
        summary?.status === "CASCADE_RUN_STATUS_IDLE" &&
        summary.not_fully_idle === 0 &&
        updatedAt > summaryTime(summary.last_user_input_time)
          ? { state: summary.killed ? "interrupted" : "done", updatedAt }
          : undefined;
      return [{ id, parent, completion }];
    }),
  );
}

async function openCodeKeys() {
  try {
    // Only the latest message can confirm completion. A tool call or a newer
    // user message leaves the status to the live hooks.
    const rows = await executeSQL<{
      id: string;
      parent: string | null;
      completed: number | null;
    }>(
      openCodeDatabase,
      `SELECT session.id, session.parent_id AS parent,
        CASE WHEN json_valid(message.data) THEN
          CASE WHEN json_extract(message.data, '$.role') = 'assistant'
            AND json_extract(message.data, '$.finish') = 'stop'
            THEN json_extract(message.data, '$.time.completed')
          END
        END AS completed
       FROM session
       LEFT JOIN message ON message.id = (
         SELECT id FROM message WHERE session_id = session.id
         ORDER BY time_created DESC, id DESC LIMIT 1
       )`,
    );
    return threadKeys(
      "opencode",
      rows.map(({ id, parent, completed }) => ({
        id,
        parent,
        completion:
          typeof completed === "number" && Number.isFinite(completed)
            ? { state: "done", updatedAt: completed }
            : undefined,
      })),
    );
  } catch {
    const rows = await executeSQL<ThreadRecord>(
      openCodeDatabase,
      "SELECT id, parent_id AS parent FROM session",
    );
    return threadKeys("opencode", rows);
  }
}

function threadKeys(provider: string, rows: ThreadRecord[]) {
  const records = new Map(
    rows.filter(({ id }) => typeof id === "string").map((row) => [row.id, row]),
  );
  return new Map(
    [...records.values()].map(({ id, completion }) => {
      const seen = new Set([id]);
      let root = id;
      let parent = records.get(root)?.parent;
      while (parent && records.has(parent) && !seen.has(parent)) {
        root = parent;
        seen.add(parent);
        parent = records.get(root)?.parent;
      }
      return [
        sessionKey(provider, id),
        { key: sessionKey(provider, root), ref: root, completion },
      ];
    }),
  );
}

async function cursorKeys() {
  const database = join(
    homedir(),
    "Library",
    "Application Support",
    "Cursor",
    "User",
    "globalStorage",
    "state.vscdb",
  );
  const [headers, data] = await Promise.all([
    executeSQL<{ id: string; parent?: string | null }>(
      database,
      `SELECT composerId AS id, CASE WHEN isSubagent = 1 AND json_valid(value)
        THEN coalesce(json_extract(value, '$.subagentInfo.rootParentConversationId'), json_extract(value, '$.subagentInfo.parentComposerId'))
        END AS parent FROM composerHeaders`,
    ).catch(() => undefined),
    executeSQL<{ id: string }>(
      database,
      "SELECT substr(key, 14) AS id FROM cursorDiskKV WHERE key GLOB 'composerData:*'",
    ).catch(() => undefined),
  ]);
  if (!headers && !data) return undefined;
  return threadKeys("cursor", [...(data ?? []), ...(headers ?? [])]);
}

async function grokKeys() {
  const root = join(
    process.env.GROK_HOME || join(homedir(), ".grok"),
    "sessions",
  );
  const keys = new Set<string>();
  for (const workspace of await directories(root)) {
    const entries = await readdir(workspace, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory() || !uuid.test(entry.name)) continue;
      const files = await readdir(join(workspace, entry.name)).catch(
        (): string[] => [],
      );
      if (files.includes("summary.json") || files.includes("updates.jsonl"))
        keys.add(sessionKey("grok", entry.name));
    }
  }
  return keys;
}

function qoderKeys() {
  return transcriptKeys("qoder", join(homedir(), ".qoder", "projects"));
}

async function geminiKeys() {
  const projects = join(
    process.env.GEMINI_CLI_HOME || homedir(),
    ".gemini",
    "tmp",
  );
  const keys = new Set<string>();
  for (const folder of await directories(projects)) {
    const chats = join(folder, "chats");
    const names = await readdir(chats).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return [];
      throw error;
    });
    for (const name of names) {
      if (!/^session-[\w-]+\.json$/.test(name)) continue;
      const file = await open(join(chats, name), "r").catch(
        (error: NodeJS.ErrnoException) => {
          if (error.code === "ENOENT") return undefined;
          throw error;
        },
      );
      if (!file) continue;
      try {
        // Gemini writes the session ID in the header before the messages.
        const header = Buffer.alloc(512);
        const { bytesRead } = await file.read(header);
        const match = /^\s*\{\s*"sessionId"\s*:\s*"([^"]+)"/.exec(
          header.toString("utf8", 0, bytesRead),
        );
        if (match && uuid.test(match[1]))
          keys.add(sessionKey("gemini", match[1]));
      } finally {
        await file.close();
      }
    }
  }
  return keys;
}

const catalogBySource: Partial<Record<Session["surface"], Catalog>> = {
  "claude-cli": claudeCliKeys,
  "claude-desktop": claudeDesktopKeys,
  "claude-unknown": claudeUnknownKeys,
  "antigravity-app": antigravityKeys,
  "antigravity-cli": antigravityKeys,
  "antigravity-ide": antigravityKeys,
  "antigravity-unknown": antigravityKeys,
  opencode: openCodeKeys,
  "cursor-agents": cursorKeys,
  "grok-cli": grokKeys,
  qoder: qoderKeys,
  "gemini-cli": geminiKeys,
};

export async function filterOtherSessions(sessions: Session[], force: boolean) {
  const activeCatalogs = new Map<Catalog, SavedKeys>();
  const readers = new Set(
    sessions.map(({ surface }) => catalogBySource[surface]),
  );
  await Promise.all(
    [...readers].map(async (catalog) => {
      if (!catalog) return;
      let cached = catalogs.get(catalog);
      if (force || !cached || cached.expires <= Date.now()) {
        cached = {
          expires: Date.now() + conversationRefreshInterval,
          keys: catalog().catch(() => undefined),
        };
        catalogs.set(catalog, cached);
      }
      activeCatalogs.set(catalog, await cached.keys);
    }),
  );

  return sessions.flatMap((session) => {
    if (session.surface.startsWith("codex-")) return [session];
    const catalog = catalogBySource[session.surface];
    const keys = catalog ? activeCatalogs.get(catalog) : undefined;
    if (!keys) return session.state === "unconfirmed" ? [] : [session];
    const id = session.parentId ?? session.id;
    if (!keys.has(id)) return [];
    const root = keys instanceof Map ? keys.get(id) : undefined;
    const completion =
      keys instanceof Map ? keys.get(session.id)?.completion : undefined;
    const current = reconcileCompletion(session, completion);
    return root && root.key !== session.id
      ? [
          {
            ...current,
            parentId: root.key,
            ...(session.surface === "opencode" ||
            session.surface === "antigravity-cli"
              ? { sessionRef: root.ref }
              : {}),
          },
        ]
      : [current];
  });
}
