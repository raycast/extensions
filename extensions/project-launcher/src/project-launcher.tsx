import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  List,
  Toast,
  confirmAlert,
  getPreferenceValues,
  openExtensionPreferences,
  showToast,
  type Application,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useCallback, useEffect, useMemo, useState } from "react";
import { openProjectInEditor, openProjectInEditorAndTerminal } from "./actions/open-editor";
import { openProjectInTerminal } from "./actions/open-terminal";
import { revealProjectInFinder } from "./actions/reveal-finder";
import { discoverProjects } from "./core/discovery";
import type { Project } from "./core/project";
import { applyUsage, rankProjects } from "./core/ranking";
import { setProjectPinned, type UsageStore } from "./core/usage";
import { SOURCE_COLORS, SOURCE_ICONS, SOURCE_LABELS, SOURCES, sourceById } from "./sources";
import type { RemoveOutcome, SourceDefinition } from "./sources/types";
import { enabledSources, hasEnabledSource, scanDirectories } from "./lib/preferences";
import { Shortcut } from "./lib/shortcuts";

const EMPTY_USAGE: UsageStore = { records: {} };

const IS_WINDOWS = process.platform === "win32";

/**
 * Rows handed to the native list per page. Raycast builds one native row per
 * `List.Item` and that cost is per item — measured at ~4ms each, so 906 rows
 * took 2-3s to appear while 411 appeared instantly. The list is therefore paged
 * (`List`'s own `pagination`): the first page paints fast and the next one is
 * added when the user scrolls to the end. Ranking still runs over every
 * project, so typing searches the whole index, never just the loaded page.
 */
const MAX_BROWSE_ROWS = 100;

export default function ProjectLauncher() {
  const preferences = getPreferenceValues<Preferences>();

  const { data, isLoading, revalidate, error } = usePromise(async () => {
    const current = getPreferenceValues<Preferences>();
    if (!hasEnabledSource(current)) {
      return undefined;
    }

    return discoverProjects({
      sources: enabledSources(current),
      scanDirectories: scanDirectories(current),
    });
  }, []);

  const [usage, setUsage] = useState<UsageStore>(EMPTY_USAGE);
  const [query, setQuery] = useState("");
  // Grows by one page each time the user scrolls to the bottom of the list.
  const [browseLimit, setBrowseLimit] = useState(MAX_BROWSE_ROWS);

  useEffect(() => {
    if (data) {
      setUsage(data.usage);
    }
  }, [data]);

  // A source that fails only removes its projects from the list. When another
  // source still returns results the empty state never renders, so the warning
  // has to be raised on its own or it is lost. Warnings are not only failures —
  // a scan that hit its entry cap reports one too — so the title stays neutral.
  const warnings = data?.warnings;
  useEffect(() => {
    if (!warnings || warnings.length === 0) {
      return;
    }

    void showToast({
      style: Toast.Style.Failure,
      title: warnings.length === 1 ? "One source reported a problem" : `${warnings.length} sources reported problems`,
      message: warnings.slice(0, 3).join("\n"),
    });
  }, [warnings]);

  const baseProjects = useMemo(() => (data ? applyUsage(data.projects, usage) : []), [data, usage]);
  const projects = useMemo(() => rankProjects(baseProjects, query, usage), [baseProjects, query, usage]);

  const pinnedProjects = projects.filter((project) => project.pinnedAt !== undefined);
  const recentProjects = projects.filter((project) => project.pinnedAt === undefined);
  // A query states an intent and usually matches few rows, so only the idle
  // browse view is paged — the full index stays searchable.
  const visibleProjects = query ? recentProjects : recentProjects.slice(0, browseLimit);
  const hasMore = query === "" && browseLimit < recentProjects.length;
  const loadMore = useCallback(() => setBrowseLimit((current) => current + MAX_BROWSE_ROWS), []);
  // Stable identity: a fresh pagination object on every render would make
  // Raycast re-register the scroll handler on each commit.
  const pagination = useMemo(
    () => (query === "" ? { pageSize: MAX_BROWSE_ROWS, hasMore, onLoadMore: loadMore } : undefined),
    [query, hasMore, loadMore],
  );
  const sourcesEnabled = hasEnabledSource(preferences);
  const directories = scanDirectories(preferences);

  // First run: nothing is switched on yet, so list every setting instead of an
  // empty screen. Raycast's own setup screen only covers required preferences,
  // which is why this page exists.
  if (!sourcesEnabled && directories.length === 0) {
    return <SetupGuide preferences={preferences} />;
  }

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      throttle
      pagination={pagination}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search projects by name or path"
    >
      {pinnedProjects.length > 0 && (
        <List.Section title="Pinned">
          {pinnedProjects.map((project) => (
            <ProjectItem
              key={project.id}
              project={project}
              preferences={preferences}
              onUsageChange={setUsage}
              onRefresh={revalidate}
            />
          ))}
        </List.Section>
      )}

      <List.Section title="Projects" subtitle={query ? undefined : sectionSubtitle(recentProjects.length, hasMore)}>
        {visibleProjects.map((project) => (
          <ProjectItem
            key={project.id}
            project={project}
            preferences={preferences}
            onUsageChange={setUsage}
            onRefresh={revalidate}
          />
        ))}
      </List.Section>

      <List.EmptyView
        icon={error ? Icon.Warning : sourcesEnabled ? Icon.MagnifyingGlass : Icon.CheckCircle}
        title={emptyTitle({ sourcesEnabled, error, query, warnings: data?.warnings })}
        description={error ? error.message : emptyDescription({ sourcesEnabled, query, warnings: data?.warnings })}
        actions={
          <ActionPanel>
            {error !== undefined && (
              <Action title="Retry" icon={Icon.ArrowClockwise} shortcut={Shortcut.Refresh} onAction={revalidate} />
            )}
            <Action title="Configure Sources" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      />
    </List>
  );
}

/**
 * First-run page. Raycast's built-in setup screen only lists required
 * preferences, so every option — sources, directories, applications — is shown
 * here with its current value. Raycast exposes no API to write preferences from
 * a command, so each row opens the extension settings.
 */
function SetupGuide({ preferences }: { preferences: Preferences }) {
  const enabled = new Set(enabledSources(preferences));
  const directories = scanDirectories(preferences);

  const openSettings = (title: string) => (
    <ActionPanel>
      <Action title={title} icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel>
  );

  return (
    <List filtering={false} searchBarPlaceholder="Every option lives in the extension settings — press ↵ on a row">
      <List.Section title="Sources" subtitle="Turn on at least one, or add a directory below">
        {SOURCES.map((source) => {
          const isOn = enabled.has(source.id);
          return (
            <List.Item
              key={source.id}
              title={SOURCE_LABELS[source.id]}
              subtitle={isOn ? subtitleForEnabledSource(source.id) : "Off"}
              icon={SOURCE_ICONS[source.id] ?? Icon.Folder}
              accessories={[{ tag: { value: isOn ? "On" : "Off", color: isOn ? Color.Green : Color.SecondaryText } }]}
              actions={openSettings(`Configure ${SOURCE_LABELS[source.id]}`)}
            />
          );
        })}
      </List.Section>

      <List.Section title="Directories">
        <List.Item
          title="Directories to Scan"
          subtitle={directories.length > 0 ? directories.join(", ") : "Not set"}
          icon={Icon.Folder}
          accessories={[
            {
              tag: {
                value: directories.length > 0 ? `${directories.length}` : "Off",
                color: directories.length > 0 ? Color.Green : Color.SecondaryText,
              },
            },
          ]}
          actions={openSettings("Configure Directories")}
        />
      </List.Section>

      <List.Section title="Applications">
        <List.Item
          title="Default Editor"
          subtitle={preferences.defaultEditor?.name ?? "Not set"}
          icon={Icon.AppWindow}
          actions={openSettings("Choose Default Editor")}
        />
        <List.Item
          title="Alternate Editor"
          subtitle={preferences.alternateEditor?.name ?? "Not set"}
          icon={Icon.AppWindow}
          actions={openSettings("Choose Alternate Editor")}
        />
        <List.Item
          title="Terminal"
          subtitle={preferences.terminalApp?.name ?? "Not set"}
          icon={Icon.Terminal}
          actions={openSettings("Choose Terminal")}
        />
      </List.Section>
    </List>
  );
}

function subtitleForEnabledSource(id: (typeof SOURCES)[number]["id"]): string {
  return id === "filesystem" ? "Indexing the configured directories" : "Reading recent projects";
}

interface ProjectItemProps {
  project: Project;
  preferences: Preferences;
  onUsageChange: (usage: UsageStore) => void;
  onRefresh: () => void;
}

function ProjectItem({ project, preferences, onUsageChange, onRefresh }: ProjectItemProps) {
  const editor = preferences.defaultEditor;
  const alternateEditor = preferences.alternateEditor;
  const terminal = preferences.terminalApp;
  const isPinned = project.pinnedAt !== undefined;

  // Only sources that can write their history offer a removal; scan results
  // and backup-derived entries have nothing to delete.
  const removableSources = project.sources
    .map((source) => sourceById(source))
    .filter((source): source is SourceDefinition => source !== undefined && source.remove !== undefined);

  const run = async (action: () => Promise<UsageStore | undefined>) => {
    const next = await action();
    if (next) {
      onUsageChange(next);
    }
  };

  const togglePin = async () => {
    let next: UsageStore;
    try {
      next = await setProjectPinned(project.id, !isPinned);
    } catch (error) {
      // The change never reached the disk, so confirming it would be a lie.
      await showFailureToast(error, { title: isPinned ? "Could not unpin project" : "Could not pin project" });
      return;
    }

    onUsageChange(next);
    await showToast({ title: isPinned ? "Unpinned project" : "Pinned project" });
  };

  const removeFromSource = async (source: SourceDefinition) => {
    // Edits another application's history and offers no undo: ask first.
    const confirmed = await confirmAlert({
      title: `Remove from ${source.label}?`,
      message: `${project.name} is deleted from the recent list ${source.label} keeps. This cannot be undone.`,
      primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) {
      return;
    }

    let outcome: RemoveOutcome | undefined;
    try {
      outcome = await source.remove?.(project);
    } catch (error) {
      // A locked database or a read-only file: report it instead of crashing.
      await showFailureToast(error, { title: `Failed to remove from ${source.label}` });
      return;
    }

    if (outcome === "removed") {
      // The row survives while another source still knows the project: say so
      // instead of letting the user think the removal failed.
      const others = project.sources.filter((id) => id !== source.id).map((id) => SOURCE_LABELS[id]);
      await showToast({
        style: Toast.Style.Success,
        title: `Removed from ${source.label}`,
        message:
          others.length > 0 ? `Still listed by ${others.join(", ")}.` : "Restart the editor to sync its own list.",
      });
      onRefresh();
      return;
    }

    await showToast({
      style: Toast.Style.Failure,
      title: outcome === "unsupported" ? `Cannot remove from ${source.label}` : `Not listed in ${source.label}`,
      message:
        outcome === "unsupported"
          ? "This entry comes from the editor's backup state, not its recent list."
          : "The editor no longer lists this project.",
    });
  };

  const removeFromAll = async () => {
    const labels = removableSources.map((source) => source.label);

    // One confirmation for the whole batch: asking once per source would turn a
    // single intent into a chain of dialogs.
    const confirmed = await confirmAlert({
      title: "Remove from All Editors?",
      message: `${project.name} is deleted from ${
        labels.length > 1 ? "the recent lists of " : "the recent list of "
      }${joinLabels(labels)}. This cannot be undone.`,
      primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) {
      return;
    }

    // Sequential on purpose: builds of the same editor can share one state
    // database, so parallel writes would only contend for the same lock.
    const removed: string[] = [];
    const failed: string[] = [];

    for (const source of removableSources) {
      try {
        const outcome = await source.remove?.(project);
        (outcome === "removed" ? removed : failed).push(source.label);
      } catch {
        // A locked database or a read-only file affects that source only.
        failed.push(source.label);
      }
    }

    if (removed.length === 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could Not Remove from Any Editor",
        message: `${joinLabels(failed)} no longer list this project, or their history is read-only.`,
      });
      return;
    }

    // Sources that cannot write their history keep the row alive: name them so
    // the removal does not look like it silently failed.
    const stillListed = project.sources
      .filter((id) => !removableSources.some((source) => source.id === id))
      .map((id) => SOURCE_LABELS[id]);

    if (failed.length > 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: `Removed from ${removed.length} of ${labels.length} Editors`,
        message: `${joinLabels(failed)} could not be edited.`,
      });
    } else {
      const syncHint =
        removed.length > 1
          ? "Restart the editors to sync their own lists."
          : "Restart the editor to sync its own list.";

      await showToast({
        style: Toast.Style.Success,
        title: `Removed from ${joinLabels(removed)}`,
        message: stillListed.length > 0 ? `Still listed by ${joinLabels(stillListed)}. ${syncHint}` : syncHint,
      });
    }

    onRefresh();
  };

  // The editor's own app icon; a coloured tag when the app is not installed.
  const accessories: List.Item.Accessory[] = [];

  // A folder deleted outside the editor stays in its history: badge the row so
  // the grey icon is explained instead of looking like a rendering bug.
  if (project.missing) {
    accessories.push({
      tag: { value: "Missing", color: Color.Red },
      tooltip: "The folder no longer exists on disk",
    });
  }

  accessories.push(
    ...project.sources.map((source) => {
      const tooltip = `Found in ${SOURCE_LABELS[source]}`;
      const icon = SOURCE_ICONS[source];

      return icon
        ? { icon, tooltip }
        : { tag: { value: SOURCE_LABELS[source], color: SOURCE_COLORS[source] }, tooltip };
    }),
  );

  if (project.remote) {
    accessories.push({ tag: { value: "Remote", color: Color.Purple }, tooltip: "Opened over SSH, WSL or a container" });
  }

  if (project.technology) {
    accessories.push({ text: project.technology, tooltip: "Detected stack" });
  }

  if (project.lastOpenedAt) {
    accessories.push({
      text: formatRelativeTime(project.lastOpenedAt),
      tooltip: "Last opened with Project Launcher",
    });
  }

  if (project.frequency > 1) {
    accessories.push({ text: `${project.frequency}×`, tooltip: "Times opened with Project Launcher" });
  }

  return (
    <List.Item
      id={project.id}
      title={project.name}
      subtitle={project.displayPath}
      icon={projectIcon(project)}
      keywords={project.path.split(/[\\/]/).filter(Boolean)}
      accessories={accessories}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action
              title={`Open in ${appName(editor, "Editor")}`}
              icon={editor ? { fileIcon: editor.path } : Icon.AppWindow}
              shortcut={Shortcut.OpenInEditor}
              onAction={() => run(() => openProjectInEditor(project, editor))}
            />
            {alternateEditor && (
              <Action
                title={`Open in ${alternateEditor.name}`}
                icon={{ fileIcon: alternateEditor.path }}
                shortcut={Shortcut.OpenInAlternateEditor}
                onAction={() => run(() => openProjectInEditor(project, alternateEditor))}
              />
            )}
            {!project.remote && (
              <Action
                title={`Open in ${appName(terminal, "Terminal")}`}
                icon={terminal ? { fileIcon: terminal.path } : Icon.Terminal}
                shortcut={Shortcut.OpenInTerminal}
                onAction={() => run(() => openProjectInTerminal(project, terminal))}
              />
            )}
            {!project.remote && (
              <Action
                title={`Open in ${appName(editor, "Editor")} and ${appName(terminal, "Terminal")}`}
                icon={Icon.AppWindowSidebarLeft}
                shortcut={Shortcut.OpenInEditorAndTerminal}
                onAction={() => run(() => openProjectInEditorAndTerminal(project, editor, terminal))}
              />
            )}
          </ActionPanel.Section>

          <ActionPanel.Section>
            {!project.remote && (
              <Action
                title={`Show in ${IS_WINDOWS ? "File Explorer" : "Finder"}`}
                icon={IS_WINDOWS ? Icon.Folder : Icon.Finder}
                shortcut={Shortcut.RevealInFileManager}
                onAction={() => revealProjectInFinder(project)}
              />
            )}
            {!project.remote && <Action.OpenWith path={project.path} shortcut={Shortcut.OpenWith} />}
            <Action.CopyToClipboard title="Copy Path" content={project.path} shortcut={Shortcut.CopyPath} />
            {project.remote && (
              <Action.CopyToClipboard
                title="Copy Remote URI"
                content={project.remote.uri}
                shortcut={Shortcut.CopyRemoteUri}
              />
            )}
            <Action.CopyToClipboard title="Copy Name" content={project.name} shortcut={Shortcut.CopyName} />
          </ActionPanel.Section>

          <ActionPanel.Section>
            <Action
              title={isPinned ? "Unpin Project" : "Pin Project"}
              icon={isPinned ? Icon.PinDisabled : Icon.Pin}
              shortcut={Shortcut.Pin}
              onAction={togglePin}
            />
            <Action title="Refresh" icon={Icon.ArrowClockwise} shortcut={Shortcut.Refresh} onAction={onRefresh} />
            <Action title="Configure Sources" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel.Section>

          {removableSources.length > 0 && (
            // One key, one list. A project known by several editors has several
            // histories to edit, so the choice is made in a submenu instead of
            // binding a shortcut per source — ⌘⌫ always opens the same list and
            // the source is picked explicitly before anything is written.
            // Children name the editor only: the submenu title already says what
            // is being removed, and repeating it in every row only pushes the
            // part that differs out of view.
            <ActionPanel.Submenu title="Remove from Recent Projects" icon={Icon.Trash} shortcut={Shortcut.Remove}>
              {removableSources.map((source) => (
                <Action
                  key={source.id}
                  title={source.label}
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  onAction={() => removeFromSource(source)}
                />
              ))}
              {/* Always offered, even with one source: the menu stays the same
                  shape however many editors happen to know the project. The
                  empty section separates it without repeating the label. */}
              <ActionPanel.Section>
                <Action
                  title="All Editors"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  onAction={removeFromAll}
                />
              </ActionPanel.Section>
            </ActionPanel.Submenu>
          )}
        </ActionPanel>
      }
    />
  );
}

function appName(application: Application | undefined, fallback: string): string {
  return application?.name ?? fallback;
}

/** `A`, `A and B`, `A, B and C` — reads as a sentence inside toasts and alerts. */
function joinLabels(labels: string[]): string {
  if (labels.length <= 1) {
    return labels[0] ?? "";
  }

  return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

/** Says how many rows are held back, so the cap never looks like a missing project. */
function sectionSubtitle(total: number, hasMore: boolean): string {
  return hasMore ? `${total} projects · scroll for more` : `${total} projects`;
}

function projectIcon(project: Project) {
  if (project.remote) {
    return Icon.Globe;
  }

  // A file icon would resolve the path and fail with ENOENT once the folder is
  // gone, so missing projects get a dimmed stock icon instead.
  if (project.missing) {
    const source = project.kind === "workspace" ? Icon.Code : project.kind === "file" ? Icon.Document : Icon.Folder;
    return { source, tintColor: Color.SecondaryText };
  }

  return project.kind === "workspace" ? Icon.Code : { fileIcon: project.path };
}

function emptyTitle({
  sourcesEnabled,
  error,
  query,
  warnings,
}: {
  sourcesEnabled: boolean;
  error?: Error;
  query: string;
  warnings?: string[];
}): string {
  if (!sourcesEnabled) {
    return "No Data Sources Enabled";
  }
  if (error) {
    return "Failed to Load Projects";
  }
  if (warnings && warnings.length > 0) {
    return "Nothing Found";
  }
  return query ? "No Matching Project" : "No Projects Found";
}

function emptyDescription({
  sourcesEnabled,
  query,
  warnings,
}: {
  sourcesEnabled: boolean;
  query: string;
  warnings?: string[];
}): string {
  if (!sourcesEnabled) {
    return "Enable VS Code, Cursor, Windsurf, VSCodium or a scan directory in the extension preferences.";
  }
  if (warnings && warnings.length > 0) {
    return warnings.slice(0, 3).join("\n");
  }
  return query
    ? "Try a different name or part of the path."
    : "Open a project in your editor or add a directory to scan, then refresh.";
}

function formatRelativeTime(timestamp: number): string {
  const elapsed = Date.now() - timestamp;
  const minutes = Math.floor(elapsed / 60_000);

  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;

  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;

  return `${Math.floor(months / 12)}y ago`;
}
