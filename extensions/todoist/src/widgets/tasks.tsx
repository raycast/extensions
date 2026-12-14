import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Icon,
  LaunchType,
  Toast,
  Widget,
  getPreferenceValues,
  launchCommand,
  open,
  showToast,
} from "@raycast/api";
import { createDeeplink, showFailureToast, usePromise } from "@raycast/utils";
import { isAxiosError } from "axios";
import { useRef } from "react";
import removeMarkdown from "remove-markdown";

import { requestTaskClose, syncRequest, Task } from "../api";
import { displayDate, displayDateTime, isOverdue, isRecurring } from "../helpers/dates";
import { getPriorityIcon } from "../helpers/priorities";
import { getTaskAppUrl, getTasksForTodayView, getTasksForUpcomingView, getTaskUrl } from "../helpers/tasks";
import { createTodoistApi, todoist } from "../helpers/withTodoistApi";
import { isTodoistInstalled } from "../hooks/useIsTodoistInstalled";

// Previews and scheduled refreshes must never initiate interactive OAuth.
async function currentToken() {
  if (todoist.personalAccessToken) return todoist.personalAccessToken;
  const tokens = await todoist.client.getTokens();
  return tokens && !tokens.isExpired() ? tokens.accessToken : undefined;
}

async function loadTasks() {
  const token = await currentToken();
  if (!token) return null;
  const api = createTodoistApi(token, 15000);
  const data = await syncRequest({ sync_token: "*", resource_types: ["items", "projects", "user"] }, api);
  if ((await currentToken()) !== token) return null;

  const { filter, projectName } = getPreferenceValues<Preferences.Widgets.Tasks>();
  const projects = new Map(data.projects.map((p) => [p.id, p.name]));
  const project = projectName?.trim().toLowerCase();
  const tasks = data.items.filter(
    (task) =>
      !task.checked &&
      !task.is_deleted &&
      (!task.responsible_uid || task.responsible_uid === data.user.id) &&
      (!project || projects.get(task.project_id)?.toLowerCase() === project),
  );

  function selectTasks() {
    if (filter === "all" || filter === "high-priority") {
      return tasks
        .filter((task) => filter === "all" || task.priority === 4)
        .sort((a, b) => b.priority - a.priority || a.day_order - b.day_order);
    }
    return filter === "scheduled"
      ? getTasksForUpcomingView(tasks, data.user.id)
      : getTasksForTodayView(tasks, data.user.id);
  }

  return {
    tasks: selectTasks(),
    projects,
    use12HourFormat: data.user.time_format === 1,
    async complete(id: string) {
      if ((await currentToken()) !== token) throw new Error("Account changed. Refresh the widget.");
      await requestTaskClose(id, api);
    },
  };
}

function taskSubtitle(task: Task, use12HourFormat: boolean, project?: string) {
  const due = task.due?.date;
  const deadline = task.deadline?.date;
  const date = due?.includes("T") ? displayDateTime(due, use12HourFormat) : due && displayDate(due);
  return [date, deadline && `Deadline ${displayDate(deadline)}`, project].filter(Boolean).join(" · ");
}

async function openCommand(name: string, view = "today") {
  try {
    if (name === "quick-add-task") {
      // Let Root Search prompt for the required text argument.
      await open(createDeeplink({ command: name }));
    } else {
      await launchCommand({
        name,
        type: LaunchType.UserInitiated,
        context: name === "home" ? { view } : undefined,
      });
    }
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Open Todoist Command" });
  }
}

export default function TasksWidget() {
  const { primaryAction = "create-task", showProject } = getPreferenceValues<Preferences.Widgets.Tasks>();
  const { data, isLoading, error, revalidate, mutate } = usePromise(loadTasks, [], {
    onError: () => {}, // Render failures inline, including during background refresh.
  });
  const pending = useRef(new Set<string>());
  const signedOut = data === null || (isAxiosError(error) && error.response?.status === 401);

  async function complete(task: Task) {
    if (!data || pending.current.has(task.id)) return;
    pending.current.add(task.id);
    try {
      await mutate(data.complete(task.id), {
        optimisticUpdate: (current) =>
          current ? { ...current, tasks: current.tasks.filter((item) => item.id !== task.id) } : null,
        // The account-bound completion callback cannot be cloned by usePromise.
        rollbackOnError: () => data,
      });
      await showToast({ style: Toast.Style.Success, title: "Completed Task", message: task.content });
    } catch (error) {
      await showFailureToast(error, {
        title: "Could Not Confirm Completion",
        message: "Refresh to check the task.",
      });
    } finally {
      pending.current.delete(task.id);
    }
  }

  const commands = [
    { name: "create-task", title: "Create Task", icon: Icon.Plus },
    { name: "quick-add-task", title: "Quick Add Task", icon: Icon.Bolt },
    { name: "home", title: "Open Today", icon: Icon.Calendar },
  ];
  const first = signedOut ? "home" : primaryAction;
  const actions = commands
    .sort((a, b) => Number(b.name === first) - Number(a.name === first))
    .map(({ name, title, icon }) => <Action key={name} title={title} icon={icon} onAction={() => openCommand(name)} />);
  const refresh = <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => revalidate()} />;

  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {actions}
          {refresh}
        </ActionPanel>
      }
    >
      {!error &&
        data?.tasks.slice(0, 12).map((task) => {
          const overdue = [task.due?.date, task.deadline?.date].some((date) => date && isOverdue(date));
          return (
            <Widget.List.Item
              key={task.id}
              id={task.id}
              title={removeMarkdown(task.content) || task.content}
              subtitle={taskSubtitle(
                task,
                data.use12HourFormat,
                showProject ? data.projects.get(task.project_id) : undefined,
              )}
              icon={overdue ? { source: Icon.ExclamationMark, tintColor: Color.Red } : getPriorityIcon(task)}
              accessories={isRecurring(task) ? [{ icon: Icon.Repeat, tooltip: task.due?.string }] : undefined}
              actions={
                <ActionPanel>
                  <Action
                    title="Show Details"
                    icon={Icon.Sidebar}
                    onAction={() => openCommand("home", `task_${task.id}`)}
                  />
                  <Action
                    title="Open in Todoist"
                    icon="todoist.png"
                    onAction={async () =>
                      open((await isTodoistInstalled()) ? getTaskAppUrl(task.id) : getTaskUrl(task.id))
                    }
                  />
                  <Action title="Complete Task" icon={Icon.CheckCircle} onAction={() => complete(task)} />
                  <Action title="Copy Title" icon={Icon.Clipboard} onAction={() => Clipboard.copy(task.content)} />
                  {actions}
                  {refresh}
                </ActionPanel>
              }
            />
          );
        })}
      <Widget.EmptyState
        title={signedOut ? "Connect Todoist" : error ? "Unable to Load Tasks" : "No Tasks"}
        subtitle={
          signedOut
            ? "Open Today to sign in or check your API token."
            : error
              ? "Check your connection and refresh."
              : "No tasks match this view."
        }
      />
    </Widget.List>
  );
}
