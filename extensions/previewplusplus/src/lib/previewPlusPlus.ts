import {
  Color,
  Icon,
  Toast,
  closeMainWindow,
  getPreferenceValues,
  open,
  showToast,
} from "@raycast/api";
import { execFile } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";

export interface PreviewWorkspace {
  id: string;
  name: string;
  root_path: string | null;
  color: string;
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

export interface ExtensionPreferences {
  defaultOpenMode?: "switch" | "newWindow";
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

export function shouldOpenInNewWindow(override?: boolean): boolean {
  if (typeof override === "boolean") {
    return override;
  }
  const prefs = getPreferenceValues<ExtensionPreferences>();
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

function execSqliteJson<T>(
  dbPath: string,
  sql: string,
  readonly: boolean,
): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const args = [
      ...(readonly ? ["-readonly"] : []),
      "-cmd",
      ".timeout 150",
      "-json",
      dbPath,
      sql,
    ];
    execFile(
      "/usr/bin/sqlite3",
      args,
      { maxBuffer: 4 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          reject(new Error(stderr?.trim() || err.message));
          return;
        }
        const trimmed = stdout.trim();
        if (!trimmed) {
          resolve([]);
          return;
        }
        try {
          resolve(JSON.parse(trimmed) as T[]);
        } catch (parseErr) {
          reject(parseErr);
        }
      },
    );
  });
}

function isDatabaseLockedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /database is locked|SQLITE_BUSY|\(5\)/i.test(msg);
}

function createSnapshotDb(): { dir: string; dbPath: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ppp-sqlite-"));
  const dbPath = path.join(dir, "preview_plusplus.sqlite");
  for (const suffix of ["", "-wal", "-journal"]) {
    const src = `${DB_PATH}${suffix}`;
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, `${dbPath}${suffix}`);
    }
  }
  return { dir, dbPath };
}

async function withReadableDb<T>(
  operation: (dbPath: string, readonly: boolean) => Promise<T>,
): Promise<T> {
  try {
    return await operation(DB_PATH, true);
  } catch (err) {
    if (!isDatabaseLockedError(err)) {
      throw err;
    }
    const snapshot = createSnapshotDb();
    try {
      return await operation(snapshot.dbPath, false);
    } finally {
      try {
        fs.rmSync(snapshot.dir, { recursive: true, force: true });
      } catch {
        // Ignore cleanup errors for temporary snapshot
      }
    }
  }
}

export async function loadPreviewState(): Promise<PreviewState> {
  if (!fs.existsSync(DB_PATH)) {
    return {
      dbExists: false,
      workspaces: [],
      groups: [],
      lastActiveWorkspaceID: null,
      lastActiveGroupID: null,
    };
  }

  const [workspaces, groups, settings] = await withReadableDb(
    (dbPath, readonly) =>
      Promise.all([
        execSqliteJson<PreviewWorkspace>(
          dbPath,
          `SELECT w.id, w.name, w.root_path, w.color, w.last_opened_at, w.sort_order,
                (SELECT COUNT(*) FROM workspace_tabs t WHERE t.workspace_id = w.id) AS tab_count
         FROM workspaces w
         ORDER BY w.sort_order ASC, w.last_opened_at DESC;`,
          readonly,
        ),
        execSqliteJson<PreviewGroup>(
          dbPath,
          `SELECT g.id, g.name, g.workspace_id, g.color, g.last_opened_at, g.sort_order,
                w.name AS workspace_name, w.root_path AS workspace_root_path,
                (SELECT COUNT(*) FROM group_files gf WHERE gf.group_id = g.id) AS file_count,
                (SELECT COUNT(*) FROM group_tabs gt WHERE gt.group_id = g.id) AS tab_count
         FROM workspace_groups g
         LEFT JOIN workspaces w ON w.id = g.workspace_id
         ORDER BY g.sort_order ASC, g.last_opened_at DESC;`,
          readonly,
        ),
        execSqliteJson<{ key: string; value: string }>(
          dbPath,
          `SELECT key, value FROM app_settings WHERE key IN ('last_workspace_id', 'last_group_id');`,
          readonly,
        ),
      ]),
  );

  const settingsMap = new Map(settings.map((row) => [row.key, row.value]));
  return {
    dbExists: true,
    workspaces,
    groups,
    lastActiveWorkspaceID: settingsMap.get("last_workspace_id") ?? null,
    lastActiveGroupID: settingsMap.get("last_group_id") ?? null,
  };
}

export async function loadWorkspaceTabs(
  workspaceID: string,
): Promise<PreviewWorkspaceTab[]> {
  if (!fs.existsSync(DB_PATH)) return [];
  const safeID = workspaceID.replace(/[^A-Fa-f0-9-]/g, "");
  return withReadableDb((dbPath, readonly) =>
    execSqliteJson<PreviewWorkspaceTab>(
      dbPath,
      `SELECT title, file_path, kind FROM workspace_tabs WHERE workspace_id = '${safeID}' ORDER BY order_index ASC;`,
      readonly,
    ),
  );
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
    await showToast({
      style: Toast.Style.Failure,
      title: "Failed to Open Workspace",
      message: err instanceof Error ? err.message : String(err),
    });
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
    await showToast({
      style: Toast.Style.Failure,
      title: "Failed to Open Group",
      message: err instanceof Error ? err.message : String(err),
    });
  }
}

export async function openPreviewApp(): Promise<void> {
  try {
    await runCLI([]);
  } catch {
    await open("/Applications/Preview++.app");
  }
  await closeMainWindow();
}
