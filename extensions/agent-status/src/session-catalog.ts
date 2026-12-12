import { executeSQL, usePromise } from "@raycast/utils";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { useEffect } from "react";
import type { Session } from "./status";

const home = homedir();
const uuidPattern = "[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}";
export const uuid = new RegExp(`^${uuidPattern}$`, "i");
export const openCodeId = /^(?:ses|session)_[a-z0-9_-]{1,120}$/i;
const claudeSessionFile = new RegExp(`^(local_${uuidPattern})\\.json$`, "i");
export const claudeMetadata = join(
  home,
  "Library",
  "Application Support",
  "Claude",
  "claude-code-sessions",
);

export const antigravityFolders = [
  "antigravity",
  "antigravity-cli",
  "antigravity-ide",
];
export const conversationRefreshInterval = 10_000;
export const openCodeDatabase = join(
  process.env.XDG_DATA_HOME || join(home, ".local", "share"),
  "opencode",
  "opencode.db",
);

export type Completion = { state: "done" | "interrupted"; updatedAt: number };

export function needsCompletion(session: Session) {
  return (
    session.state === "working" ||
    session.state === "retrying" ||
    session.state === "unconfirmed" ||
    (session.state === "waiting" && session.attention === "approval")
  );
}

export function reconcileCompletion(session: Session, completion?: Completion) {
  return completion &&
    completion.updatedAt > session.updatedAt &&
    needsCompletion(session)
    ? {
        ...session,
        ...completion,
        attention: undefined,
        approvalPending: undefined,
      }
    : session;
}

export function sessionKey(provider: string, id: string) {
  return createHash("sha256")
    .update(JSON.stringify([provider, id]))
    .digest("hex");
}

function titleText(value: unknown) {
  return typeof value === "string" ? value.replace(/[\r\n]+/g, " ").trim() : "";
}

async function filesIn(folder: string) {
  return readdir(folder, { withFileTypes: true }).catch(() => []);
}

async function readJson(filename: string) {
  try {
    return JSON.parse(await readFile(filename, "utf8"));
  } catch {
    return undefined;
  }
}

export async function* claudeDesktopSessions() {
  for (const account of await filesIn(claudeMetadata)) {
    if (!account.isDirectory()) continue;
    const accountPath = join(claudeMetadata, account.name);
    for (const workspace of await filesIn(accountPath)) {
      if (!workspace.isDirectory()) continue;
      const workspacePath = join(accountPath, workspace.name);
      for (const file of await filesIn(workspacePath)) {
        const match = file.isFile() && file.name.match(claudeSessionFile);
        if (!match) continue;
        const metadata = await readJson(join(workspacePath, file.name));
        if (
          typeof metadata?.cliSessionId !== "string" ||
          !uuid.test(metadata.cliSessionId)
        )
          continue;
        yield {
          id: sessionKey("claude", metadata.cliSessionId),
          title: titleText(metadata.title),
          link: `claude://claude.ai/epitaxy/${match[1]}`,
        };
      }
    }
  }
}

async function claudeTitles() {
  const titles = new Map<string, string>();
  const projects = join(
    process.env.CLAUDE_CONFIG_DIR || join(home, ".claude"),
    "projects",
  );
  for (const project of await filesIn(projects)) {
    if (!project.isDirectory()) continue;
    const index = await readJson(
      join(projects, project.name, "sessions-index.json"),
    );
    if (!Array.isArray(index?.entries)) continue;
    for (const entry of index.entries) {
      const title = titleText(entry?.summary);
      if (
        title &&
        typeof entry?.sessionId === "string" &&
        uuid.test(entry.sessionId)
      ) {
        titles.set(sessionKey("claude", entry.sessionId), title);
      }
    }
  }
  for await (const entry of claudeDesktopSessions()) {
    if (entry.title) titles.set(entry.id, entry.title);
  }
  return titles;
}

async function codexTitles() {
  const path = join(
    process.env.CODEX_HOME || join(home, ".codex"),
    "session_index.jsonl",
  );
  const text = await readFile(path, "utf8").catch(() => "");
  const titles = new Map<string, string>();
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const entry = JSON.parse(line);
      const title = titleText(entry?.thread_name);
      if (title && typeof entry?.id === "string" && uuid.test(entry.id)) {
        titles.set(sessionKey("codex", entry.id), title);
      }
    } catch {
      // Skip an incomplete line while Codex is updating its index.
    }
  }
  return titles;
}

async function antigravityTitles(folder: string) {
  try {
    const entries = await executeSQL<{
      conversation_id: string;
      title: unknown;
    }>(
      join(home, ".gemini", folder, "conversation_summaries.db"),
      "SELECT conversation_id, title FROM conversation_summaries ORDER BY last_modified_time DESC LIMIT 1000",
    );
    return entries.flatMap(({ conversation_id, title }) => {
      const value = titleText(title);
      return value && uuid.test(conversation_id)
        ? [[sessionKey("antigravity", conversation_id), value] as const]
        : [];
    });
  } catch {
    return [];
  }
}

async function openCodeTitles() {
  try {
    const entries = await executeSQL<{
      id: string;
      title: unknown;
    }>(
      openCodeDatabase,
      "SELECT id, title FROM session ORDER BY time_updated DESC LIMIT 1000",
    );
    return entries.flatMap(({ id, title }) => {
      const value = titleText(title);
      return value && openCodeId.test(id)
        ? [[sessionKey("opencode", id), value] as const]
        : [];
    });
  } catch {
    return [];
  }
}

const emptyTitles = new Map<string, string>();

async function readSessionTitles() {
  const catalogs = await Promise.allSettled([
    claudeTitles(),
    codexTitles(),
    ...antigravityFolders.map(antigravityTitles),
    openCodeTitles(),
  ]);
  return new Map(
    catalogs.flatMap((catalog) =>
      catalog.status === "fulfilled" ? [...catalog.value] : [],
    ),
  );
}

export function useSessionTitles() {
  const { data, revalidate } = usePromise(readSessionTitles);
  useEffect(() => {
    const timer = setInterval(() => void revalidate(), 30_000);
    return () => clearInterval(timer);
  }, [revalidate]);
  return data ?? emptyTitles;
}
