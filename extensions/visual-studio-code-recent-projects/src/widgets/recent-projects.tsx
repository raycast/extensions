import { Action, ActionPanel, Application, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { usePromise } from "@raycast/utils";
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
  isFileEntry,
  isFolderEntry,
  isRemoteEntry,
  isRemoteWorkspaceEntry,
  isWin,
  isWorkspaceEntry,
  uppercaseWindowsDriveLetter,
} from "../lib/utils";
import { getEditorApplication, openUrlInEditor } from "../utils/editor";

// A card shows at most 12 items.
const MAX_ITEMS = 12;

type WidgetProject = {
  id: string;
  title: string;
  subtitle?: string;
  icon: Widget.List.Item.Props["icon"];
  pinned: boolean;
  /** Local path, used to reveal the project and copy its path. Undefined for remote projects. */
  path?: string;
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
      open: () => {
        if (isWin) {
          openRemoteProjectInWindows(uri, isRemoteWorkspaceEntry(entry), !closeOtherWindows);
        } else {
          return openUrlInEditor(getRemoteProjectUrl(uri, !closeOtherWindows), build);
        }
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
    title: decodeURIComponent(basename(localUri)),
    subtitle: dirname(tildify(path)),
    icon: { fileIcon: path },
    pinned,
    path,
    open: (editorApp) => openLocalProject(localUri, editorApp, closeOtherWindows),
  };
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
  const { data, isLoading, error, revalidate } = usePromise(loadProjects);
  const { data: editorApp } = usePromise(() => getEditorApplication(build));

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action title="Search Recent Projects" icon={Icon.MagnifyingGlass} onAction={openRecentProjects} />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "Couldn't Load Recent Projects" : "No Recent Projects"}
        subtitle={error ? `Check that ${build} is installed and its Build preference is correct` : undefined}
      />
      {data?.map((project) => (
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
                  onAction={() => project.open(editorApp)}
                />
                {project.path && <OpenInShell path={project.path} />}
              </ActionPanel.Section>
              {project.path && (
                <ActionPanel.Section>
                  <Action.CopyToClipboard title="Copy Path" content={tildify(project.path)} />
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
