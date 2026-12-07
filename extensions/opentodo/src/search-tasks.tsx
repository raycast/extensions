import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  Toast,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useRef, useState } from "react";
import { AskForm } from "./ask-ai";
import { canWrite, taskURL, type Task } from "./client";
import { ConnectionActions } from "./components/actions";
import { TaskDetail } from "./components/task-detail";
import { priorityIcon, priorityNames } from "./components/task-style";
import CreateTask from "./create-task";
import { localDate } from "./dates";
import { client, message, useTasks } from "./runtime";
import {
  dateAccessory,
  dueLabel,
  groupTasks,
  matchesSearch,
  taskRows,
  type Filter,
  type TaskRow,
} from "./tasks";

export default function SearchTasks({
  launchContext,
}: LaunchProps<{ launchContext: { filter?: Filter; taskId?: string } }>) {
  const [filter, setFilter] = useState<Filter>(launchContext?.filter ?? "all");
  const [directTask, setDirectTask] = useState(launchContext?.taskId);
  const [search, setSearch] = useState("");
  const { data, error, isLoading, revalidate } = useTasks();
  const { pop, push } = useNavigation();
  const busy = useRef(new Set<string>());
  const today = localDate();
  const projects =
    data?.projects.filter((p) => !p.archived && !p.deleted_at) ?? [];
  const selectedProject = projects.find((p) => filter === "project:" + p.id);
  const writable =
    data && canWrite(data.account.scope) && !data.account.encrypted;
  async function complete(task: Task, fromDetail: boolean) {
    if (busy.current.has(task.id)) return;
    busy.current.add(task.id);
    try {
      await (await client()).complete(task);
      if (directTask) setDirectTask(undefined);
      else if (fromDetail) pop();
      await showToast({
        style: Toast.Style.Success,
        title: task.recurrence ? "Occurrence completed" : "Task completed",
      });
    } catch (e) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could not confirm completion",
        message: message(e),
      });
    } finally {
      busy.current.delete(task.id);
      await revalidate();
    }
  }
  const actions = (
    <>
      {writable && (
        <Action.Push
          title="Create Task"
          icon={Icon.Plus}
          shortcut={Keyboard.Shortcut.Common.New}
          target={
            <CreateTask
              onCreated={revalidate}
              initialProject={
                selectedProject?.role !== "viewer"
                  ? selectedProject?.id
                  : undefined
              }
              dueToday={filter === "due"}
            />
          }
        />
      )}
      <Action.Push
        title="Ask AI About This View"
        icon={Icon.Stars}
        target={<AskForm selection={{ filter, query: search }} />}
      />
      <Action
        title="Refresh Tasks"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
      <ConnectionActions />
    </>
  );
  function taskActions(row: TaskRow, fromDetail: boolean) {
    const projectFilter: Filter = row.task.project_id
      ? `project:${row.task.project_id}`
      : "inbox";
    const url = taskURL(data!.origin, row.task.id);
    const askTask = (
      <Action.Push
        title="Ask AI About Task"
        icon={Icon.Stars}
        shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
        target={<AskForm selection={{ taskId: row.task.id }} />}
      />
    );
    return (
      <ActionPanel>
        {fromDetail ? (
          askTask
        ) : (
          <Action
            title="Show Task Details"
            icon={Icon.Sidebar}
            onAction={() =>
              push(<TaskDetail row={row} actions={taskActions(row, true)} />)
            }
          />
        )}
        {writable && row.writableProject && (
          <Action
            title={
              row.task.recurrence ? "Complete Occurrence" : "Complete Task"
            }
            icon={Icon.Checkmark}
            shortcut={{ modifiers: ["cmd"], key: "return" }}
            onAction={() => complete(row.task, fromDetail)}
          />
        )}
        {!fromDetail && askTask}
        <Action.OpenInBrowser
          title="Open Task in OpenTodo"
          url={url}
          shortcut={Keyboard.Shortcut.Common.Open}
        />
        <Action.CopyToClipboard
          title="Copy Task Link"
          content={url}
          shortcut={Keyboard.Shortcut.Common.Copy}
        />
        {!fromDetail && filter !== projectFilter && (
          <Action
            title={
              row.task.project_id ? "Show Project Tasks" : "Show Inbox Tasks"
            }
            icon={row.task.project_id ? Icon.Folder : Icon.Tray}
            onAction={() => {
              setSearch("");
              setFilter(projectFilter);
            }}
          />
        )}
        {!fromDetail && <ActionPanel.Section>{actions}</ActionPanel.Section>}
      </ActionPanel>
    );
  }
  if (directTask && data && !error) {
    const row = taskRows(data.tasks, data.projects, "all", today).find(
      (r) => r.task.id === directTask,
    );
    if (row) return <TaskDetail row={row} actions={taskActions(row, true)} />;
    return (
      <List>
        <List.EmptyView
          title="This task is no longer open"
          icon={Icon.CheckCircle}
          actions={
            <ActionPanel>
              <Action
                title="Browse Tasks"
                icon={Icon.List}
                onAction={() => setDirectTask(undefined)}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }
  const rows =
    data && !error
      ? taskRows(data.tasks, data.projects, filter, today).filter((r) =>
          matchesSearch(r, search),
        )
      : [];
  return (
    <List
      isLoading={isLoading}
      filtering={false}
      searchText={search}
      onSearchTextChange={setSearch}
      searchBarPlaceholder="Search by task or project…"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Task view"
          value={filter}
          onChange={(v) => setFilter(v as Filter)}
        >
          <List.Dropdown.Item
            title="All Open Tasks"
            value="all"
            icon={Icon.List}
          />
          <List.Dropdown.Item
            title="Today & Overdue"
            value="due"
            icon={{ source: Icon.Sunrise, tintColor: Color.Orange }}
          />
          <List.Dropdown.Item
            title="Upcoming"
            value="upcoming"
            icon={{ source: Icon.Calendar, tintColor: Color.Blue }}
          />
          <List.Dropdown.Item title="Inbox" value="inbox" icon={Icon.Tray} />
          <List.Dropdown.Section title="Projects">
            {projects.map((p) => (
              <List.Dropdown.Item
                key={p.id}
                title={p.name.startsWith("enc:") ? "Encrypted project" : p.name}
                value={"project:" + p.id}
                icon={Icon.Folder}
              />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={
          error
            ? Icon.Network
            : search
              ? Icon.MagnifyingGlass
              : Icon.CheckCircle
        }
        title={
          error
            ? "Cannot load tasks"
            : isLoading
              ? "Loading tasks…"
              : search
                ? "No matching tasks"
                : filter === "inbox"
                  ? "Your inbox is clear"
                  : filter === "due"
                    ? "Nothing due today"
                    : "No open tasks in this view"
        }
        description={error ? message(error) : undefined}
        actions={
          <ActionPanel>
            {error ? (
              <>
                <ConnectionActions />
                <Action title="Retry" onAction={revalidate} />
              </>
            ) : (
              actions
            )}
          </ActionPanel>
        }
      />
      {Array.from(groupTasks(rows, today), ([group, items]) => (
        <List.Section key={group} title={group} subtitle={String(items.length)}>
          {items.map((row) => {
            const { task, title, projectName, priority, due } = row;
            const date = dateAccessory(
              row,
              group === "Today" || group === "Tomorrow",
              today,
            );
            return (
              <List.Item
                key={task.id}
                id={task.id}
                title={title}
                icon={{
                  value: priorityIcon(priority),
                  tooltip: `Priority ${priority} · ${priorityNames[priority - 1]}`,
                }}
                accessories={[
                  ...(!selectedProject && filter !== "inbox"
                    ? [
                        {
                          tag: {
                            value:
                              projectName.length > 23
                                ? projectName.slice(0, 22) + "…"
                                : projectName,
                            color:
                              row.projectColor ??
                              (task.project_id
                                ? Color.SecondaryText
                                : Color.Blue),
                          },
                          tooltip: projectName,
                        },
                      ]
                    : []),
                  ...(task.recurrence
                    ? [{ icon: Icon.ArrowClockwise, tooltip: "Recurring task" }]
                    : []),
                  ...(date
                    ? [
                        {
                          text: {
                            value: date,
                            color: group === "Overdue" ? Color.Red : undefined,
                          },
                          tooltip: dueLabel(due, today),
                        },
                      ]
                    : []),
                ]}
                actions={taskActions(row, false)}
              />
            );
          })}
        </List.Section>
      ))}
    </List>
  );
}
