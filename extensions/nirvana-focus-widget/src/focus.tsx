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
  type Task,
} from "./lib/model";
import { preferences, WEBSITE, DEVELOPERS } from "./lib/nirvana";
import { useView } from "./lib/use-view";
import { FilterActions } from "./lib/actions";
import { TaskActions, canUpdateTask } from "./lib/task-actions";
import { Editor } from "./lib/editor";
import { TaskDetail, taskIcon, dateAccessory } from "./lib/presentation";

type LaunchContext = { slot?: string; config?: Config; selectedId?: string; signIn?: boolean; sort?: string };
export default function Browse({
  launchContext: ctx,
  project,
}: {
  launchContext?: LaunchContext;
  project?: Task;
}) {
  const slot = project ? "project-detail" : ctx?.slot || "browse";
  const fixedList = slot === "find" || Boolean(project);
  const { config, snapshot, error, loading, select, reload, connect, disconnect, needsSignIn, update } =
    useView(slot, defaults(fixedList ? "search" : "focus"), ctx?.config, ctx?.signIn, true);
  const [details, setDetails] = useState(false);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState(ctx?.selectedId);
  const p = preferences<Preferences.Focus | Preferences.Find>();
  const matches = filterTasks(snapshot?.tasks || [], config, p.includeUnassigned);
  const tasks = sortTasks(
    project ? matches.filter((t) => t.project?.id === project.id) : matches,
    ctx?.sort || p.sort,
  );
  const areas = [...new Set([ALL, UNASSIGNED, ...(snapshot?.areas.map((a) => a.name) || []), config.area])];
  const title = [project?.name || label(config.view), config.tag].filter(Boolean).join(" · ");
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
        <FilterActions config={config} snapshot={snapshot} select={select} fixedList={fixedList} hideArea />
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
      {...(project ? { navigationTitle: title } : {})}
      isLoading={loading}
      isShowingDetail={details}
      searchBarPlaceholder={
        project
          ? "Search project…"
          : config.view === "search"
            ? "Search tasks, projects, tags and notes…"
            : `Search ${label(config.view)}…`
      }
      onSearchTextChange={setSearch}
      filtering={true}
      selectedItemId={selected}
      onSelectionChange={(id) => {
        if (id) setSelected(id);
      }}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Area"
          value={config.area}
          onChange={(area) => void select({ ...config, area })}
        >
          {areas.map((area) => (
            <List.Dropdown.Item key={area} value={area} title={label(area)} />
          ))}
        </List.Dropdown>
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
              ? "Create a task from this search or change the filters."
              : "Choose a different Area or list.")
        }
        actions={
          <ActionPanel>
            {needsSignIn ? (
              <Action title="Sign in to Nirvana" icon={Icon.Person} onAction={connect} />
            ) : (
              !error && add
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
                  {isProject && (
                    <Action.Push
                      title="Show Project Tasks"
                      icon={Icon.Folder}
                      target={<Browse project={task} />}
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
                    !task.done &&
                    (canUpdateTask(task) || isProject) && (
                      <Action.Push
                        title={isProject ? "Edit Project" : "Edit Task"}
                        icon={Icon.Pencil}
                        shortcut={{ modifiers: ["cmd"], key: "e" }}
                        target={<Editor task={task} config={config} source={snapshot} onSaved={reload} />}
                      />
                    )}
                  {add}
                  <Action.CopyToClipboard
                    icon={Icon.Clipboard}
                    title="Copy Name"
                    content={task.name}
                    shortcut={{ modifiers: ["cmd"], key: "c" }}
                  />
                  {shared}
                </ActionPanel>
              }
            />
          );
        })}
    </List>
  );
}
