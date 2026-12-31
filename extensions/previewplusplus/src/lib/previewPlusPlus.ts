import {
  Color,
  Icon,
  Toast,
  closeMainWindow,
  getPreferenceValues,
  open,
  showToast,
} from "@raycast/api";
import { showFailureToast, useSQL } from "@raycast/utils";
import { execFile } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { useMemo } from "react";

export interface PreviewWorkspace {
  id: string;
  name: string;
  root_path: string | null;
  color: string;
  created_at?: number;
  last_opened_at: number;
  sort_order: number;
  tab_count: number;
}

export interface PreviewGroup {
  id: string;
  name: string;
  workspace_id: string | null;
  color: string;
  last_opened_at: number;
  sort_order: number;
  workspace_name: string | null;
  workspace_root_path: string | null;
  file_count: number;
  tab_count: number;
}

export interface PreviewWorkspaceTab {
  title: string;
  file_path: string;
  kind: string;
}

export interface PreviewState {
  dbExists: boolean;
  workspaces: PreviewWorkspace[];
  groups: PreviewGroup[];
  lastActiveWorkspaceID: string | null;
  lastActiveGroupID: string | null;
}

interface PreviewStateRow {
  workspaces_json: string | null;
  groups_json: string | null;
  last_workspace_id: string | null;
  last_group_id: string | null;
}

const DB_PATH = path.join(
  os.homedir(),
  "Library",
  "Application Support",
  "PreviewPlusPlus",
  "preview_plusplus.sqlite",
);

const PPP_CANDIDATES = [
  "/opt/homebrew/bin/ppp",
  "/usr/local/bin/ppp",
  "/Applications/Preview++.app/Contents/MacOS/ppp",
  path.join(
    os.homedir(),
    "Applications",
    "Preview++.app",
    "Contents",
    "MacOS",
    "ppp",
  ),
];

const PREVIEW_STATE_SQL = `
  SELECT
    (SELECT json_group_array(json_object(
      'id', w.id,
      'name', w.name,
      'root_path', w.root_path,
      'color', w.color,
      'created_at', w.created_at,
      'last_opened_at', w.last_opened_at,
      'sort_order', w.sort_order,
      'tab_count', (SELECT COUNT(*) FROM workspace_tabs t WHERE t.workspace_id = w.id)
    )) FROM (
      SELECT id, name, root_path, color, created_at, last_opened_at, sort_order
      FROM workspaces
      ORDER BY sort_order ASC, created_at ASC
    ) w) AS workspaces_json,
    (SELECT json_group_array(json_object(
      'id', g.id,
      'name', g.name,
      'workspace_id', g.workspace_id,
      'color', g.color,
      'last_opened_at', g.last_opened_at,
      'sort_order', g.sort_order,
      'workspace_name', g.workspace_name,
      'workspace_root_path', g.workspace_root_path,
      'file_count', g.file_count,
      'tab_count', g.tab_count
    )) FROM (
      SELECT g.id, g.name, g.workspace_id, g.color, g.last_opened_at, g.sort_order,
             w.name AS workspace_name, w.root_path AS workspace_root_path,
             (SELECT COUNT(*) FROM group_files gf WHERE gf.group_id = g.id) AS file_count,
             (SELECT COUNT(*) FROM group_tabs gt WHERE gt.group_id = g.id) AS tab_count
      FROM workspace_groups g
      LEFT JOIN workspaces w ON w.id = g.workspace_id
      ORDER BY g.sort_order ASC, g.last_opened_at DESC
    ) g) AS groups_json,
    (SELECT value FROM app_settings WHERE key = 'last_workspace_id') AS last_workspace_id,
    (SELECT value FROM app_settings WHERE key = 'last_group_id') AS last_group_id;
`;

export function shouldOpenInNewWindow(override?: boolean): boolean {
  if (typeof override === "boolean") {
    return override;
  }
  const prefs = getPreferenceValues<Preferences>();
  return prefs.defaultOpenMode === "newWindow";
}

export function shortenHomePath(targetPath: string | null): string {
  if (!targetPath) return "No linked folder";
  const home = os.homedir();
  if (targetPath === home) return "~";
  if (targetPath.startsWith(home + path.sep)) {
    return "~" + targetPath.slice(home.length);
  }
  return targetPath;
}

export function mapWorkspaceColor(color: string | null | undefined): Color {
  switch ((color ?? "").toLowerCase()) {
    case "sage":
      return Color.Green;
    case "ocean":
    case "mist":
      return Color.Blue;
    case "sand":
      return Color.Yellow;
    case "lavender":
      return Color.Purple;
    case "rose":
      return Color.Magenta;
    case "amber":
      return Color.Orange;
    case "slate":
    default:
      return Color.SecondaryText;
  }
}

export function mapDocumentKindIcon(kind: string): Icon {
  switch (kind) {
    case "pdf":
      return Icon.Document;
    case "markdown":
      return Icon.Document;
    default:
      return Icon.Document;
  }
}

function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

function isWordBoundary(text: string, idx: number): boolean {
  if (idx === 0) return true;
  const ch = text[idx - 1];
  return ch === " " || ch === "-" || ch === "_" || ch === "." || ch === "/";
}

function scoreWord(
  word: string,
  field: string | null | undefined,
): number | null {
  if (!field) return null;
  const t = normalizeSearchText(field);
  if (!t) return null;

  if (t === word) {
    return 10000 - t.length;
  }
  if (t.startsWith(word)) {
    return 5000 + word.length * 40 - t.length * 2;
  }

  let searchFrom = 0;
  while (searchFrom <= t.length - word.length) {
    const idx = t.indexOf(word, searchFrom);
    if (idx === -1) break;
    if (isWordBoundary(t, idx)) {
      return 3000 + word.length * 30 - idx * 5 - t.length;
    }
    searchFrom = idx + 1;
  }

  const subIdx = t.indexOf(word);
  if (subIdx !== -1) {
    return 1500 + word.length * 20 - subIdx * 4 - t.length;
  }

  let wi = 0;
  let firstIdx = -1;
  let lastIdx = -1;
  let bonus = 0;
  let gapPenalty = 0;

  for (let ti = 0; ti < t.length && wi < word.length; ti++) {
    if (t[ti] === word[wi]) {
      if (firstIdx === -1) firstIdx = ti;
      if (lastIdx !== -1) {
        const gap = ti - lastIdx - 1;
        if (gap === 0) {
          bonus += 20;
        } else {
          gapPenalty += gap * 2;
        }
      }
      if (isWordBoundary(t, ti)) {
        bonus += 25;
      }
      lastIdx = ti;
      wi++;
    }
  }

  if (wi < word.length) return null;
  return Math.max(1, 500 + bonus - gapPenalty - firstIdx * 3 - t.length);
}

export function scoreSearchMatch(
  query: string,
  primary: string,
  secondary?: string | null,
): number | null {
  const trimmed = normalizeSearchText(query).trim();
  if (!trimmed) return 0;

  const words = trimmed.split(/\s+/).filter(Boolean);
  let total = 0;

  for (const word of words) {
    const p = scoreWord(word, primary);
    const s = word.length >= 2 ? scoreWord(word, secondary) : null;
    if (p === null && s === null) return null;
    total +=
      p !== null ? p * 3 + (s !== null ? Math.floor(s * 0.25) : 0) : (s ?? 0);
  }

  return total;
}

export function filterWorkspaces(
  workspaces: PreviewWorkspace[],
  query: string,
): PreviewWorkspace[] {
  if (!query.trim()) return workspaces;

  const scored: Array<{
    workspace: PreviewWorkspace;
    index: number;
    score: number;
  }> = [];

  for (let index = 0; index < workspaces.length; index++) {
    const workspace = workspaces[index];
    const secondary = workspace.root_path
      ? shortenHomePath(workspace.root_path)
      : null;
    const score = scoreSearchMatch(query, workspace.name, secondary);
    if (score !== null) {
      scored.push({ workspace, index, score });
    }
  }

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      naturalCompare(a.workspace.name, b.workspace.name) ||
      a.index - b.index,
  );

  return scored.map(({ workspace }) => workspace);
}

export function filterGroups(
  groups: PreviewGroup[],
  query: string,
): PreviewGroup[] {
  if (!query.trim()) return groups;

  const scored: Array<{ group: PreviewGroup; score: number }> = [];

  for (const group of groups) {
    const primary = group.workspace_name
      ? `${group.workspace_name} ${group.name}`
      : group.name;
    const secondary = group.workspace_root_path
      ? shortenHomePath(group.workspace_root_path)
      : null;
    const score = scoreSearchMatch(query, primary, secondary);
    if (score !== null) {
      scored.push({ group, score });
    }
  }

  scored.sort(
    (a, b) => b.score - a.score || naturalCompare(a.group.name, b.group.name),
  );

  return scored.map(({ group }) => group);
}

export function usePreviewState() {
  const dbExists = fs.existsSync(DB_PATH);
  const { data, isLoading, error, revalidate, permissionView } =
    useSQL<PreviewStateRow>(DB_PATH, PREVIEW_STATE_SQL, {
      execute: dbExists,
      permissionPriming:
        "Required to read your Preview++ workspaces and groups.",
    });

  const state = useMemo<PreviewState>(() => {
    const row = data?.[0];
    if (!dbExists || !row) {
      return {
        dbExists,
        workspaces: [],
        groups: [],
        lastActiveWorkspaceID: null,
        lastActiveGroupID: null,
      };
    }

    const workspaces = row.workspaces_json
      ? (JSON.parse(row.workspaces_json) as PreviewWorkspace[]).sort(
          (a, b) =>
            a.sort_order - b.sort_order ||
            (a.created_at ?? 0) - (b.created_at ?? 0),
        )
      : [];

    return {
      dbExists: true,
      workspaces,
      groups: row.groups_json
        ? (JSON.parse(row.groups_json) as PreviewGroup[])
        : [],
      lastActiveWorkspaceID: row.last_workspace_id ?? null,
      lastActiveGroupID: row.last_group_id ?? null,
    };
  }, [data, dbExists]);

  return {
    state,
    isLoading: dbExists ? isLoading : false,
    error,
    revalidate,
    permissionView,
  };
}

export function useWorkspaceTabs(workspaceID: string) {
  const dbExists = fs.existsSync(DB_PATH);
  const safeID = workspaceID.replace(/[^A-Fa-f0-9-]/g, "");
  const query = `SELECT title, file_path, kind FROM workspace_tabs WHERE workspace_id = '${safeID}' ORDER BY order_index ASC;`;

  return useSQL<PreviewWorkspaceTab>(DB_PATH, query, {
    execute: dbExists,
    permissionPriming: "Required to read your Preview++ workspace tabs.",
  });
}

function findPPPBinary(): string | null {
  for (const candidate of PPP_CANDIDATES) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function runCLI(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const bin = findPPPBinary();
    if (!bin) {
      reject(new Error("ppp binary not found"));
      return;
    }
    execFile(bin, args, (err, _stdout, stderr) => {
      if (err) {
        reject(new Error(stderr?.trim() || err.message));
        return;
      }
      resolve();
    });
  });
}

export async function openWorkspaceInPreview(
  ws: PreviewWorkspace,
  newWindowOverride?: boolean,
): Promise<void> {
  const newWindow = shouldOpenInNewWindow(newWindowOverride);
  try {
    const args = [
      "--workspace-id",
      ws.id,
      ...(newWindow ? ["--new-window"] : []),
    ];
    try {
      await runCLI(args);
    } catch {
      const url = `previewplusplus://open-workspace?id=${encodeURIComponent(ws.id)}${newWindow ? "&newWindow=1" : ""}`;
      await open(url);
    }
    await showToast({
      style: Toast.Style.Success,
      title: `Opened ${ws.name}`,
      message: newWindow ? "Opened in new window" : undefined,
    });
    await closeMainWindow();
  } catch (err) {
    await showFailureToast(err, { title: "Failed to Open Workspace" });
  }
}

export async function openGroupInPreview(
  group: PreviewGroup,
  newWindowOverride?: boolean,
): Promise<void> {
  const newWindow = shouldOpenInNewWindow(newWindowOverride);
  try {
    const args = [
      "--group-id",
      group.id,
      ...(newWindow ? ["--new-window"] : []),
    ];
    try {
      await runCLI(args);
    } catch {
      const url = `previewplusplus://open-group?id=${encodeURIComponent(group.id)}${newWindow ? "&newWindow=1" : ""}`;
      await open(url);
    }
    const label = group.workspace_name
      ? `${group.workspace_name} >> ${group.name}`
      : group.name;
    await showToast({
      style: Toast.Style.Success,
      title: `Opened ${label}`,
      message: newWindow ? "Opened in new window" : undefined,
    });
    await closeMainWindow();
  } catch (err) {
    await showFailureToast(err, { title: "Failed to Open Group" });
  }
}

export async function openPreviewApp(): Promise<void> {
  try {
    try {
      await runCLI([]);
    } catch {
      await open("/Applications/Preview++.app");
    }
    await closeMainWindow();
  } catch (err) {
    await showFailureToast(err, { title: "Failed to Open Preview++" });
  }
}
