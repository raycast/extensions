import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Image,
  openExtensionPreferences,
  showToast,
  Toast,
  Widget,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { completeFocusFor, FOCUS_STILL_RUNNING } from "../../api/focus";
import {
  editTaskLine,
  groupOf,
  lineEdits,
  listTasks,
  doingTasks,
  taskMarkdown,
  TaskListName,
  today,
  MarkdownTask,
  whenOf,
} from "../../api/tasks.service";
import {
  deadlineColor,
  displayTitle,
  openTaskUrl,
  shortDate,
  showTaskTitle,
  taskKey,
  waitingIcon,
  doingIcon,
} from "./taskUi";
import { useWidgetTasks, WidgetTasks } from "./useWidgetTasks";
import { launchByName } from "./launch";

type WidgetList = Extract<TaskListName, "today" | "inbox" | "waiting">;

const LISTS: Record<WidgetList, { command: string; title: string; empty: string; emptySubtitle: string }> = {
  today: {
    command: "showTodayTasksCommand",
    title: "Today",
    empty: "Nothing due today",
    emptySubtitle: "No overdue or scheduled tasks",
  },
  inbox: {
    command: "showInboxTasksCommand",
    title: "Inbox",
    empty: "Inbox is empty",
    emptySubtitle: "Every task has a date or a project",
  },
  waiting: {
    command: "showWaitingTasksCommand",
    title: "Waiting For",
    empty: "Not waiting on anything",
    emptySubtitle: "Tag a task #waiting to track it here",
  },
};

const openCommand = launchByName;

function accessories(task: MarkdownTask, now: string): Widget.Accessory[] {
  const out: Widget.Accessory[] = [];
  const when = whenOf(task);
  if (task.waiting && when) {
    const color = when <= now ? Color.Orange : undefined;
    out.push({
      icon: { source: Icon.Hourglass, tintColor: color },
      text: shortDate(when),
      tooltip: `Follow up ${when}`,
    });
  }
  if (task.due) {
    const color = deadlineColor(task.due, now);
    out.push({
      icon: { source: Icon.Flag, tintColor: color },
      text: { value: shortDate(task.due), color },
      tooltip: `Deadline ${task.due}`,
    });
  }
  return out;
}

function taskIcon(task: MarkdownTask, now: string): Image.ImageLike {
  if (task.doing) return doingIcon;
  if (task.waiting) return waitingIcon;
  if (groupOf(task, now) === "overdue") return { source: Icon.Circle, tintColor: Color.Red };
  return Icon.Circle;
}

/** Card actions shared by every task widget: open the full list, capture, refresh. */
function CardActions(props: { command: string; title: string; reload: () => Promise<void> }) {
  return (
    <>
      <Action title={`Open ${props.title}`} icon={Icon.List} onAction={() => openCommand(props.command)} />
      <Action title="Capture Task" icon={Icon.Plus} onAction={() => openCommand("captureTaskCommand")} />
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={props.reload} />
    </>
  );
}

function ErrorState(props: { error: string }) {
  return <Widget.EmptyState title="Couldn't load tasks" subtitle={props.error} />;
}

function errorActions(data: WidgetTasks) {
  return (
    <ActionPanel>
      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={data.reload} />
    </ActionPanel>
  );
}

/** A widget listing the open tasks of one Things-style list (up to 12, overdue first). */
export function TaskListWidget(props: { list: WidgetList }) {
  const data = useWidgetTasks();
  const { settings, root, tasks, error, isLoading, reload } = data;
  const meta = LISTS[props.list];
  const now = today();
  // A card shows at most 12 items; the rest are dropped with a warning, so cut them here.
  // The doing task leads every task widget, whatever list it is in; counts elsewhere leave it where it is.
  const items = error
    ? []
    : [
        ...doingTasks(tasks),
        ...listTasks(tasks, props.list, settings.inboxNotePath, now).filter((t) => !t.doing),
      ].slice(0, 12);

  async function complete(task: MarkdownTask) {
    if (!root) return;
    await editTaskLine(root.path, task, (l) => lineEdits.complete(l, now));
    try {
      await completeFocusFor(task);
      await showToast({ style: Toast.Style.Success, title: "Marked as Completed", message: displayTitle(task) });
    } catch (error) {
      await showFailureToast(error, { title: FOCUS_STILL_RUNNING });
    }
    await reload();
  }

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        error ? (
          errorActions(data)
        ) : (
          <ActionPanel>
            <CardActions command={meta.command} title={meta.title} reload={reload} />
          </ActionPanel>
        )
      }
    >
      {items.map((task) => (
        <Widget.List.Item
          key={taskKey(task)}
          id={taskKey(task)}
          title={displayTitle(task)}
          subtitle={task.note}
          icon={taskIcon(task, now)}
          accessories={accessories(task, now)}
          actions={
            <ActionPanel>
              {root && <Action.Open title={showTaskTitle()} target={openTaskUrl(root, task)} icon={Icon.Eye} />}
              <Action title="Complete Task" icon={Icon.CheckCircle} onAction={() => complete(task)} />
              <Action.CopyToClipboard title="Copy Task" content={taskMarkdown(task)} />
              <ActionPanel.Section>
                <CardActions command={meta.command} title={meta.title} reload={reload} />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}
      {error ? <ErrorState error={error} /> : <Widget.EmptyState title={meta.empty} subtitle={meta.emptySubtitle} />}
    </Widget.List>
  );
}

/** A widget counting overdue, today, inbox and waiting tasks; each stat opens its list. */
export function TaskSummaryWidget() {
  const data = useWidgetTasks();
  const { settings, tasks, error, isLoading, reload } = data;
  const now = today();
  const count = (list: TaskListName) => listTasks(tasks, list, settings.inboxNotePath, now);
  const todayTasks = count("today");
  const overdue = todayTasks.filter((t) => groupOf(t, now) === "overdue").length;

  const stats: { id: string; title: string; value: number; color?: Color; command: string; tooltip: string }[] = [
    {
      id: "overdue",
      title: "Overdue",
      value: overdue,
      color: overdue > 0 ? Color.Red : undefined,
      command: "showTodayTasksCommand",
      tooltip: "Tasks past their deadline",
    },
    {
      id: "today",
      title: "Today",
      value: todayTasks.length - overdue,
      color: Color.Yellow,
      command: "showTodayTasksCommand",
      tooltip: "Scheduled for today or due today",
    },
    {
      id: "inbox",
      title: "Inbox",
      value: count("inbox").length,
      color: Color.Blue,
      command: "showInboxTasksCommand",
      tooltip: "Undated tasks in the inbox note",
    },
    {
      id: "waiting",
      title: "Waiting For",
      value: count("waiting").length,
      color: Color.Orange,
      command: "showWaitingTasksCommand",
      tooltip: "Tasks tagged #waiting",
    },
  ];

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        error ? (
          errorActions(data)
        ) : (
          <ActionPanel>
            <CardActions command="showTodayTasksCommand" title="Today" reload={reload} />
          </ActionPanel>
        )
      }
    >
      {!error &&
        stats.map((s) => (
          <Widget.Stats.Item
            key={s.id}
            id={s.id}
            title={s.title}
            value={String(s.value)}
            color={s.color}
            tooltip={s.tooltip}
            actions={
              <ActionPanel>
                <Action title={`Open ${s.title}`} icon={Icon.List} onAction={() => openCommand(s.command)} />
                <Action title="Capture Task" icon={Icon.Plus} onAction={() => openCommand("captureTaskCommand")} />
                <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={reload} />
              </ActionPanel>
            }
          />
        ))}
      {error ? <ErrorState error={error} /> : <Widget.EmptyState title="No tasks" />}
    </Widget.Stats>
  );
}
