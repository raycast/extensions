import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  getPreferenceValues,
  Icon,
  showToast,
  Toast,
  Widget,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { daysOverdue, getMyDay, groupMyDay, markTaskComplete, MyDayEvent, MyDayTask } from "../lib/my-day";
import { openOrgToPage, openRecordInOrg } from "../lib/sfdx";
import { describeWidgetError, openManageOrgs, resolveWidgetOrg, runWidgetAction } from "../lib/widget-org";

// Rows come in columns of three, up to three columns on a full-width card, so nine fill it.
const MAX_ITEMS = 9;
// Rows are narrow: a short title leaves room for the time on the right.
const TITLE_MAX = 40;
const SUBTITLE_MAX = 40;

async function loadMyDay(preferredOrg?: string) {
  const { org, target, label } = await resolveWidgetOrg(preferredOrg);
  const day = await getMyDay(target, org.username);
  return { target, label, username: org.username, ...day };
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

function timeOf(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hour12: false });
}

function isSameLocalDay(iso: string, now: Date): boolean {
  const d = new Date(iso);
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
}

/** "14:00", "All day", "Until 11:00" or "Ongoing" for an event running today. */
export function eventWhen(event: MyDayEvent, now: Date = new Date()): string {
  if (event.isAllDay) return "All day";
  const startsToday = isSameLocalDay(event.start, now);
  if (startsToday) return timeOf(event.start);
  // Started on an earlier day (multi-day event).
  return isSameLocalDay(event.end, now) ? `Until ${timeOf(event.end)}` : "Ongoing";
}

export function eventSubtitle(event: MyDayEvent, now: Date = new Date()): string {
  const where = event.relatedName || event.location;
  return [eventWhen(event, now), where && truncate(where, SUBTITLE_MAX)].filter(Boolean).join(" · ");
}

function eventTooltip(event: MyDayEvent): string {
  if (event.isAllDay) {
    const range = event.endDate && event.endDate !== event.startDate ? `${event.startDate} to ${event.endDate}` : "";
    return ["All-day event", range].filter(Boolean).join(", ");
  }
  const fmt = (iso: string) =>
    new Date(iso).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false });
  return `${fmt(event.start)} – ${fmt(event.end)}${event.location ? ` · ${event.location}` : ""}`;
}

interface ItemContext {
  target: string;
  username: string;
  revalidate: () => void;
}

function openRecord(target: string, objectType: "Task" | "Event", id: string) {
  return () => runWidgetAction("Couldn't open the record", () => openRecordInOrg(target, objectType, id));
}

function completeTask(task: MyDayTask, { target, username, revalidate }: ItemContext) {
  return () =>
    runWidgetAction("Couldn't mark the task complete", async () => {
      const confirmed = await confirmAlert({
        title: `Mark "${truncate(task.subject, TITLE_MAX)}" complete?`,
        message: "This closes the task in Salesforce.",
        icon: { source: Icon.CheckCircle, tintColor: Color.Green },
        primaryAction: { title: "Mark Complete", style: Alert.ActionStyle.Default },
      });
      if (!confirmed) return;
      await markTaskComplete(target, username, task.id);
      await showToast({ style: Toast.Style.Success, title: "Task completed", message: task.subject });
      revalidate();
    });
}

/** Lateness or due-day text shown at the end of a task row. */
export function taskWhen(overdueDays: number): string {
  return overdueDays > 0 ? `${overdueDays}d late` : "Today";
}

function TaskItem({ task, overdueDays, context }: { task: MyDayTask; overdueDays: number; context: ItemContext }) {
  const overdue = overdueDays > 0;
  // Ring colour: red when overdue, orange for high priority due today, grey otherwise.
  const ringColor = overdue ? Color.Red : task.isHighPriority ? Color.Orange : Color.SecondaryText;
  const tooltip = [
    overdue ? `Due ${task.activityDate}` : "Due today",
    task.relatedName,
    task.status,
    task.priority && `${task.priority} priority`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Widget.List.Item
      id={`task-${task.id}`}
      title={truncate(task.subject, TITLE_MAX)}
      accessories={[
        {
          text: overdue ? { value: taskWhen(overdueDays), color: Color.Red } : taskWhen(overdueDays),
          tooltip,
        },
      ]}
      icon={{ value: { source: Icon.Circle, tintColor: ringColor }, tooltip }}
      actions={
        <ActionPanel>
          <Action title="Open Task" icon={Icon.Globe} onAction={openRecord(context.target, "Task", task.id)} />
          <Action.CopyToClipboard title="Copy Subject" content={task.subject} />
          {/* Changes go last, so the secondary action only reads. */}
          <ActionPanel.Section>
            <Action title="Mark Complete" icon={Icon.CheckCircle} onAction={completeTask(task, context)} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

function EventItem({ event, target, now }: { event: MyDayEvent; target: string; now: Date }) {
  return (
    <Widget.List.Item
      id={`event-${event.id}`}
      title={truncate(event.subject, TITLE_MAX)}
      accessories={[{ text: eventWhen(event, now), tooltip: eventSubtitle(event, now) }]}
      icon={{ value: { source: Icon.CircleFilled, tintColor: Color.Blue }, tooltip: eventTooltip(event) }}
      actions={
        <ActionPanel>
          <Action title="Open Event" icon={Icon.Globe} onAction={openRecord(target, "Event", event.id)} />
          <Action.CopyToClipboard title="Copy Subject" content={event.subject} />
        </ActionPanel>
      }
    />
  );
}

type Entry =
  | { kind: "task"; task: MyDayTask; overdueDays: number }
  | { kind: "event"; event: MyDayEvent }
  | { kind: "more"; count: number; plus: boolean }
  | { kind: "warning"; what: "tasks" | "events" };

/**
 * The tiles to show, in order, within MAX_ITEMS. When something is cut, the last slot becomes
 * an "N more" tile, and a failed half (tasks or events) gets a warning tile ahead of it.
 */
export function buildEntries(
  data: {
    tasks: MyDayTask[];
    events: MyDayEvent[];
    tasksTruncated: boolean;
    eventsTruncated: boolean;
    tasksError?: string;
    eventsError?: string;
  },
  now: Date = new Date(),
  maxItems = MAX_ITEMS,
): Entry[] {
  const groups = groupMyDay(data, now);
  const content: Entry[] = [
    ...groups.overdue.map((task) => ({
      kind: "task" as const,
      task,
      overdueDays: daysOverdue(task.activityDate, now),
    })),
    ...groups.events.map((event) => ({ kind: "event" as const, event })),
    ...groups.dueToday.map((task) => ({ kind: "task" as const, task, overdueDays: 0 })),
  ];
  const warnings: Entry[] = [];
  if (data.tasksError) warnings.push({ kind: "warning", what: "tasks" });
  if (data.eventsError) warnings.push({ kind: "warning", what: "events" });

  const room = Math.max(1, maxItems - warnings.length);
  const plus = data.tasksTruncated || data.eventsTruncated;
  if (content.length <= room && !plus) return [...content, ...warnings];
  const shown = content.slice(0, Math.max(0, room - 1));
  return [...shown, ...warnings, { kind: "more", count: content.length - shown.length, plus }];
}

export default function MyDayWidget() {
  const { org: preferredOrg } = getPreferenceValues<Preferences.Widgets.MyDay>();
  const { data, error, isLoading, revalidate } = useCachedPromise(loadMyDay, [preferredOrg], {
    // Widgets render failures as an EmptyState, not a toast.
    onError: () => undefined,
  });

  if (error && !isLoading) {
    const { title, subtitle } = describeWidgetError(error, preferredOrg);
    return (
      <Widget.List
        layout="rows"
        isLoading={false}
        actions={
          <ActionPanel>
            <Action title="Manage Salesforce Orgs" icon={Icon.Cloud} onAction={openManageOrgs} />
          </ActionPanel>
        }
      >
        <Widget.EmptyState title={title} subtitle={subtitle} />
      </Widget.List>
    );
  }

  if (!data) {
    return (
      <Widget.List layout="rows" isLoading={isLoading}>
        <Widget.EmptyState title="My Day" subtitle="Loading…" />
      </Widget.List>
    );
  }

  const { target, username, label } = data;
  const now = new Date();
  const context: ItemContext = { target, username, revalidate };
  const openHome = () => runWidgetAction("Couldn't open Salesforce", () => openOrgToPage(target, "home"));
  const entries = buildEntries(data, now);
  const nothingDue = entries.length === 0;
  const shownTasks = entries.flatMap((entry) => (entry.kind === "task" ? [entry.task] : []));

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action title="Open Salesforce Home" icon={Icon.House} onAction={openHome} />
          {shownTasks.length > 0 ? (
            // Right-clicking a card that shows several rows opens this menu, not a row's, so Mark Complete
            // is also offered here, one entry per task.
            <ActionPanel.Submenu title="Mark Complete" icon={Icon.CheckCircle}>
              {shownTasks.map((task) => (
                <Action
                  key={task.id}
                  title={truncate(task.subject, TITLE_MAX)}
                  onAction={completeTask(task, context)}
                />
              ))}
            </ActionPanel.Submenu>
          ) : null}
        </ActionPanel>
      }
    >
      {nothingDue ? (
        <Widget.List.Item
          id="nothing-due"
          title="Nothing due today"
          icon={{ value: { source: Icon.CheckCircle, tintColor: Color.Green }, tooltip: `Nothing due in ${label}` }}
          actions={
            <ActionPanel>
              <Action title="Open Salesforce Home" icon={Icon.House} onAction={openHome} />
            </ActionPanel>
          }
        />
      ) : (
        entries.map((entry) => {
          switch (entry.kind) {
            case "task":
              return (
                <TaskItem key={entry.task.id} task={entry.task} overdueDays={entry.overdueDays} context={context} />
              );
            case "event":
              return <EventItem key={entry.event.id} event={entry.event} target={target} now={now} />;
            case "warning":
              return (
                <Widget.List.Item
                  key={`warning-${entry.what}`}
                  id={`warning-${entry.what}`}
                  title={`Couldn't load ${entry.what}`}
                  accessories={[{ text: { value: "Retry", color: Color.Orange } }]}
                  icon={{ source: Icon.Warning, tintColor: Color.Orange }}
                  actions={
                    <ActionPanel>
                      <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
                    </ActionPanel>
                  }
                />
              );
            case "more":
              return (
                <Widget.List.Item
                  key="more"
                  id="more"
                  title={`${entry.count}${entry.plus ? "+" : ""} more`}
                  icon={{ source: Icon.Ellipsis, tintColor: Color.SecondaryText }}
                  actions={
                    <ActionPanel>
                      <Action title="Open Salesforce Home" icon={Icon.House} onAction={openHome} />
                    </ActionPanel>
                  }
                />
              );
          }
        })
      )}
      <Widget.EmptyState title="Nothing due today" subtitle={label} />
    </Widget.List>
  );
}
