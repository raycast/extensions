import { Color, Widget } from "@raycast/api";
import {
  formatBucketDate,
  isDone,
  Task,
  taskDueDateStr,
  taskDueTimestamp,
  taskStartDateStr,
  taskStartTimestamp,
} from "../shared";
import { SetupActionPanel, TaskActionPanel, todayStrings, useArcaTasks } from "../widget-shared";

const HOUR_MS = 3_600_000;

export default function NextDeadlineWidget() {
  const { apiKey, data, error, isLoading } = useArcaTasks();
  const { todayStr } = todayStrings();

  if (isLoading) {
    return (
      <Widget.Timer isLoading title="Next Deadline" actions={<SetupActionPanel />}>
        <Widget.EmptyState title="Loading deadlines" />
      </Widget.Timer>
    );
  }

  const openTasks = (data?.tasks ?? []).filter((task) => !isDone(task));
  const overdueCount = openTasks.filter((task) => {
    const dueStr = taskDueDateStr(task);
    return dueStr != null && dueStr < todayStr;
  }).length;

  const now = Date.now();
  const deadlines: Array<{ task: Task; dateStr: string; isDue: boolean; end: number }> = [];
  for (const task of openTasks) {
    const dueStr = taskDueDateStr(task);
    const dueEnd = taskDueTimestamp(task);
    if (dueStr && dueEnd != null && dueEnd > now) {
      deadlines.push({ task, dateStr: dueStr, isDue: true, end: dueEnd });
    }
    const startStr = taskStartDateStr(task);
    const startEnd = taskStartTimestamp(task);
    if (startStr && startEnd != null && startEnd > now && startEnd !== dueEnd) {
      deadlines.push({ task, dateStr: startStr, isDue: false, end: startEnd });
    }
  }
  deadlines.sort((a, b) => a.end - b.end);

  const next = deadlines[0];
  const remaining = next ? next.end - now : 0;
  const color = next
    ? remaining <= HOUR_MS
      ? Color.Red
      : remaining <= 24 * HOUR_MS
        ? Color.Orange
        : undefined
    : undefined;
  const created = next ? new Date(next.task.created_at).getTime() : Number.NaN;
  const duration = next && Number.isFinite(created) && next.end > created ? next.end - created : undefined;
  const dateLabel = next ? formatBucketDate(next.dateStr) : "";

  return (
    <Widget.Timer
      isLoading={false}
      title={next ? next.task.title : "Next Deadline"}
      subtitle={next ? `${next.isDue ? "Due" : "Starts"} ${dateLabel}${error ? ` · ${error}` : ""}` : undefined}
      endsAt={next ? new Date(next.end) : undefined}
      duration={duration}
      color={color}
      actions={
        next ? (
          <TaskActionPanel task={next.task} slugMap={data!.slugMap} apiKey={apiKey} includeWidgetActions />
        ) : error ? (
          <SetupActionPanel primary="configure" />
        ) : (
          <SetupActionPanel />
        )
      }
    >
      <Widget.EmptyState
        title={error ? "Couldn't load deadlines" : "No upcoming deadlines"}
        subtitle={
          error ??
          (overdueCount > 0
            ? `${overdueCount} overdue task${overdueCount === 1 ? "" : "s"} need attention.`
            : "Nothing due or starting ahead.")
        }
      />
    </Widget.Timer>
  );
}
