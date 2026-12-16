import {
  Action,
  ActionPanel,
  Color,
  Icon,
  LaunchType,
  Widget,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { isAxiosError } from "axios";
import { format, parseISO } from "date-fns";
import { useEffect } from "react";
import removeMarkdown from "remove-markdown";

import type { Task } from "../api";
import { isOverdue, parseDay } from "../helpers/dates";
import { getPriorityIcon, mapPriority } from "../helpers/priorities";
import { getTaskUrl } from "../helpers/tasks";
import { createTodoistApi, todoist } from "../helpers/withTodoistApi";

async function loadTasks() {
  // The command wrapper can start interactive OAuth. A widget may only do that from an action.
  let token = todoist.personalAccessToken;
  if (!token) {
    const stored = await todoist.client.getTokens();
    if (!stored?.accessToken || (stored.expiresIn !== undefined && stored.isExpired())) return null;
    token = stored.accessToken;
  }

  const { data } = await createTodoistApi(token).get<{ results: Task[] }>("/tasks/filter", {
    params: { query: "(today | overdue | deadline before: tomorrow) & !assigned to: others", lang: "en", limit: 12 },
    timeout: 10000,
  });
  return data.results;
}

function dateAccessories(task: Task): Widget.Accessory[] {
  const due = task.due?.date;
  const deadline = task.deadline?.date;
  const showDeadline = deadline && (!due || deadline === due || parseDay(deadline) < parseDay(due));
  const date = showDeadline ? deadline : due;
  if (!date) return [];

  const overdue = isOverdue(date);
  if (!overdue && !showDeadline && !date.includes("T")) return [];
  const value = overdue ? format(parseISO(date), "MMM d") : showDeadline ? "Today" : format(parseISO(date), "HH:mm");
  return [
    {
      icon: showDeadline ? Icon.BullsEye : undefined,
      text: { value, color: overdue ? Color.Red : undefined },
      tooltip: `${showDeadline ? "Deadline" : "Due"} ${value}${overdue ? " (overdue)" : ""}`,
    },
  ];
}

function openView(view: string) {
  return launchCommand({ name: "home", type: LaunchType.UserInitiated, context: { view } });
}

export default function Today() {
  const { data: tasks, isLoading, error, revalidate } = usePromise(loadTasks);
  const status = isAxiosError(error) ? error.response?.status : undefined;
  const rejected = status === 401 || status === 403;
  const signedOut = tasks === null || (status === 401 && !todoist.personalAccessToken);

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
      const expired = stored.expiresIn !== undefined && stored.isExpired() && !stored.refreshToken;
      const denied =
        isAxiosError(error) && error.config?.headers.get("Authorization") === `Bearer ${stored.accessToken}`;
      if (expired || denied) await todoist.client.removeTokens();
    }
    await todoist.authorize();
    await revalidate();
  }

  let action = <Action title="Open Today" icon={Icon.Calendar} onAction={() => openView("today")} />;
  let emptyState = <Widget.EmptyState title="All caught up" subtitle="Nothing due today" />;
  if (signedOut) {
    action = <Action title="Sign in to Todoist" icon={Icon.Person} onAction={signIn} />;
    emptyState = <Widget.EmptyState title="Sign in to Todoist" subtitle="Press Enter to sign in" />;
  } else if (rejected) {
    action = <Action title="Configure Todoist" icon={Icon.Gear} onAction={openExtensionPreferences} />;
    emptyState = <Widget.EmptyState title="Access denied" subtitle="Check your Todoist account or token" />;
  } else if (error) {
    action = <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />;
    emptyState = <Widget.EmptyState title="Couldn't load tasks" subtitle="Press Enter to retry" />;
  }

  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {action}
          {tasks && <Action title="Refresh Tasks" icon={Icon.ArrowClockwise} onAction={revalidate} />}
        </ActionPanel>
      }
    >
      {emptyState}
      {tasks?.map((task) => (
        <Widget.List.Item
          key={task.id}
          id={task.id}
          title={removeMarkdown(task.content).trim() || task.content}
          icon={{ value: getPriorityIcon(task), tooltip: `Priority ${mapPriority(task.priority)}` }}
          accessories={dateAccessories(task)}
          actions={
            <ActionPanel>
              <Action title="Open Task" icon={Icon.RaycastLogoNeg} onAction={() => openView(`task_${task.id}`)} />
              <Action.OpenInBrowser title="Open in Todoist" url={getTaskUrl(task.id)} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
