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
import {
  listTodayTasks,
  overdueDaysFromPreference,
  TodayFilter,
  TodayStatus,
  TodayTask,
} from "../lib/api/list-today-tasks";

// A widget list shows at most 12 items.
const LIMIT = 12;
const DAY = 24 * 60 * 60 * 1000;

const emptyTitles: Record<TodayFilter, string> = {
  dueAndFlagged: "Nothing for today",
  due: "Nothing for today",
  flagged: "Nothing flagged",
  inbox: "Inbox is empty",
};

// The OmniFocus perspective that lists the same tasks as the widget.
const perspectives: Record<TodayFilter, string> = {
  dueAndFlagged: "Forecast",
  due: "Forecast",
  flagged: "Flagged",
  inbox: "Inbox",
};

// Circles in OmniFocus's status colors. Flagged-only tasks get a gray circle, and the orange flag icon says they're
// flagged: Raycast's yellow renders as amber in the light theme, too close to orange to tell apart.
const statusStyles: Record<TodayStatus, { color: Color; label: string }> = {
  overdue: { color: Color.Red, label: "Overdue" },
  dueToday: { color: Color.Yellow, label: "Due today" },
  dueSoon: { color: Color.Yellow, label: "Due soon" },
  planned: { color: Color.Blue, label: "Planned" },
  tagged: { color: Color.Yellow, label: "Tagged for today" },
  flagged: { color: Color.SecondaryText, label: "Flagged" },
  inbox: { color: Color.SecondaryText, label: "Inbox" },
};

function startOfDay(date: Date) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  return start;
}

/** Days from today to the date: 0 today, 1 tomorrow, -1 yesterday. */
function daysUntil(date: Date) {
  return Math.round((startOfDay(date).getTime() - startOfDay(new Date()).getTime()) / DAY);
}

/** Short enough for a narrow card: "5 PM", "Today", "Tomorrow", "Yesterday", "Mon" or "Nov 22". */
function formatDate(date: Date) {
  const days = daysUntil(date);
  if (days === 0) {
    // Dates at the very end or start of the day mean "sometime today", not a set time, so they just say "Today".
    const allDay =
      (date.getHours() === 23 && date.getMinutes() === 59) || (date.getHours() === 0 && date.getMinutes() === 0);
    return allDay ? "Today" : date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }
  if (days === 1) {
    return "Tomorrow";
  }
  if (days === -1) {
    return "Yesterday";
  }
  // Only upcoming days get a weekday: a past "Tue" would read like next Tuesday.
  if (days > 1 && days < 7) {
    return date.toLocaleDateString(undefined, { weekday: "short" });
  }
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function fullDate(date: Date) {
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** The circle's tooltip names the status and the project, which isn't shown so the task name gets the row's width. */
function taskIcon(task: TodayTask) {
  const { color, label } = statusStyles[task.status];
  return { value: { source: Icon.Circle, tintColor: color }, tooltip: `${label} · ${task.projectName ?? "Inbox"}` };
}

function accessories(task: TodayTask): Widget.Accessory[] {
  const result: Widget.Accessory[] = [];
  // Every flagged task shows the flag, whatever its circle color.
  if (task.flagged) {
    result.push({ icon: { source: Icon.Flag, tintColor: Color.Orange }, tooltip: "Flagged" });
  }
  // A planned task shows the day it's planned for; any other task shows its due date, if it has one.
  if (task.status === "planned" && task.plannedDate) {
    const planned = new Date(task.plannedDate);
    result.push({ text: formatDate(planned), tooltip: `Planned ${fullDate(planned)}` });
  } else if (task.dueDate) {
    const due = new Date(task.dueDate);
    const overdue = task.status === "overdue";
    result.push({
      text: { value: formatDate(due), color: overdue ? Color.Red : Color.SecondaryText },
      tooltip: `${overdue ? "Was due" : "Due"} ${fullDate(due)}`,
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

  async function complete(task: TodayTask) {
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

  // A failed refresh (a timeout while OmniFocus syncs, say) keeps showing the last list it loaded. With no rows to
  // show, even after an empty list, the error card appears, so "You're all caught up" never hides a failure.
  const tasks = data?.tasks ?? [];
  const failed = error !== undefined && tasks.length === 0;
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
      {failed ? (
        // Any failure lands here: no Pro, Raycast not allowed to control OmniFocus, or a timeout. Refresh retries.
        <Widget.EmptyState title="Couldn't load tasks" subtitle="Needs OmniFocus Pro and automation access" />
      ) : (
        <Widget.EmptyState title={emptyTitles[filter]} subtitle="You're all caught up" />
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
              <Action title="Search Tasks" icon={Icon.MagnifyingGlass} onAction={openSearchTasks} />
              {/* Not second: the second action has a shortcut, and an accidental press shouldn't complete a task. */}
              <Action title="Complete" icon={Icon.CheckCircle} onAction={() => complete(task)} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
