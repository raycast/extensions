import { Widget } from "@raycast/api";
import { formatBucketDate, isDone, Task, taskDueDateStr, taskStartDateStr } from "../shared";
import { SetupActionPanel, todayStrings, useArcaTasks } from "../widget-shared";

export default function TodayWidget() {
  const { data, error, isLoading } = useArcaTasks();
  const { todayStr } = todayStrings();

  if (isLoading) {
    return (
      <Widget.Status isLoading title="Checking your day…" subtitle="Loading tasks" actions={<SetupActionPanel />} />
    );
  }

  const openTasks = (data?.tasks ?? []).filter((task) => !isDone(task));

  if (error && openTasks.length === 0) {
    return (
      <Widget.Status
        isLoading={false}
        title="Couldn't load tasks"
        subtitle={error}
        actions={<SetupActionPanel primary="configure" />}
      />
    );
  }

  const overdue = openTasks.filter((task) => {
    const dueStr = taskDueDateStr(task);
    return dueStr != null && dueStr < todayStr;
  });
  const dueToday = openTasks.filter((task) => taskDueDateStr(task) === todayStr);
  const startingToday = openTasks.filter((task) => {
    const dueStr = taskDueDateStr(task);
    const startStr = taskStartDateStr(task);
    return startStr === todayStr && (!dueStr || dueStr > todayStr);
  });

  const upcoming = openTasks
    .filter((task) => {
      const dueStr = taskDueDateStr(task);
      const startStr = taskStartDateStr(task);
      return !(startStr === todayStr && (!dueStr || dueStr > todayStr));
    })
    .map((task) => {
      const candidates = [taskDueDateStr(task), taskStartDateStr(task)]
        .filter((dateStr): dateStr is string => !!dateStr && dateStr > todayStr)
        .sort();
      return { task, dateStr: candidates[0] ?? null };
    })
    .filter((entry): entry is { task: Task; dateStr: string } => entry.dateStr != null)
    .sort((a, b) => a.dateStr.localeCompare(b.dateStr));
  const inProgress = openTasks.filter((task) => task.status?.category === "in_progress").length;

  const attentionParts: string[] = [];
  if (overdue.length > 0) attentionParts.push(`${overdue.length} overdue`);
  if (dueToday.length > 0) attentionParts.push(`${dueToday.length} due today`);
  if (startingToday.length > 0) attentionParts.push(`${startingToday.length} starting today`);

  let title: string;
  let subtitle: string;

  if (attentionParts.length > 0) {
    title = attentionParts.join(" · ");
    const details: string[] = [];
    if (inProgress > 0) details.push(`${inProgress} in progress`);
    if (upcoming.length > 0) details.push(`${upcoming.length} upcoming`);
    subtitle = details.length > 0 ? details.join(" · ") : "No upcoming tasks";
  } else {
    title = "Nothing due today";
    if (upcoming.length > 0) {
      const next = upcoming[0];
      subtitle = `Next: ${next.task.title} · ${formatBucketDate(next.dateStr)}`;
    } else if (inProgress > 0) {
      subtitle = `${inProgress} in progress`;
    } else {
      subtitle = "No tasks planned";
    }
  }

  if (error) subtitle = `${subtitle} · ${error}`;

  return (
    <Widget.Status
      isLoading={false}
      title={title}
      subtitle={subtitle}
      actions={error ? <SetupActionPanel primary="configure" /> : <SetupActionPanel />}
    />
  );
}
