import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  open,
  showToast,
  Toast,
  Widget,
} from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { completeTask } from "../lib/api/complete.task";
import { listTodayTasks, overdueDaysFromPreference, TodayFilter } from "../lib/api/list-today-tasks";
import { OmniFocusTask } from "../lib/types/task";

// A widget list shows at most 12 items.
const LIMIT = 12;
const DAY = 24 * 60 * 60 * 1000;

function emptyTitle(filter: TodayFilter, includeDueSoon: boolean) {
  const due = includeDueSoon ? "due soon" : "due today";
  return filter === "flagged" ? "Nothing flagged" : filter === "due" ? `Nothing ${due}` : `Nothing ${due} or flagged`;
}

// The OmniFocus perspective that lists the same tasks as the widget.
const perspectives: Record<TodayFilter, string> = {
  dueAndFlagged: "Forecast",
  due: "Forecast",
  flagged: "Flagged",
};

function startOfDay(date: Date) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  return start;
}

function isOverdue(task: OmniFocusTask) {
  return Boolean(task.dueDate) && new Date(task.dueDate!) < new Date();
}

/** Days from today to the due date: 0 today, 1 tomorrow, -1 yesterday. */
function daysUntil(due: Date) {
  return Math.round((startOfDay(due).getTime() - startOfDay(new Date()).getTime()) / DAY);
}

/** Short enough for a narrow card: "5 PM", "Today", "Tomorrow", "Yesterday", "Mon" or "Nov 22". */
function formatDue(due: Date) {
  const days = daysUntil(due);
  if (days === 0) {
    // Tasks due at the end of the day, OmniFocus's usual default due time, just say "Today".
    const endOfDay =
      (due.getHours() === 23 && due.getMinutes() === 59) || (due.getHours() === 0 && due.getMinutes() === 0);
    return endOfDay ? "Today" : due.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }
  if (days === 1) {
    return "Tomorrow";
  }
  if (days === -1) {
    return "Yesterday";
  }
  if (Math.abs(days) < 7) {
    return due.toLocaleDateString(undefined, { weekday: "short" });
  }
  return due.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/**
 * A circle in OmniFocus's status colors: red when overdue, yellow when due today or soon, orange when flagged. Its
 * tooltip names the status and the project, which isn't shown as a subtitle so the task name gets the row's width.
 */
function taskIcon(task: OmniFocusTask) {
  const [tintColor, status] = isOverdue(task)
    ? [Color.Red, "Overdue"]
    : task.dueDate
      ? [Color.Yellow, daysUntil(new Date(task.dueDate)) === 0 ? "Due today" : "Due soon"]
      : [Color.Orange, "Flagged"];
  return { value: { source: Icon.Circle, tintColor }, tooltip: `${status} · ${task.projectName ?? "Inbox"}` };
}

function accessories(task: OmniFocusTask): Widget.Accessory[] {
  const result: Widget.Accessory[] = [];
  // A flagged task that's also due keeps its flag; otherwise the orange circle already says it.
  if (task.flagged && task.dueDate) {
    result.push({ icon: { source: Icon.Flag, tintColor: Color.Orange }, tooltip: "Flagged" });
  }
  if (task.dueDate) {
    const due = new Date(task.dueDate);
    const overdue = isOverdue(task);
    result.push({
      text: { value: formatDue(due), color: overdue ? Color.Red : Color.SecondaryText },
      tooltip: `${overdue ? "Was due" : "Due"} ${due.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}`,
    });
  }
  return result;
}

function openSearchTasks() {
  return launchCommand({ name: "list-tasks", type: LaunchType.UserInitiated });
}

export default function Today() {
  const { show, overdueLimit, includeDueSoon = false } = getPreferenceValues<Preferences.Widgets.Today>();
  const filter = (show ?? "dueAndFlagged") as TodayFilter;
  const options = { filter, limit: LIMIT, overdueDays: overdueDaysFromPreference(overdueLimit), includeDueSoon };
  const { data, isLoading, error, revalidate, mutate } = useCachedPromise(listTodayTasks, [options], {
    // Errors are shown in the empty state instead of a toast: widgets can't show toasts on their own.
    onError: () => {},
  });

  async function complete(task: OmniFocusTask) {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Completing task…" });
    try {
      // The row disappears right away; it comes back if completing fails.
      await mutate(completeTask(task.id), {
        optimisticUpdate: (current) => current && { ...current, tasks: current.tasks.filter((t) => t.id !== task.id) },
      });
      toast.style = Toast.Style.Success;
      toast.title = "Task completed!";
    } catch (e) {
      await showFailureToast(e, { title: "Couldn't complete the task" });
    }
  }

  if (data && !data.isRunning) {
    return (
      <Widget.List
        isLoading={isLoading}
        layout={Widget.List.Layout.Rows}
        actions={
          <ActionPanel>
            <Action title="Open OmniFocus" icon={Icon.AppWindow} onAction={() => open("omnifocus:///")} />
            <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
          </ActionPanel>
        }
      >
        <Widget.EmptyState title="OmniFocus isn't open" subtitle="Open it to see your tasks here" />
      </Widget.List>
    );
  }

  const tasks = error ? [] : (data?.tasks ?? []);
  const perspective = perspectives[filter];

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action
            title={`Open ${perspective} in OmniFocus`}
            icon={Icon.AppWindow}
            onAction={() => open(`omnifocus:///perspective/${perspective}`)}
          />
          <Action title="Search Tasks" icon={Icon.MagnifyingGlass} onAction={openSearchTasks} />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      {error ? (
        <Widget.EmptyState title="Couldn't load tasks" subtitle="Automation needs OmniFocus Pro" />
      ) : (
        <Widget.EmptyState title={emptyTitle(filter, includeDueSoon)} subtitle="You're all caught up" />
      )}
      {tasks.map((task) => (
        <Widget.List.Item
          key={task.id}
          id={task.id}
          title={task.name}
          icon={taskIcon(task)}
          accessories={accessories(task)}
          actions={
            <ActionPanel>
              <Action title="Open in OmniFocus" icon={Icon.Eye} onAction={() => open(`omnifocus:///task/${task.id}`)} />
              <Action title="Complete" icon={Icon.CheckCircle} onAction={() => complete(task)} />
              <Action title="Search Tasks" icon={Icon.MagnifyingGlass} onAction={openSearchTasks} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
