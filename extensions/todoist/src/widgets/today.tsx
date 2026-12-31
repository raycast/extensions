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
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { createDeeplink, showFailureToast, usePromise } from "@raycast/utils";
import { isAxiosError } from "axios";
import { useEffect, useRef } from "react";
import removeMarkdown from "remove-markdown";

import { requestTaskClose, syncRequest, Task } from "../api";
import { displayDate, displayTime, isOverdue, isRecurring } from "../helpers/dates";
import { getPriorityIcon, mapPriority } from "../helpers/priorities";
import { getTaskAppUrl, getTasksForTodayView, getTasksForUpcomingView, getTaskUrl } from "../helpers/tasks";
import { currentToken } from "../helpers/widgetToken";
import { createTodoistApi, todoist } from "../helpers/withTodoistApi";
import { isTodoistInstalled } from "../hooks/useIsTodoistInstalled";

async function loadTasks() {
  const token = await currentToken();
  if (!token) return null;
  const api = createTodoistApi(token, 15000);
  const data = await syncRequest({ sync_token: "*", resource_types: ["items", "projects", "user"] }, api);
  // Discard stale rows if the user signed out or changed accounts during the sync.
  async function accountApi() {
    const current = await currentToken();
    if (!current) return;
    if (current === token) return api;
    const refreshed = createTodoistApi(current, 15000);
    const { user } = await syncRequest({ sync_token: "*", resource_types: ["user"] }, refreshed);
    if (user.id === data.user.id) return refreshed;
  }
  if (!(await accountApi())) return null;

  const { filter, projectName } = getPreferenceValues<Preferences.Widgets.Today>();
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
      const client = await accountApi();
      if (!client) throw new Error("Refresh the widget to check your account.");
      await requestTaskClose(id, client);
    },
  };
}

function dateAccessories(task: Task, use12HourFormat: boolean): Widget.Accessory[] {
  const accessories: Widget.Accessory[] = [];
  const due = task.due?.date;
  const deadline = task.deadline?.date;
  function addDate(date: string, isDeadline: boolean) {
    const overdue = isOverdue(date);
    const day = displayDate(date);
    const time = date.includes("T") ? displayTime(date, use12HourFormat) : undefined;
    const value = time && day === "Today" ? time : [day, time].filter(Boolean).join(" ");
    accessories.push({
      icon: isDeadline ? Icon.BullsEye : undefined,
      text: { value, color: overdue ? Color.Red : undefined },
      tooltip: `${isDeadline ? "Deadline" : "Due"} ${value}${overdue ? " (overdue)" : ""}`,
    });
  }
  if (isRecurring(task)) accessories.push({ icon: Icon.Repeat, tooltip: task.due?.string });
  if (due && due !== deadline) addDate(due, false);
  if (deadline) addDate(deadline, true);
  return accessories;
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

export default function Today() {
  const { primaryAction = "create-task", showProject } = getPreferenceValues<Preferences.Widgets.Today>();
  const { data, isLoading, error, revalidate, mutate } = usePromise(loadTasks, [], {
    onError: () => {}, // Render failures inline, including during background refresh.
  });
  const pending = useRef(new Set<string>());
  const status = isAxiosError(error) ? error.response?.status : undefined;
  const rejected = status === 401 || status === 403;
  const signedOut = (!error && data === null) || (status === 401 && !todoist.personalAccessToken);

  useEffect(() => {
    if (signedOut || rejected) return;
    // The manifest interval only applies while the widget is hidden.
    const timer = setInterval(revalidate, 5 * 60 * 1000);
    return () => clearInterval(timer);
  }, [signedOut, rejected, revalidate]);

  async function signIn() {
    // authorize() reuses stored tokens. Only discard the failed session if it is still current.
    const stored = await todoist.client.getTokens();
    if (stored) {
      const expired = stored.expiresIn !== undefined && stored.isExpired();
      const denied =
        isAxiosError(error) && error.config?.headers.get("Authorization") === `Bearer ${stored.accessToken}`;
      if (expired || denied) await todoist.client.removeTokens();
    }
    await todoist.authorize();
    await revalidate();
  }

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
  const actions = commands
    .sort((a, b) => Number(b.name === primaryAction) - Number(a.name === primaryAction))
    .map(({ name, title, icon }) => <Action key={name} title={title} icon={icon} onAction={() => openCommand(name)} />);
  const refresh = <Action title="Refresh Tasks" icon={Icon.ArrowClockwise} onAction={() => revalidate()} />;

  let cardActions = (
    <ActionPanel>
      {actions}
      {refresh}
    </ActionPanel>
  );
  let emptyState = <Widget.EmptyState title="All caught up" subtitle="No tasks match this view" />;
  if (signedOut) {
    cardActions = (
      <ActionPanel>
        <Action title="Sign in to Todoist" icon={Icon.Person} onAction={signIn} />
      </ActionPanel>
    );
    emptyState = <Widget.EmptyState title="Sign in to Todoist" subtitle="Press Enter to sign in" />;
  } else if (rejected) {
    cardActions = (
      <ActionPanel>
        <Action title="Configure Todoist" icon={Icon.Gear} onAction={openExtensionPreferences} />
      </ActionPanel>
    );
    emptyState = <Widget.EmptyState title="Access denied" subtitle="Check your Todoist account or token" />;
  } else if (error) {
    cardActions = (
      <ActionPanel>
        <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
      </ActionPanel>
    );
    emptyState = <Widget.EmptyState title="Couldn't load tasks" subtitle="Press Enter to retry" />;
  }

  return (
    <Widget.List layout={Widget.List.Layout.Rows} isLoading={isLoading} actions={cardActions}>
      {emptyState}
      {!error &&
        data?.tasks.slice(0, 12).map((task) => (
          <Widget.List.Item
            key={task.id}
            id={task.id}
            title={removeMarkdown(task.content).trim() || task.content}
            subtitle={showProject ? data.projects.get(task.project_id) : undefined}
            icon={{ value: getPriorityIcon(task), tooltip: `Priority ${mapPriority(task.priority)}` }}
            accessories={dateAccessories(task, data.use12HourFormat)}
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
        ))}
    </Widget.List>
  );
}
