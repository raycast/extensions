#!/usr/bin/env python3
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TINYCAST_DIST = ROOT / "tinycast-dist"
RAY_DIST = ROOT / "dist"
TINYCAST_DIST.mkdir(parents=True, exist_ok=True)
RAY_DIST.mkdir(parents=True, exist_ok=True)

COMMON_JS = r'''"use strict";
Object.defineProperty(exports, "__esModule", { value: true });

const React = require("react");
const { useCallback, useEffect, useState } = React;
const { jsx, jsxs, Fragment } = require("react/jsx-runtime");
const {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  Toast,
  closeMainWindow,
  getPreferenceValues,
  open,
  showToast,
} = require("@raycast/api");
const { execFile } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const DB_PATH = path.join(os.homedir(), "Library", "Application Support", "PreviewPlusPlus", "preview_plusplus.sqlite");
const PPP_CANDIDATES = [
  "/opt/homebrew/bin/ppp",
  "/usr/local/bin/ppp",
  "/Applications/Preview++.app/Contents/MacOS/ppp",
  path.join(os.homedir(), "Applications", "Preview++.app", "Contents", "MacOS", "ppp"),
];

function shouldOpenInNewWindow(override) {
  if (typeof override === "boolean") return override;
  try {
    const prefs = getPreferenceValues();
    return prefs && prefs.defaultOpenMode === "newWindow";
  } catch {
    return false;
  }
}

function shortenHomePath(targetPath) {
  if (!targetPath) return "No linked folder";
  const home = os.homedir();
  if (targetPath === home) return "~";
  if (targetPath.startsWith(home + path.sep)) {
    return "~" + targetPath.slice(home.length);
  }
  return targetPath;
}

function mapWorkspaceColor(color) {
  switch ((color || "").toLowerCase()) {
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

function execSqliteJson(dbPath, sql, readonly) {
  return new Promise((resolve, reject) => {
    const args = [...(readonly ? ["-readonly"] : []), "-cmd", ".timeout 150", "-json", dbPath, sql];
    execFile("/usr/bin/sqlite3", args, { maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        reject(new Error((stderr && stderr.trim()) || err.message));
        return;
      }
      const trimmed = (stdout || "").trim();
      if (!trimmed) {
        resolve([]);
        return;
      }
      try {
        resolve(JSON.parse(trimmed));
      } catch (parseErr) {
        reject(parseErr);
      }
    });
  });
}

function isDatabaseLockedError(err) {
  const msg = err && err.message ? err.message : String(err);
  return /database is locked|SQLITE_BUSY|\(5\)/i.test(msg);
}

function createSnapshotDb() {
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

async function withReadableDb(operation) {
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

async function loadPreviewState() {
  if (!fs.existsSync(DB_PATH)) {
    return {
      dbExists: false,
      workspaces: [],
      groups: [],
      lastActiveWorkspaceID: null,
      lastActiveGroupID: null,
    };
  }

  const [workspaces, groups, settings] = await withReadableDb((dbPath, readonly) =>
    Promise.all([
      execSqliteJson(
        dbPath,
        `SELECT w.id, w.name, w.root_path, w.color, w.last_opened_at, w.sort_order,
                (SELECT COUNT(*) FROM workspace_tabs t WHERE t.workspace_id = w.id) AS tab_count
         FROM workspaces w
         ORDER BY w.sort_order ASC, w.last_opened_at DESC;`,
        readonly
      ),
      execSqliteJson(
        dbPath,
        `SELECT g.id, g.name, g.workspace_id, g.color, g.last_opened_at, g.sort_order,
                w.name AS workspace_name, w.root_path AS workspace_root_path,
                (SELECT COUNT(*) FROM group_files gf WHERE gf.group_id = g.id) AS file_count,
                (SELECT COUNT(*) FROM group_tabs gt WHERE gt.group_id = g.id) AS tab_count
         FROM workspace_groups g
         LEFT JOIN workspaces w ON w.id = g.workspace_id
         ORDER BY g.sort_order ASC, g.last_opened_at DESC;`,
        readonly
      ),
      execSqliteJson(
        dbPath,
        `SELECT key, value FROM app_settings WHERE key IN ('last_workspace_id', 'last_group_id');`,
        readonly
      ),
    ])
  );

  const settingsMap = new Map(settings.map((r) => [r.key, r.value]));
  return {
    dbExists: true,
    workspaces,
    groups,
    lastActiveWorkspaceID: settingsMap.get("last_workspace_id") || null,
    lastActiveGroupID: settingsMap.get("last_group_id") || null,
  };
}

async function loadWorkspaceTabs(workspaceID) {
  if (!fs.existsSync(DB_PATH)) return [];
  const safeID = String(workspaceID).replace(/[^A-Fa-f0-9-]/g, "");
  return withReadableDb((dbPath, readonly) =>
    execSqliteJson(
      dbPath,
      `SELECT title, file_path, kind FROM workspace_tabs WHERE workspace_id = '${safeID}' ORDER BY order_index ASC;`,
      readonly
    )
  );
}

function findPPPBinary() {
  for (const candidate of PPP_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function runCLI(args) {
  return new Promise((resolve, reject) => {
    const bin = findPPPBinary();
    if (!bin) {
      reject(new Error("ppp binary not found"));
      return;
    }
    execFile(bin, args, (err, _stdout, stderr) => {
      if (err) {
        reject(new Error((stderr && stderr.trim()) || err.message));
        return;
      }
      resolve();
    });
  });
}

async function openWorkspaceInPreview(ws, newWindowOverride) {
  const newWindow = shouldOpenInNewWindow(newWindowOverride);
  try {
    const args = ["--workspace-id", ws.id, ...(newWindow ? ["--new-window"] : [])];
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
      message: err && err.message ? err.message : String(err),
    });
  }
}

async function openGroupInPreview(group, newWindowOverride) {
  const newWindow = shouldOpenInNewWindow(newWindowOverride);
  try {
    const args = ["--group-id", group.id, ...(newWindow ? ["--new-window"] : [])];
    try {
      await runCLI(args);
    } catch {
      const url = `previewplusplus://open-group?id=${encodeURIComponent(group.id)}${newWindow ? "&newWindow=1" : ""}`;
      await open(url);
    }
    const label = group.workspace_name ? `${group.workspace_name} >> ${group.name}` : group.name;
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
      message: err && err.message ? err.message : String(err),
    });
  }
}

async function openPreviewApp() {
  try {
    await runCLI([]);
  } catch {
    await open("/Applications/Preview++.app");
  }
  await closeMainWindow();
}

function PreviewEmptyState({ dbExists }) {
  return jsx(List.EmptyView, {
    icon: Icon.Desktop,
    title: dbExists ? "No Matching Workspaces or Groups" : "Preview++ Database Not Found",
    description: dbExists
      ? "Create a workspace or group inside Preview++, or broaden your search filter."
      : "Launch Preview++ once to initialize workspaces and groups.",
    actions: jsx(ActionPanel, {
      children: jsx(Action, {
        title: "Open Preview++",
        icon: Icon.AppWindow,
        onAction: openPreviewApp,
      }),
    }),
  });
}

function WorkspaceGroupsDetailView({ workspace, groups, state }) {
  const [tabs, setTabs] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    loadWorkspaceTabs(workspace.id)
      .then(setTabs)
      .finally(() => setIsLoading(false));
  }, [workspace.id]);

  const wsGroups = groups.filter((g) => g.workspace_id === workspace.id);
  const wsColor = mapWorkspaceColor(workspace.color);
  const openAccessories = [
    { text: `${workspace.tab_count} ${workspace.tab_count === 1 ? "tab" : "tabs"}` },
  ];
  if (state.lastActiveWorkspaceID === workspace.id && !state.lastActiveGroupID) {
    openAccessories.push({ icon: { source: Icon.CheckCircle, tintColor: Color.Green }, tooltip: "Active" });
  }

  return jsxs(List, {
    isLoading,
    navigationTitle: workspace.name,
    searchBarPlaceholder: `Filter ${workspace.name}...`,
    children: [
      jsx(List.Section, {
        title: "Workspace",
        children: jsx(
          List.Item,
          {
            title: `Open "${workspace.name}"`,
            subtitle: shortenHomePath(workspace.root_path),
            icon: { source: Icon.Folder, tintColor: wsColor },
            accessories: openAccessories,
            actions: jsxs(ActionPanel, {
              children: [
                jsx(Action, {
                  title: "Open Workspace",
                  icon: Icon.ArrowRight,
                  onAction: () => openWorkspaceInPreview(workspace),
                }),
                jsx(Action, {
                  title: "Open in New Window",
                  icon: Icon.AppWindow,
                  shortcut: { modifiers: ["cmd"], key: "return" },
                  onAction: () => openWorkspaceInPreview(workspace, true),
                }),
                workspace.root_path ? jsx(Action.ShowInFinder, { path: workspace.root_path }) : null,
              ],
            }),
          },
          `open-${workspace.id}`
        ),
      }),
      wsGroups.length > 0
        ? jsx(List.Section, {
            title: `Groups in ${workspace.name}`,
            subtitle: `${wsGroups.length}`,
            children: wsGroups.map((g) =>
              jsx(GroupListItem, { group: g, state, workspaces: state.workspaces, showParentPrefix: false }, g.id)
            ),
          })
        : null,
      tabs.length > 0
        ? jsx(List.Section, {
            title: "Saved Open Tabs",
            subtitle: `${tabs.length}`,
            children: tabs.map((t) =>
              jsx(
                List.Item,
                {
                  title: t.title,
                  subtitle: shortenHomePath(t.file_path),
                  icon: { source: Icon.Document, tintColor: wsColor },
                  actions: jsxs(ActionPanel, {
                    children: [
                      jsx(Action, {
                        title: "Open Workspace",
                        icon: Icon.ArrowRight,
                        onAction: () => openWorkspaceInPreview(workspace),
                      }),
                      jsx(Action.ShowInFinder, { path: t.file_path }),
                      jsx(Action.CopyToClipboard, { title: "Copy File Path", content: t.file_path }),
                    ],
                  }),
                },
                t.file_path
              )
            ),
          })
        : null,
    ],
  });
}

function WorkspaceListItem({ workspace, groups, state, onReload }) {
  const wsGroups = groups.filter((g) => g.workspace_id === workspace.id);
  const wsColor = mapWorkspaceColor(workspace.color);
  const isActive = state.lastActiveWorkspaceID === workspace.id && !state.lastActiveGroupID;
  const accessories = [];
  if (wsGroups.length > 0) {
    accessories.push({
      tag: { value: `${wsGroups.length} ${wsGroups.length === 1 ? "group" : "groups"}`, color: wsColor },
    });
  }
  accessories.push({ text: `${workspace.tab_count} ${workspace.tab_count === 1 ? "tab" : "tabs"}` });
  if (isActive) {
    accessories.push({ icon: { source: Icon.CheckCircle, tintColor: Color.Green }, tooltip: "Last Active" });
  }

  return jsx(List.Item, {
    id: `ws-${workspace.id}`,
    title: workspace.name,
    subtitle: shortenHomePath(workspace.root_path),
    icon: { source: Icon.Folder, tintColor: wsColor },
    keywords: [workspace.name, workspace.color, "workspace", ...(workspace.root_path ? workspace.root_path.split("/") : [])],
    accessories,
    actions: jsxs(ActionPanel, {
      children: [
        jsxs(ActionPanel.Section, {
          children: [
            jsx(Action, {
              title: "Open Workspace",
              icon: Icon.ArrowRight,
              onAction: () => openWorkspaceInPreview(workspace),
            }),
            jsx(Action, {
              title: "Open in New Window",
              icon: Icon.AppWindow,
              shortcut: { modifiers: ["cmd"], key: "return" },
              onAction: () => openWorkspaceInPreview(workspace, true),
            }),
            jsx(Action.Push, {
              title: wsGroups.length > 0 ? "Browse Groups & Tabs" : "Inspect Workspace Tabs",
              icon: Icon.Layers,
              target: jsx(WorkspaceGroupsDetailView, { workspace, groups, state }),
            }),
          ],
        }),
        jsxs(ActionPanel.Section, {
          children: [
            workspace.root_path ? jsx(Action.ShowInFinder, { path: workspace.root_path }) : null,
            workspace.root_path
              ? jsx(Action.CopyToClipboard, {
                  title: "Copy Folder Path",
                  content: workspace.root_path,
                  shortcut: { modifiers: ["cmd", "shift"], key: "c" },
                })
              : null,
            jsx(Action.CopyToClipboard, { title: "Copy Workspace Id", content: workspace.id }),
            onReload
              ? jsx(Action, {
                  title: "Refresh",
                  icon: Icon.ArrowClockwise,
                  shortcut: { modifiers: ["cmd"], key: "r" },
                  onAction: onReload,
                })
              : null,
          ],
        }),
      ],
    }),
  });
}

function GroupListItem({ group, state, workspaces, showParentPrefix = true, onReload }) {
  const groupColor = mapWorkspaceColor(group.color);
  const isActive = state.lastActiveGroupID === group.id;
  const parentWorkspace = group.workspace_id ? workspaces.find((w) => w.id === group.workspace_id) : null;
  const displayTitle = showParentPrefix && group.workspace_name ? `${group.workspace_name} >> ${group.name}` : group.name;
  const subtitle = group.workspace_name ? shortenHomePath(group.workspace_root_path) : "Independent Group";

  const accessories = [
    {
      tag: {
        value: group.workspace_name ? group.workspace_name : "Independent",
        color: group.workspace_name ? groupColor : Color.Orange,
      },
    },
    { text: `${group.file_count} ${group.file_count === 1 ? "file" : "files"}` },
  ];
  if (isActive) {
    accessories.push({ icon: { source: Icon.CheckCircle, tintColor: Color.Green }, tooltip: "Last Active" });
  }

  return jsx(List.Item, {
    id: `grp-${group.id}`,
    title: displayTitle,
    subtitle,
    icon: { source: Icon.Layers, tintColor: groupColor },
    keywords: [group.name, group.workspace_name || "independent", group.color, "group"],
    accessories,
    actions: jsxs(ActionPanel, {
      children: [
        jsxs(ActionPanel.Section, {
          children: [
            jsx(Action, {
              title: "Open Group",
              icon: Icon.ArrowRight,
              onAction: () => openGroupInPreview(group),
            }),
            jsx(Action, {
              title: "Open in New Window",
              icon: Icon.AppWindow,
              shortcut: { modifiers: ["cmd"], key: "return" },
              onAction: () => openGroupInPreview(group, true),
            }),
            parentWorkspace
              ? jsx(Action, {
                  title: `Open Parent Workspace (${parentWorkspace.name})`,
                  icon: Icon.Folder,
                  shortcut: { modifiers: ["cmd"], key: "o" },
                  onAction: () => openWorkspaceInPreview(parentWorkspace),
                })
              : null,
          ],
        }),
        jsxs(ActionPanel.Section, {
          children: [
            group.workspace_root_path ? jsx(Action.ShowInFinder, { path: group.workspace_root_path }) : null,
            jsx(Action.CopyToClipboard, { title: "Copy Group Id", content: group.id }),
            onReload
              ? jsx(Action, {
                  title: "Refresh",
                  icon: Icon.ArrowClockwise,
                  shortcut: { modifiers: ["cmd"], key: "r" },
                  onAction: onReload,
                })
              : null,
          ],
        }),
      ],
    }),
  });
}

function usePreviewState() {
  const [state, setState] = useState({
    dbExists: true,
    workspaces: [],
    groups: [],
    lastActiveWorkspaceID: null,
    lastActiveGroupID: null,
  });
  const [isLoading, setIsLoading] = useState(true);

  const reload = useCallback(() => {
    setIsLoading(true);
    loadPreviewState()
      .then(setState)
      .catch((err) => {
        showToast({
          style: Toast.Style.Failure,
          title: "Failed to Load Preview++ Data",
          message: err && err.message ? err.message : String(err),
        });
      })
      .finally(() => setIsLoading(false));
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  return { state, isLoading, reload };
}
'''

OPEN_WORKSPACE_JS = COMMON_JS + r'''
function OpenWorkspaceCommand() {
  const { state, isLoading, reload } = usePreviewState();
  return jsx(List, {
    isLoading,
    searchBarPlaceholder: "Search Preview++ workspaces...",
    children:
      state.workspaces.length === 0 && !isLoading
        ? jsx(PreviewEmptyState, { dbExists: state.dbExists })
        : jsx(List.Section, {
            title: "Workspaces",
            subtitle: `${state.workspaces.length}`,
            children: state.workspaces.map((ws) =>
              jsx(WorkspaceListItem, { workspace: ws, groups: state.groups, state, onReload: reload }, ws.id)
            ),
          }),
  });
}

exports.default = OpenWorkspaceCommand;
'''

OPEN_GROUP_JS = COMMON_JS + r'''
function OpenGroupCommand() {
  const { state, isLoading, reload } = usePreviewState();
  const [filter, setFilter] = useState("all");

  const workspaceGroups = state.groups.filter((g) => Boolean(g.workspace_id));
  const independentGroups = state.groups.filter((g) => !g.workspace_id);
  const showWS = filter === "all" || filter === "workspace";
  const showInd = filter === "all" || filter === "independent";
  const hasVisibleItems = (showWS && workspaceGroups.length > 0) || (showInd && independentGroups.length > 0);

  return jsx(List, {
    isLoading,
    searchBarPlaceholder: "Search Preview++ groups...",
    searchBarAccessory: jsxs(List.Dropdown, {
      tooltip: "Filter Groups",
      value: filter,
      onChange: setFilter,
      children: [
        jsx(List.Dropdown.Item, { title: "All Groups", value: "all" }),
        jsx(List.Dropdown.Item, { title: "Workspace Groups", value: "workspace" }),
        jsx(List.Dropdown.Item, { title: "Independent Groups", value: "independent" }),
      ],
    }),
    children:
      !hasVisibleItems && !isLoading
        ? jsx(PreviewEmptyState, { dbExists: state.dbExists })
        : jsxs(Fragment, {
            children: [
              showWS && workspaceGroups.length > 0
                ? jsx(List.Section, {
                    title: "Workspace Groups",
                    subtitle: `${workspaceGroups.length}`,
                    children: workspaceGroups.map((g) =>
                      jsx(GroupListItem, { group: g, state, workspaces: state.workspaces, onReload: reload }, g.id)
                    ),
                  })
                : null,
              showInd && independentGroups.length > 0
                ? jsx(List.Section, {
                    title: "Independent Groups",
                    subtitle: `${independentGroups.length}`,
                    children: independentGroups.map((g) =>
                      jsx(
                        GroupListItem,
                        { group: g, state, workspaces: state.workspaces, showParentPrefix: false, onReload: reload },
                        g.id
                      )
                    ),
                  })
                : null,
            ],
          }),
  });
}

exports.default = OpenGroupCommand;
'''

OPEN_WORKSPACE_OR_GROUP_JS = COMMON_JS + r'''
function OpenWorkspaceOrGroupCommand() {
  const { state, isLoading, reload } = usePreviewState();
  const [filter, setFilter] = useState("all");

  const showWorkspaces = filter === "all" || filter === "workspaces";
  const showGroups = filter === "all" || filter === "groups";
  const hasVisibleItems =
    (showWorkspaces && state.workspaces.length > 0) || (showGroups && state.groups.length > 0);

  return jsx(List, {
    isLoading,
    searchBarPlaceholder: "Search Preview++ workspaces and groups...",
    searchBarAccessory: jsxs(List.Dropdown, {
      tooltip: "Filter Type",
      value: filter,
      onChange: setFilter,
      children: [
        jsx(List.Dropdown.Item, { title: "Workspaces & Groups", value: "all" }),
        jsx(List.Dropdown.Item, { title: "Workspaces Only", value: "workspaces" }),
        jsx(List.Dropdown.Item, { title: "Groups Only", value: "groups" }),
      ],
    }),
    children:
      !hasVisibleItems && !isLoading
        ? jsx(PreviewEmptyState, { dbExists: state.dbExists })
        : jsxs(Fragment, {
            children: [
              showWorkspaces && state.workspaces.length > 0
                ? jsx(List.Section, {
                    title: "Workspaces",
                    subtitle: `${state.workspaces.length}`,
                    children: state.workspaces.map((ws) =>
                      jsx(WorkspaceListItem, { workspace: ws, groups: state.groups, state, onReload: reload }, ws.id)
                    ),
                  })
                : null,
              showGroups && state.groups.length > 0
                ? jsx(List.Section, {
                    title: "Groups",
                    subtitle: `${state.groups.length}`,
                    children: state.groups.map((g) =>
                      jsx(GroupListItem, { group: g, state, workspaces: state.workspaces, onReload: reload }, g.id)
                    ),
                  })
                : null,
            ],
          }),
  });
}

exports.default = OpenWorkspaceOrGroupCommand;
'''

BUNDLES = {
    "open-workspace.js": OPEN_WORKSPACE_JS,
    "open-group.js": OPEN_GROUP_JS,
    "open-workspace-or-group.js": OPEN_WORKSPACE_OR_GROUP_JS,
}

# Write bundles to tinycast-dist/, dist/ (Ray build output), and repo root
# (Tinycast's "Install from Folder" checks <selected-folder>/<command>.js directly).
for target_dir in (TINYCAST_DIST, RAY_DIST, ROOT):
    for filename, contents in BUNDLES.items():
        (target_dir / filename).write_text(contents, encoding="utf-8")

shutil.copy2(ROOT / "package.json", RAY_DIST / "package.json")
ray_assets = RAY_DIST / "assets"
if ray_assets.exists():
    shutil.rmtree(ray_assets)
shutil.copytree(ROOT / "assets", ray_assets)

print("Built command bundles in tinycast-dist/, dist/, and extension root successfully.")
