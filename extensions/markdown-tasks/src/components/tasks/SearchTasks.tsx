import { Action, ActionPanel, Color, Icon, List, open } from "@raycast/api";
import { useState } from "react";
import { childNotes, compareTasks, groupOf, today, MarkdownTask } from "../../api/tasks.service";
import { AddTaskAction, TaskActions, TaskActionContext } from "./TaskActions";
import { useTaskData } from "./useTaskData";
import { LoadErrorView } from "./LoadErrorView";
import { TaskListDetail, useDetailToggle } from "./taskDetailContent";
import {
  deadlineColor,
  displayTitle,
  notesPreview,
  openNoteTitle,
  openNoteUrl,
  placeKeywords,
  priorityAccessory,
  projectTag,
  scheduleItems,
  shortDate,
  statusIcons,
  taskKey,
  waitingIcon,
  doingIcon,
} from "./taskUi";

type Scope = "open" | "all";

function accessories(task: MarkdownTask, now: string): List.Item.Accessory[] {
  const out: List.Item.Accessory[] = priorityAccessory(task);
  const when = task.scheduled ?? task.start;
  if (when) out.push({ icon: Icon.Calendar, text: shortDate(when), tooltip: `When ${when}` });
  if (task.due) {
    const color = task.status === "open" ? deadlineColor(task.due, now) : undefined;
    out.push({ text: { value: shortDate(task.due), color }, icon: { source: Icon.Flag, tintColor: color } });
  }
  const closed = task.done ?? task.cancelled;
  if (task.status !== "open" && closed) out.push({ text: shortDate(closed), tooltip: `Closed ${closed}` });
  return out;
}

/**
 * Global search across every task in the tasks folder, like Things' Quick Find.
 * Matches title, notes and project; projects themselves are listed too.
 */
export function SearchTasks(props: { initialSearch?: string; navigationTitle?: string }) {
  const { root, tasks, projects, areas, settings, loading, error, reload, patch } = useTaskData();
  const [searchText, setSearchText] = useState(props.initialSearch ?? "");
  const [scope, setScope] = useState<Scope>("open");
  const [showingDetail, toggleDetail] = useDetailToggle();
  const now = today();
  const ctx: TaskActionContext | undefined = root
    ? {
        root,
        settings,
        projects,
        areas,
        reload,
        patch,
        searchText,
        detail: { showing: showingDetail, toggle: toggleDetail },
      }
    : undefined;

  const openTasks = tasks
    .filter((t) => t.status === "open")
    .sort((a, b) => compareTasks(a, b) || a.note.localeCompare(b.note));
  const closedTasks =
    scope === "all"
      ? tasks
          .filter((t) => t.status !== "open")
          .sort((a, b) => (b.done ?? b.cancelled ?? "").localeCompare(a.done ?? a.cancelled ?? ""))
      : [];

  const item = (task: MarkdownTask) => {
    const overdue = task.status === "open" && groupOf(task, now) === "overdue";
    const isToday = task.status === "open" && groupOf(task, now) === "today";
    return (
      <List.Item
        key={taskKey(task)}
        icon={
          task.status === "open" && task.doing
            ? doingIcon
            : overdue
            ? { source: Icon.Circle, tintColor: Color.Red }
            : task.status === "open" && task.waiting
            ? waitingIcon
            : isToday
            ? scheduleItems.today.icon
            : statusIcons[task.status]
        }
        title={displayTitle(task)}
        subtitle={showingDetail ? undefined : notesPreview(task)}
        keywords={[...placeKeywords(task), ...childNotes(task).map((l) => l.trim())]}
        accessories={showingDetail ? undefined : [...accessories(task, now), projectTag(task)]}
        detail={showingDetail ? <TaskListDetail task={task} /> : undefined}
        actions={ctx ? <TaskActions task={task} ctx={ctx} /> : undefined}
      />
    );
  };

  return (
    <List
      isLoading={loading}
      isShowingDetail={showingDetail}
      navigationTitle={props.navigationTitle}
      searchBarPlaceholder="Search all tasks, notes and projects"
      searchText={searchText}
      onSearchTextChange={setSearchText}
      filtering
      searchBarAccessory={
        <List.Dropdown tooltip="Scope" value={scope} onChange={(v) => setScope(v as Scope)} storeValue>
          <List.Dropdown.Item title="Open Tasks" value="open" icon={Icon.Circle} />
          <List.Dropdown.Item title="Include Completed" value="all" icon={Icon.CheckCircle} />
        </List.Dropdown>
      }
    >
      {error ? (
        <LoadErrorView error={error} onRetry={reload} />
      ) : (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={searchText ? "No matching tasks" : "Type to search"}
          description={searchText ? "Cmd+N adds it as a new task" : undefined}
          actions={
            <ActionPanel>
              <AddTaskAction text={searchText} />
            </ActionPanel>
          }
        />
      )}
      {root ? (
        <List.Section title="Projects">
          <List.Item
            key="inbox"
            icon={Icon.Tray}
            title="Inbox"
            subtitle={settings.inboxNotePath}
            actions={
              <ActionPanel>
                <Action
                  title={openNoteTitle("Inbox")}
                  icon={Icon.ArrowNe}
                  onAction={() => open(openNoteUrl(root, settings.inboxNotePath))}
                />
              </ActionPanel>
            }
          />
          {projects.map((p) => (
            <List.Item
              key={p.relativePath}
              icon={Icon.List}
              title={p.title}
              subtitle={p.area}
              keywords={p.area ? [...p.aliases, p.area] : p.aliases}
              accessories={[{ text: `${openTasks.filter((t) => t.relativePath === p.relativePath).length} open` }]}
              actions={
                <ActionPanel>
                  <Action
                    title={openNoteTitle(p.title)}
                    icon={Icon.ArrowNe}
                    onAction={() => open(openNoteUrl(root, p.relativePath))}
                  />
                  <AddTaskAction text={searchText} project={p.relativePath} />
                  <Action.CopyToClipboard title="Copy Note Link" content={`[[${p.title}]]`} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ) : null}
      <List.Section title="Tasks">{openTasks.map(item)}</List.Section>
      {closedTasks.length > 0 ? <List.Section title="Logbook">{closedTasks.map(item)}</List.Section> : null}
    </List>
  );
}
