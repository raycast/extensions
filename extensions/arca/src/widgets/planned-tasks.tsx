import { getPreferenceValues, Widget } from "@raycast/api";
import { addDaysToDateStr, getTaskBucket, isDone, Task, taskDueDateStr, taskRef } from "../shared";
import {
  priorityIcon,
  priorityRank,
  SetupActionPanel,
  statusAccessory,
  TaskActionPanel,
  TaskListCardActions,
  taskDateAccessory,
  todayStrings,
  useArcaTasks,
} from "../widget-shared";

export default function PlannedTasksWidget() {
  const { apiKey, data, error, isLoading } = useArcaTasks();
  const { daysAhead, showDate, showStatus, showTaskId } = getPreferenceValues<Preferences.Widgets.PlannedTasks>();
  const { todayStr, tomorrowStr } = todayStrings();

  const windowDays = daysAhead === "all" ? null : Number(daysAhead);
  const limitDate = windowDays != null && Number.isFinite(windowDays) ? addDaysToDateStr(todayStr, windowDays) : null;

  const tasks = (data?.tasks ?? [])
    .filter((task) => !isDone(task))
    .map((task) => {
      const bucket = getTaskBucket(task, todayStr, tomorrowStr);
      if (bucket === "no_due_date") return null;
      const dateStr =
        bucket === "overdue"
          ? (taskDueDateStr(task) ?? todayStr)
          : bucket === "today"
            ? todayStr
            : bucket === "tomorrow"
              ? tomorrowStr
              : bucket;
      return { task, dateStr };
    })
    .filter((entry): entry is { task: Task; dateStr: string } => entry != null)
    .filter(({ dateStr }) => limitDate == null || dateStr <= limitDate)
    .sort(
      (a, b) =>
        a.dateStr.localeCompare(b.dateStr) || priorityRank(a.task) - priorityRank(b.task) || a.task.id - b.task.id,
    )
    .slice(0, 12);

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={error ? <SetupActionPanel primary="configure" /> : <TaskListCardActions />}
    >
      {error ? (
        <Widget.EmptyState title="Couldn't load planned tasks" subtitle={error} />
      ) : tasks.length === 0 ? (
        <Widget.EmptyState
          title="Nothing planned"
          subtitle={
            windowDays == null
              ? "No overdue or planned tasks assigned to you."
              : `No overdue or planned tasks in the next ${windowDays} days.`
          }
        />
      ) : (
        tasks.map(({ task }) => {
          const accessories: Widget.Accessory[] = [];
          const dateAccessory = taskDateAccessory(task, todayStr, tomorrowStr);
          const statusAcc = statusAccessory(task);
          if (showDate && dateAccessory) accessories.push(dateAccessory);
          if (showStatus && statusAcc) accessories.push(statusAcc);

          return (
            <Widget.List.Item
              key={task.id}
              id={String(task.id)}
              title={task.title}
              subtitle={showTaskId && data ? taskRef(task, data.slugMap) : undefined}
              icon={priorityIcon(task)}
              accessories={accessories}
              actions={<TaskActionPanel task={task} slugMap={data?.slugMap ?? new Map()} apiKey={apiKey} />}
            />
          );
        })
      )}
    </Widget.List>
  );
}
