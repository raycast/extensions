import { basename } from "node:path";
import { DESKTOP_DB } from "./paths";
import type { SessionItem } from "./types";
import {
  collapse,
  messageText,
  snippetAround,
  sqliteJson,
  sqlLike,
  toMs,
  truncate,
} from "./util";

interface SessionRow {
  id: string;
  title: string;
  cwd: string;
  updated_at: number;
  kind?: string;
}

interface MessageRow {
  id: string;
  title: string;
  cwd: string;
  updated_at: number;
  kind?: string;
  payload?: string;
}

function toItem(row: SessionRow): SessionItem {
  const id = String(row.id);
  const projectPath = row.cwd || "";
  return {
    id,
    title: truncate(row.title || `Session ${id.slice(0, 8)}`),
    projectPath,
    projectName: projectPath ? basename(projectPath) : "Qoder",
    source: "desktop",
    sources: ["desktop"],
    updatedAt: toMs(row.updated_at),
    desktopId: id,
    resumable: false,
    kind: row.kind,
  };
}

export async function listDesktopSessions(): Promise<SessionItem[]> {
  const rows = await sqliteJson<SessionRow>(
    DESKTOP_DB,
    `select session_id as id, title, cwd, updated_at, session_kind as kind
     from chat_sessions
     where deleted_at is null
     order by updated_at desc
     limit 400;`,
  );
  return rows.map(toItem);
}

function payloadText(payload: string | undefined): string {
  if (!payload) return "";
  try {
    const parsed = JSON.parse(payload);
    const text = messageText(parsed);
    if (text.trim()) return text;
    if (typeof parsed?.text === "string") return parsed.text;
  } catch {
    // Fall through to the raw payload.
  }
  return payload;
}

export async function searchDesktopSessions(
  query: string,
): Promise<SessionItem[]> {
  const like = `${sqlLike(query)}`;
  const titleRows = await sqliteJson<SessionRow>(
    DESKTOP_DB,
    `select session_id as id, title, cwd, updated_at, session_kind as kind
     from chat_sessions
     where deleted_at is null
       and (title like '%' || ${like} || '%' escape '\\'
            or cwd like '%' || ${like} || '%' escape '\\')
     order by updated_at desc
     limit 200;`,
  );

  const messageRows = await sqliteJson<MessageRow>(
    DESKTOP_DB,
    `select s.session_id as id, s.title, s.cwd, s.updated_at, s.session_kind as kind,
            m.payload_json as payload
     from chat_sessions s
     join chat_session_messages m on m.session_id = s.session_id
     where s.deleted_at is null
       and m.payload_json like '%' || ${like} || '%' escape '\\'
     order by s.updated_at desc, m.sequence desc
     limit 600;`,
  );

  const byId = new Map<string, SessionItem>();
  for (const row of titleRows) byId.set(row.id, toItem(row));

  for (const row of messageRows) {
    if (byId.has(row.id)) continue;
    const item = toItem(row);
    let role = "";
    try {
      role = JSON.parse(row.payload ?? "{}")?.role ?? "";
    } catch {
      // Unknown payload shape.
    }
    const snippet =
      role === "user"
        ? snippetAround(payloadText(row.payload), query)
        : undefined;
    byId.set(row.id, { ...item, snippet });
    if (byId.size >= 120) break;
  }

  return [...byId.values()].sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getDesktopTranscript(
  id: string,
  title?: string,
): Promise<string> {
  const rows = await sqliteJson<{ payload: string }>(
    DESKTOP_DB,
    `select payload_json as payload
     from chat_session_messages
     where session_id = ${sqlLike(id)}
     order by sequence asc
     limit 600;`,
  );

  const parts: string[] = [];
  for (const row of rows) {
    let role = "message";
    let text = "";
    try {
      const parsed = JSON.parse(row.payload);
      role = typeof parsed?.role === "string" ? parsed.role : role;
      text = messageText(parsed);
    } catch {
      text = row.payload;
    }
    if (!text.trim()) continue;
    parts.push(`## ${role}\n\n${collapse(text)}`);
    if (parts.join("\n").length > 160_000) {
      parts.push("… (truncated)");
      break;
    }
  }

  return [
    `# ${title ?? "Session"}`,
    "",
    `- Session: \`${id}\``,
    "",
    "---",
    "",
    parts.join("\n\n") || "(empty transcript)",
  ].join("\n");
}
