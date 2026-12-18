import { listIcons, sections } from "./lists";
import { Action, ActionPanel, Icon, List, openExtensionPreferences } from "@raycast/api";
import { useState } from "react";
import {
  ALL,
  UNASSIGNED,
  defaults,
  label,
  filterTasks,
  sortTasks,
  subtitle,
  type Config,
  type Display,
  type Task,
  type View,
  lists,
  configLabel,
} from "./model";
import { preferences, WEBSITE, DEVELOPERS } from "./nirvana";
import { useView } from "./use-view";
import { FilterActions } from "./actions";
import { TaskActions, TrashAction, canUpdateTask } from "./task-actions";
import { Editor } from "./editor";
import { TaskDetail, taskIcon, dateAccessory } from "./presentation";

export type LaunchContext = {
  slot?: string;
  config?: Config;
  selectedId?: string;
  signIn?: boolean;
  sort?: string;
};
export function TaskList({
  launchContext: ctx,
  project,
  reference,
  direct,
  directory,
}: {
  launchContext?: LaunchContext;
  project?: Task;
  reference?: Task;
  direct?: View;
  directory?: Config;
}) {
  const slot =
    project || reference
      ? "project-detail"
      : directory
        ? "directory"
        : direct
          ? "direct-" + direct
          : ctx?.slot || "browse";
  const fixedList = !!(direct || directory || project || reference || slot === "find");
  const fallback =
    directory ??
    defaults(direct ?? (reference ? "reference" : project || slot === "find" ? "search" : "focus"));
  const { config, snapshot, error, loading, select, reload, connect, disconnect, needsSignIn, update } =
    useView(slot, fallback, ctx?.config, ctx?.signIn, true, reference?.id);
  const [details, setDetails] = useState(false);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState(ctx?.selectedId);
  const p: Preferences & Display = direct
    ? preferences<Preferences>()
    : preferences<Preferences.Focus | Preferences.Find>();
  const matches = filterTasks(snapshot?.tasks || [], config, p.includeUnassigned);
  const tasks = sortTasks(
    project ? matches.filter((t) => t.project?.id === project.id) : matches,
    ctx?.sort || p.sort,
  );
  const areas = [...new Set([ALL, UNASSIGNED, ...(snapshot?.areas.map((a) => a.name) || []), config.area])];
  const title = reference?.name || project?.name || configLabel(config);
  const canAdd = !reference && !["reference", "trash", "completed"].includes(config.view);
  const switchList = (value: string) => {
    const view = lists.find((item) => item === value);
    if (!view || view === config.view) return;
    setSearch("");
    setSelected(undefined);
    setDetails(false);
    void select({ ...config, view });
  };
  const add = (
    <Action.Push
      title={config.view === "projects" ? "New Project" : "New Task"}
      icon={Icon.Plus}
      shortcut={{ modifiers: ["cmd"], key: "n" }}
      target={
        <Editor source={snapshot} config={config} project={project} initialName={search} onSaved={reload} />
      }
    />
  );
  const connection = (
    <ActionPanel.Submenu title="Account and Settings" icon={Icon.Gear}>
      <Action title="Connection Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />
      {snapshot?.canEdit === false && (
        <Action.OpenInBrowser
          icon={Icon.Globe}
          title="Editing Requires Nirvana Pro"
          url="https://www.nirvanahq.com/pricing"
        />
      )}
      <Action.OpenInBrowser icon={Icon.Globe} title="Manage Access Tokens" url={DEVELOPERS} />
      <Action title="Sign in to Nirvana" icon={Icon.Person} onAction={connect} />
      <Action title="Sign Out of OAuth" icon={Icon.Person} onAction={disconnect} />
    </ActionPanel.Submenu>
  );
  const shared = (
    <>
      <ActionPanel.Section>
        <FilterActions
          config={config}
          snapshot={snapshot}
          select={select}
          fixedList={fixedList}
          hideArea={!directory}
        />
        <Action
          title="Refresh"
          shortcut={{ modifiers: ["cmd"], key: "r" }}
          icon={Icon.ArrowClockwise}
          onAction={reload}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.OpenInBrowser icon={Icon.Globe} title="Open Nirvana" url={WEBSITE} />
        {connection}
      </ActionPanel.Section>
    </>
  );
  return (
    <List
      {...(project || reference || directory ? { navigationTitle: title } : {})}
      isLoading={loading}
      isShowingDetail={details}
      searchBarPlaceholder={
        project
          ? "Search project…"
          : config.view === "search"
            ? "Search tasks, projects, tags and notes…"
            : `Search ${label(config.view)}…`
      }
      searchText={search}
      onSearchTextChange={setSearch}
      filtering={true}
      selectedItemId={selected}
      onSelectionChange={(id) => {
        if (id) setSelected(id);
      }}
      searchBarAccessory={
        directory ? (
          <List.Dropdown tooltip="List" value={config.view} onChange={switchList}>
            {sections.map((section) => (
              <List.Dropdown.Section key={section.title} title={section.title}>
                {section.views.map((view) => (
                  <List.Dropdown.Item key={view} value={view} title={label(view)} icon={listIcons[view]} />
                ))}
              </List.Dropdown.Section>
            ))}
          </List.Dropdown>
        ) : (
          <List.Dropdown
            tooltip="Area"
            value={config.area}
            onChange={(area) => void select({ ...config, area })}
          >
            {areas.map((area) => (
              <List.Dropdown.Item key={area} value={area} title={label(area)} />
            ))}
          </List.Dropdown>
        )
      }
    >
      <List.EmptyView
        icon="icon.png"
        title={
          needsSignIn
            ? "Connect to Nirvana"
            : error
              ? "Could Not Load Nirvana"
              : loading
                ? "Loading Nirvana…"
                : search
                  ? "No Matches"
                  : `No Items in ${title}`
        }
        description={
          error ||
          (loading
            ? ""
            : search
              ? canAdd
                ? "Create a task from this search or change the filters."
                : "Try another search or change the filters."
              : directory
                ? "Press ⌘P to switch lists or ⌘K to change filters."
                : "Choose a different Area or list.")
        }
        actions={
          <ActionPanel>
            {needsSignIn ? (
              <Action title="Sign in to Nirvana" icon={Icon.Person} onAction={connect} />
            ) : (
              !error && canAdd && add
            )}
            {shared}
          </ActionPanel>
        }
      />
      {!error &&
        tasks.map((task) => {
          const isProject = task.type === "project";
          return (
            <List.Item
              key={task.id}
              id={task.id}
              title={task.name}
              keywords={[
                ...task.areas,
                ...(task.contexts || []),
                ...(task.people || []),
                task.project?.name || "",
                task.waiting_for || "",
                task.note?.text || "",
              ]}
              subtitle={
                details
                  ? undefined
                  : subtitle(task, config, project ? { ...p, showProject: false } : p) || undefined
              }
              icon={taskIcon(task)}
              accessories={details ? [] : dateAccessory(task, snapshot?.today || "", p.showDates)}
              detail={details ? <TaskDetail task={task} preview={snapshot?.preview} /> : undefined}
              actions={
                <ActionPanel>
                  {task.type === "reference_list" && (
                    <Action.Push
                      title="Show Reference Items"
                      icon={Icon.Book}
                      target={<TaskList reference={task} />}
                    />
                  )}
                  {isProject && (
                    <Action.Push
                      title="Show Project Tasks"
                      icon={Icon.Folder}
                      target={<TaskList project={task} />}
                    />
                  )}
                  <Action
                    title={details ? "Hide Details" : "Show Details"}
                    icon={Icon.Sidebar}
                    onAction={() => setDetails(!details)}
                  />
                  {snapshot?.canEdit === true && <TaskActions task={task} update={update} allowDates />}
                  {!snapshot?.preview &&
                    snapshot?.canEdit !== false &&
                    task.list !== "trash" &&
                    !task.done &&
                    (canUpdateTask(task) || isProject) && (
                      <Action.Push
                        title={isProject ? "Edit Project" : "Edit Task"}
                        icon={Icon.Pencil}
                        shortcut={{ modifiers: ["cmd"], key: "e" }}
                        target={<Editor task={task} config={config} source={snapshot} onSaved={reload} />}
                      />
                    )}
                  {canAdd && add}
                  <Action.CopyToClipboard
                    icon={Icon.Clipboard}
                    title="Copy Name"
                    content={task.name}
                    shortcut={{ modifiers: ["cmd"], key: "c" }}
                  />
                  {shared}
                  {!snapshot?.preview &&
                    snapshot?.canEdit &&
                    canUpdateTask(task) &&
                    task.list !== "trash" && (
                      <ActionPanel.Section>
                        <TrashAction task={task} update={update} />
                      </ActionPanel.Section>
                    )}
                </ActionPanel>
              }
            />
          );
        })}
    </List>
  );
}
