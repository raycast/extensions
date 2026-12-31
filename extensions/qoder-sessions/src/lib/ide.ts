import { basename } from "node:path";
import { IDE_DB } from "./paths";
import type { SessionItem } from "./types";
import { sqliteJson, sqlLike, toMs, truncate } from "./util";

interface IdeRow {
  id: string;
  title: string;
  projectPath?: string;
  projectName?: string;
  updatedAt: number;
  kind?: string;
  mode?: string;
}

function toItem(row: IdeRow): SessionItem {
  const id = String(row.id);
  const projectPath = row.projectPath || "";
  return {
    id,
    title: truncate(row.title || `Session ${id.slice(0, 8)}`),
    projectPath,
    projectName:
      row.projectName || (projectPath ? basename(projectPath) : "Qoder IDE"),
    source: "ide",
    sources: ["ide"],
    updatedAt: toMs(row.updatedAt),
    ide: true,
    resumable: false,
    titleOnly: true,
    kind: row.kind || row.mode,
  };
}

const BASE_QUERY = `select session_id as id,
       session_title as title,
       project_uri as projectPath,
       project_name as projectName,
       gmt_modified as updatedAt,
       session_type as kind,
       mode
from chat_session`;

export async function listIdeSessions(): Promise<SessionItem[]> {
  const rows = await sqliteJson<IdeRow>(
    IDE_DB,
    `${BASE_QUERY} order by gmt_modified desc limit 400;`,
  );
  return rows.map(toItem);
}

export async function searchIdeSessions(query: string): Promise<SessionItem[]> {
  const like = sqlLike(query);
  const rows = await sqliteJson<IdeRow>(
    IDE_DB,
    `${BASE_QUERY}
     where session_title like '%' || ${like} || '%' escape '\\'
        or project_uri like '%' || ${like} || '%' escape '\\'
        or project_name like '%' || ${like} || '%' escape '\\'
     order by gmt_modified desc
     limit 200;`,
  );
  return rows.map(toItem);
}
