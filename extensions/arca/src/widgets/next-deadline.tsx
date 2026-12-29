import { Color, Widget } from "@raycast/api";
import { formatBucketDate, isDone, Task, taskDeadlineTimestamp, taskDueDateStr, taskStartDateStr } from "../shared";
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

  if (error) {
    return (
      <Widget.Timer isLoading={false} title="Next Deadline" actions={<SetupActionPanel primary="configure" />}>
        <Widget.EmptyState title="Couldn't load deadlines" subtitle={error} />
      </Widget.Timer>
    );
  }

  const openTasks = (data?.tasks ?? []).filter((task) => !isDone(task));
  const overdueCount = openTasks.filter((task) => {
    const dueStr = taskDueDateStr(task);
    return dueStr != null && dueStr < todayStr;
  }).length;

  const now = Date.now();
  const deadlines = openTasks
    .map((task) => {
      const dateStr = taskDueDateStr(task) ?? taskStartDateStr(task);
      const isDue = taskDueDateStr(task) != null;
      const end = taskDeadlineTimestamp(task);
      return { task, dateStr, isDue, end };
    })
    .filter(
      (entry): entry is { task: Task; dateStr: string; isDue: boolean; end: number } =>
        entry.dateStr != null && entry.end != null && entry.end > now,
    )
    .sort((a, b) => a.end - b.end);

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
      subtitle={next ? `${next.isDue ? "Due" : "Starts"} ${dateLabel}` : undefined}
      endsAt={next ? new Date(next.end) : undefined}
      duration={duration}
      color={color}
      actions={
        next ? (
          <TaskActionPanel task={next.task} slugMap={data!.slugMap} apiKey={apiKey} includeWidgetActions />
        ) : (
          <SetupActionPanel />
        )
      }
    >
      <Widget.EmptyState
        title="No upcoming deadlines"
        subtitle={
          overdueCount > 0
            ? `${overdueCount} overdue task${overdueCount === 1 ? "" : "s"} need attention.`
            : "Nothing due or starting ahead."
        }
      />
    </Widget.Timer>
  );
}
