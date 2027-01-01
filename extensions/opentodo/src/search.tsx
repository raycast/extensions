import {
  Action,
  ActionPanel,
  Color,
  Detail,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
} from "@raycast/api";
import { useMemo, useState } from "react";
import { getExtensionPreferences } from "./api/instance";
import { OpenTodoErrorView } from "./components/OpenTodoErrorView";
import { TaskListItem } from "./components/TaskListItem";
import { WorkspaceSwitcherAction } from "./components/WorkspaceSwitcherAction";
import { useOpenTodoData } from "./hooks/useOpenTodoData";
import { useWorkspaceSelection } from "./hooks/useWorkspace";
import { useTaskLists } from "./hooks/useTaskLists";
import { scopePrefix } from "./lib/cache";
import { safeText } from "./lib/e2ee";
import { taskListKey } from "./lib/task-lists";
import { renderNoteMarkdownForPreview } from "./lib/notes";
import { shortcutLabels, getProjectIcon, resolveColor } from "./lib/ui";
import {
  getLabelWebUrl,
  getNoteWebUrl,
  getProjectWebUrl,
  getSavedViewWebUrl,
} from "./lib/urls";
import { ALL_WORKSPACES_ID, isWorkspaceFeatureEnabled } from "./lib/workspaces";

type SearchScope =
  "all" | "tasks" | "filter" | "notes" | "projects" | "labels" | "views";

export default function SearchCommand() {
  const prefs = getExtensionPreferences();
  const [scope, setScope] = useState<SearchScope>("all");
  const [query, setQuery] = useState("");
  const workspace = useWorkspaceSelection({ allowAll: true });
  const core = useOpenTodoData({ workspace: workspace.selection });
  const { data, isLoading, error, partitioner } = core;

  const workspaces = data?.workspaces ?? [];
  const wsState = workspace.resolve(workspaces);
  const selectedWsId = wsState.selectedId;
  const showWsBadge = selectedWsId === ALL_WORKSPACES_ID;

  const qLower = query.trim().toLowerCase();

  const request =
    scope === "filter" &&
    query.trim() &&
    data &&
    wsState.isLoaded &&
    selectedWsId
      ? {
          query: query.trim(),
          workspaceId: selectedWsId,
          liveSearchScope: scopePrefix(),
        }
      : undefined;
  const {
    views,
    isLoading: filterLoading,
    revalidate,
    optimisticMutate,
  } = useTaskLists(core, request ? [request] : []);
  const result = request && views?.[taskListKey(request)];
  const warnings = result?.warnings.map((w) => safeText(w)).join(" · ");

  const matchedTasks = useMemo(() => {
    if (!data || !partitioner) return [];
    if (scope === "filter" && query.trim()) return result?.tasks ?? [];
    if (scope !== "all" && scope !== "tasks" && scope !== "filter") return [];
    return partitioner
      .filterTasks(data.tasks, selectedWsId)
      .filter((t) => {
        if (t.deleted_at || t.completed_at) return false;
        if (!qLower) return true;
        return (
          safeText(t.title).toLowerCase().includes(qLower) ||
          safeText(t.description).toLowerCase().includes(qLower)
        );
      })
      .slice(0, scope === "all" ? 30 : 100);
  }, [data, partitioner, result, scope, query, qLower, selectedWsId]);

  const workspaceById = useMemo(
    () => new Map(workspaces.map((w) => [w.id, w])),
    [workspaces],
  );

  const matchedNotes = useMemo(() => {
    if (!data || !partitioner || (scope !== "all" && scope !== "notes"))
      return [];
    return partitioner
      .filterNotes(data.notes, selectedWsId)
      .filter((n) => {
        if (n.deleted_at) return false;
        const noteWsId = partitioner.getNoteWorkspaceId(n);
        if (!isWorkspaceFeatureEnabled(workspaceById.get(noteWsId), "notes")) {
          return false;
        }
        if (!qLower) return true;
        return (
          safeText(n.title).toLowerCase().includes(qLower) ||
          safeText(n.description).toLowerCase().includes(qLower)
        );
      })
      .slice(0, scope === "all" ? 15 : 80);
  }, [data, partitioner, scope, qLower, selectedWsId, workspaceById]);

  const matchedProjects = useMemo(() => {
    if (!data || !partitioner || (scope !== "all" && scope !== "projects"))
      return [];
    return partitioner
      .filterProjects(data.projects, selectedWsId)
      .filter(
        (p) =>
          !p.deleted_at &&
          (!qLower || safeText(p.name).toLowerCase().includes(qLower)),
      )
      .slice(0, 30);
  }, [data, partitioner, scope, qLower, selectedWsId]);

  const matchedLabels = useMemo(() => {
    if (!data || !partitioner || (scope !== "all" && scope !== "labels"))
      return [];
    return partitioner
      .filterLabels(data.labels, selectedWsId)
      .filter(
        (l) =>
          !l.deleted_at &&
          (!qLower || safeText(l.name).toLowerCase().includes(qLower)),
      )
      .slice(0, 30);
  }, [data, partitioner, scope, qLower, selectedWsId]);

  const matchedViews = useMemo(() => {
    if (!data || !partitioner || (scope !== "all" && scope !== "views"))
      return [];
    return partitioner
      .filterViews(data.views, selectedWsId)
      .filter(
        (v) =>
          !v.deleted_at &&
          (!qLower ||
            safeText(v.name).toLowerCase().includes(qLower) ||
            safeText(v.query).toLowerCase().includes(qLower)),
      )
      .slice(0, 30);
  }, [data, partitioner, scope, qLower, selectedWsId]);

  const failure = result?.error;
  const emptyFilter = result && !matchedTasks.length && !filterLoading;

  return (
    <List
      isLoading={!wsState.isLoaded || isLoading || filterLoading}
      throttle={scope === "filter"}
      filtering={false}
      onSearchTextChange={setQuery}
      searchBarPlaceholder={
        scope === "filter"
          ? "OpenTodo filter query (e.g. p1 & !blocked & energy: deep, overdue | @urgent)…"
          : `Search tasks, notes, projects, labels & saved views… (${shortcutLabels.switchWorkspace} switch workspace)`
      }
      searchBarAccessory={
        <List.Dropdown
          tooltip="Search Scope"
          value={scope}
          onChange={(v) => setScope(v as SearchScope)}
        >
          <List.Dropdown.Item
            title="Everything"
            value="all"
            icon={Icon.MagnifyingGlass}
          />
          <List.Dropdown.Item
            title="Tasks"
            value="tasks"
            icon={Icon.CheckCircle}
          />
          <List.Dropdown.Item
            title="Live Filter Query (OpenTodo Syntax)"
            value="filter"
            icon={Icon.Filter}
          />
          <List.Dropdown.Item
            title="Notes"
            value="notes"
            icon={Icon.Document}
          />
          <List.Dropdown.Item
            title="Projects"
            value="projects"
            icon={Icon.Folder}
          />
          <List.Dropdown.Item title="Labels" value="labels" icon={Icon.Tag} />
          <List.Dropdown.Item
            title="Saved Views"
            value="views"
            icon={Icon.AppWindowList}
          />
        </List.Dropdown>
      }
    >
      {error && !data ? (
        <OpenTodoErrorView
          error={error}
          title="Search unavailable"
          onRetry={revalidate}
        />
      ) : !wsState.isLoaded || !data ? null : failure || emptyFilter ? (
        <List.EmptyView
          icon={
            failure || warnings ? Icon.ExclamationMark : Icon.MagnifyingGlass
          }
          title={
            failure
              ? "Filter unavailable"
              : warnings
                ? "Check your filter"
                : "No matching tasks"
          }
          description={
            safeText(failure) ||
            warnings ||
            "Try a different filter or switch workspaces."
          }
          actions={
            <ActionPanel>
              <WorkspaceSwitcherAction
                workspaces={workspaces}
                selectedId={selectedWsId}
                allowAll
                onSelect={wsState.setActiveWorkspace}
              />
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                onAction={revalidate}
              />
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={openExtensionPreferences}
              />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {matchedTasks.length > 0 && data && partitioner && (
            <List.Section
              subtitle={warnings}
              title={
                scope === "filter"
                  ? `Filter Matches (${matchedTasks.length})`
                  : `Tasks (${matchedTasks.length})`
              }
            >
              {matchedTasks.map((task) => (
                <TaskListItem
                  key={task.id}
                  task={task}
                  allTasks={data.tasks}
                  workspaces={workspaces}
                  selectedWorkspaceId={selectedWsId}
                  showWorkspaceBadge={showWsBadge}
                  allowAllWorkspaces
                  projects={data.projects}
                  sections={data.sections}
                  labels={data.labels}
                  fields={data.fields}
                  runningEntry={data.runningEntry}
                  partitioner={partitioner}
                  onSelectWorkspace={wsState.setActiveWorkspace}
                  onRefresh={async () => {
                    await revalidate();
                  }}
                  optimisticMutate={optimisticMutate}
                />
              ))}
            </List.Section>
          )}

          {matchedNotes.length > 0 && (
            <List.Section title={`Notes (${matchedNotes.length})`}>
              {matchedNotes.map((note) => (
                <List.Item
                  key={note.id}
                  title={safeText(note.title, "Untitled Note")}
                  subtitle={note.day ?? undefined}
                  icon={{ source: Icon.Document, tintColor: Color.Blue }}
                  actions={
                    <ActionPanel>
                      <Action.Push
                        title="Preview Note"
                        icon={Icon.Sidebar}
                        target={
                          <Detail
                            navigationTitle={safeText(
                              note.title,
                              "Untitled Note",
                            )}
                            markdown={renderNoteMarkdownForPreview(note)}
                          />
                        }
                      />
                      <Action.OpenInBrowser
                        title="Open Note in OpenTodo Web"
                        url={getNoteWebUrl(prefs.serverUrl, note.id)}
                        shortcut={Keyboard.Shortcut.Common.Open}
                      />
                      <WorkspaceSwitcherAction
                        workspaces={workspaces}
                        selectedId={selectedWsId}
                        allowAll
                        onSelect={wsState.setActiveWorkspace}
                      />
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          )}

          {matchedProjects.length > 0 && (
            <List.Section title={`Projects (${matchedProjects.length})`}>
              {matchedProjects.map((project) => (
                <List.Item
                  key={project.id}
                  title={safeText(project.name)}
                  icon={getProjectIcon(project)}
                  accessories={
                    project.reusable
                      ? [{ tag: { value: "Reusable", color: Color.Green } }]
                      : undefined
                  }
                  actions={
                    <ActionPanel>
                      <Action.OpenInBrowser
                        title="Open Project in OpenTodo Web"
                        url={getProjectWebUrl(prefs.serverUrl, project.id)}
                      />
                      <WorkspaceSwitcherAction
                        workspaces={workspaces}
                        selectedId={selectedWsId}
                        allowAll
                        onSelect={wsState.setActiveWorkspace}
                      />
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          )}

          {matchedLabels.length > 0 && (
            <List.Section title={`Labels (${matchedLabels.length})`}>
              {matchedLabels.map((label) => (
                <List.Item
                  key={label.id}
                  title={`@${safeText(label.name)}`}
                  icon={{
                    source: Icon.Tag,
                    tintColor: resolveColor(label.color, Color.Blue),
                  }}
                  actions={
                    <ActionPanel>
                      <Action.OpenInBrowser
                        title="Open Label in OpenTodo Web"
                        url={getLabelWebUrl(prefs.serverUrl, label.id)}
                      />
                      <WorkspaceSwitcherAction
                        workspaces={workspaces}
                        selectedId={selectedWsId}
                        allowAll
                        onSelect={wsState.setActiveWorkspace}
                      />
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          )}

          {matchedViews.length > 0 && (
            <List.Section title={`Saved Views (${matchedViews.length})`}>
              {matchedViews.map((sv) => (
                <List.Item
                  key={sv.id}
                  title={safeText(sv.name)}
                  subtitle={sv.query ? safeText(sv.query) : undefined}
                  icon={{
                    source: Icon.Filter,
                    tintColor: resolveColor(sv.color, Color.Purple),
                  }}
                  actions={
                    <ActionPanel>
                      <Action.OpenInBrowser
                        title="Open Saved View in OpenTodo Web"
                        url={getSavedViewWebUrl(prefs.serverUrl, sv.id)}
                      />
                      <WorkspaceSwitcherAction
                        workspaces={workspaces}
                        selectedId={selectedWsId}
                        allowAll
                        onSelect={wsState.setActiveWorkspace}
                      />
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          )}
        </>
      )}
    </List>
  );
}
