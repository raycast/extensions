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
  sessionKey,
  uuid,
} from "./session-catalog";
import type { Session } from "./status";

type SavedKeys =
  Set<string> | Map<string, { key: string; ref: string }> | undefined;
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

async function antigravityKeys() {
  const stores = await Promise.all(
    antigravityFolders.map((folder) =>
      readdir(join(homedir(), ".gemini", folder, "conversations")).catch(
        () => undefined,
      ),
    ),
  );
  if (stores.every((store) => store === undefined)) return undefined;
  return new Set(
    stores.flatMap((store) =>
      (store ?? []).flatMap((name) =>
        uuidFile(name, ["db", "pb"]).map((id) => sessionKey("antigravity", id)),
      ),
    ),
  );
}

async function openCodeKeys() {
  const rows = await executeSQL<{ id: string; parent: string | null }>(
    openCodeDatabase,
    "SELECT id, parent_id AS parent FROM session",
  );
  return threadKeys("opencode", rows);
}

function threadKeys(
  provider: string,
  rows: { id: string; parent?: string | null }[],
) {
  const parents = new Map(
    rows
      .filter(({ id }) => typeof id === "string")
      .map(({ id, parent }) => [id, parent]),
  );
  return new Map(
    [...parents.keys()].map((id) => {
      const seen = new Set([id]);
      let root = id;
      let parent = parents.get(root);
      while (parent && parents.has(parent) && !seen.has(parent)) {
        root = parent;
        seen.add(parent);
        parent = parents.get(root);
      }
      return [
        sessionKey(provider, id),
        { key: sessionKey(provider, root), ref: root },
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
    return root && root.key !== session.id
      ? [
          {
            ...session,
            parentId: root.key,
            ...(session.surface === "opencode" ? { sessionRef: root.ref } : {}),
          },
        ]
      : [session];
  });
}
