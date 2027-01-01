import {
  Action,
  ActionPanel,
  Application,
  Icon,
  LaunchType,
  Toast,
  Widget,
  launchCommand,
  showToast,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useCallback, useEffect, useState } from "react";
import { basename, dirname } from "path";
import tildify from "tildify";
import { fileURLToPath } from "url";
import { OpenInShell } from "../lib/actions";
import { getRecentEntries } from "../lib/db";
import { getRemoteProjectUrl, openLocalProject, openRemoteProjectInWindows } from "../lib/open-project";
import { getPinnedEntries } from "../lib/pinned";
import { build, closeOtherWindows } from "../lib/preferences";
import { EntryLike } from "../lib/types";
import {
  filterUnpinnedEntries,
  getErrorMessage,
  isFileEntry,
  isFolderEntry,
  isMac,
  isRemoteEntry,
  isRemoteWorkspaceEntry,
  isWin,
  isWorkspaceEntry,
  uppercaseWindowsDriveLetter,
} from "../lib/utils";
import { getEditorApplication, openUrlInEditor } from "../utils/editor";

// A card shows at most 12 items.
const MAX_ITEMS = 12;
// How often the visible card reloads pinned and recent projects.
const VISIBLE_REFRESH_MS = 60_000;

type WidgetProject = {
  id: string;
  title: string;
  subtitle?: string;
  icon: Widget.List.Item.Props["icon"];
  pinned: boolean;
  /** Local path, used to reveal the project and copy its path. Undefined for remote projects. */
  path?: string;
  /** Whether opening the project needs the selected build's application. */
  needsEditorApp: boolean;
  open: (editorApp: Application | undefined) => Promise<unknown> | void;
};

async function loadProjects(): Promise<WidgetProject[]> {
  const pinnedEntries = getPinnedEntries();
  const recentEntries = await getRecentEntries();

  const entries: { entry: EntryLike; pinned: boolean }[] = [
    ...pinnedEntries.map((entry) => ({ entry, pinned: true })),
    ...recentEntries.filter(filterUnpinnedEntries(pinnedEntries)).map((entry) => ({ entry, pinned: false })),
  ];

  const projects: WidgetProject[] = [];
  const seen = new Set<string>();

  for (const { entry, pinned } of entries) {
    const project = toWidgetProject(entry, pinned);
    // Item ids must be unique on the card, and an entry can be listed more than once.
    if (!project || seen.has(project.id)) continue;
    seen.add(project.id);
    projects.push(project);
    if (projects.length === MAX_ITEMS) break;
  }

  return projects;
}

function toWidgetProject(entry: EntryLike, pinned: boolean): WidgetProject | undefined {
  if (isRemoteEntry(entry) || isRemoteWorkspaceEntry(entry)) {
    const uri = isRemoteEntry(entry) ? entry.folderUri : entry.workspace.configPath;
    const remote = getRemoteDisplay(uri, entry.label);

    return {
      id: uri,
      title: remote.title,
      subtitle: remote.subtitle,
      icon: Icon.Globe,
      pinned,
      needsEditorApp: false,
      open: () => {
        if (isMac) {
          return openUrlInEditor(getRemoteProjectUrl(uri, closeOtherWindows), build);
        }
        openRemoteProjectInWindows(uri, isRemoteWorkspaceEntry(entry), closeOtherWindows);
      },
    };
  }

  let uri: string | undefined;
  if (isWorkspaceEntry(entry)) {
    uri = entry.workspace.configPath;
  } else if (isFolderEntry(entry)) {
    uri = entry.folderUri;
  } else if (isFileEntry(entry)) {
    uri = entry.fileUri;
  }
  if (!uri) return undefined;

  const localUri = uri;
  const path = uppercaseWindowsDriveLetter(fileURLToPath(localUri));

  return {
    id: localUri,
    title: decodeBasename(localUri),
    subtitle: dirname(tildify(path)),
    icon: { fileIcon: path },
    pinned,
    path,
    needsEditorApp: isWin || isMac,
    open: (editorApp) => openLocalProject(localUri, editorApp, closeOtherWindows, isFileEntry(entry)),
  };
}

function decodeBasename(uri: string) {
  const name = basename(uri);
  try {
    return decodeURIComponent(name);
  } catch {
    // A literal "%" in a folder name isn't valid percent-encoding; show the name as stored.
    return name;
  }
}

function getRemoteDisplay(uri: string, label: string | undefined) {
  let title = basename(uri);
  let subtitle = label;

  try {
    const url = new URL(uri);
    const remotePath = decodeURIComponent(url.pathname);
    title = basename(remotePath) || title;
    const authority = decodeURIComponent(url.host);
    subtitle ??= formatRemoteAuthority(authority);
  } catch {
    // Keep the fallback title and subtitle.
  }

  return { title, subtitle };
}

function formatRemoteAuthority(remoteAuthority: string) {
  if (remoteAuthority.startsWith("wsl+")) {
    return `WSL: ${remoteAuthority.slice(4)}`;
  }
  if (remoteAuthority.startsWith("ssh-remote+")) {
    return `SSH: ${remoteAuthority.slice("ssh-remote+".length)}`;
  }
  return remoteAuthority;
}

function openRecentProjects() {
  return launchCommand({ name: "index", type: LaunchType.UserInitiated });
}

export default function RecentProjectsWidget() {
  const [state, setState] = useState<{ projects: WidgetProject[]; error?: string }>();
  const { data: editorApp, isLoading: isLoadingEditorApp } = usePromise(() => getEditorApplication(build));

  const refresh = useCallback(async () => {
    try {
      const projects = await loadProjects();
      setState({ projects });
    } catch (error) {
      // Keep showing the last projects if a later refresh fails; the empty state only shows when there are none.
      setState((previous) => ({ projects: previous?.projects ?? [], error: getErrorMessage(error) }));
    }
  }, []);

  useEffect(() => {
    refresh();
    // Widgets keep running while their card is visible, so poll for changes made in the editor.
    const timer = setInterval(refresh, VISIBLE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  const openProject = async (project: WidgetProject) => {
    // Without the application, `open` falls back to the system default app, so stop instead.
    if (project.needsEditorApp && !editorApp) {
      await showToast({
        style: Toast.Style.Failure,
        title: `Could Not Find ${build}`,
        message: `Make sure ${build} is installed`,
      });
      return;
    }

    try {
      await project.open(editorApp);
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: `Failed to Open in ${build}`,
        message: getErrorMessage(error),
      });
    }
  };

  return (
    <Widget.List
      // Wait for the editor lookup too, so a click on the first complete card opens the project in the selected build.
      isLoading={!state || isLoadingEditorApp}
      layout={Widget.List.Layout.Rows}
      actions={
        state?.error ? (
          <ActionPanel>
            <Action title="Retry" icon={Icon.ArrowClockwise} onAction={refresh} />
            <Action title="Search Recent Projects" icon={Icon.MagnifyingGlass} onAction={openRecentProjects} />
          </ActionPanel>
        ) : (
          <ActionPanel>
            <Action title="Search Recent Projects" icon={Icon.MagnifyingGlass} onAction={openRecentProjects} />
            <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
          </ActionPanel>
        )
      }
    >
      <Widget.EmptyState
        title={state?.error ? "Couldn't Load Recent Projects" : "No Recent Projects"}
        subtitle={state?.error ?? `Projects you open in ${build} appear here`}
      />
      {state?.projects.map((project) => (
        <Widget.List.Item
          key={project.id}
          id={project.id}
          title={project.title}
          subtitle={project.subtitle}
          icon={project.icon}
          accessories={project.pinned ? [{ icon: Icon.Pin, tooltip: "Pinned" }] : undefined}
          actions={
            <ActionPanel>
              <ActionPanel.Section>
                <Action
                  title={`Open in ${build}`}
                  icon={editorApp ? { fileIcon: editorApp.path } : "action-icon.png"}
                  onAction={() => openProject(project)}
                />
                {project.path && <OpenInShell path={project.path} />}
              </ActionPanel.Section>
              {project.path && (
                <ActionPanel.Section>
                  <Action.CopyToClipboard title="Copy Path" icon={Icon.Clipboard} content={tildify(project.path)} />
                </ActionPanel.Section>
              )}
              <ActionPanel.Section>
                <Action title="Search Recent Projects" icon={Icon.MagnifyingGlass} onAction={openRecentProjects} />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
