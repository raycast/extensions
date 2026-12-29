import { getPreferenceValues, Widget } from "@raycast/api";
import { addDaysToDateStr, getTaskBucket, isDone, Task, taskDueDateStr, taskRef, taskStartDateStr } from "../shared";
import {
  errorAccessory,
  MyTasksCardActions,
  priorityIcon,
  priorityRank,
  SetupActionPanel,
  statusAccessory,
  TaskActionPanel,
  taskDateAccessory,
  todayStrings,
  useArcaTasks,
} from "../widget-shared";

const PRIORITY_LABELS: Record<string, string> = {
  urgent: "Urgent",
  high: "High",
  medium: "Medium",
  low: "Low",
  none: "No priority",
};

function urgencyRank(task: Task, todayStr: string, tomorrowStr: string): number {
  const bucket = getTaskBucket(task, todayStr, tomorrowStr);
  if (bucket === "overdue") return 0;
  if (bucket === "today") return 1;
  if (task.status?.category === "in_progress") return 2;
  return 3;
}

export default function MyTasksWidget() {
  const { apiKey, data, error, isLoading } = useArcaTasks();
  const { onlyHighPriority, showDate, showStatus, showTaskId } = getPreferenceValues<Preferences.Widgets.MyTasks>();
  const { todayStr, tomorrowStr } = todayStrings();

  const windowEndStr = addDaysToDateStr(todayStr, 7);

  const tasks = (data?.tasks ?? [])
    .filter((task) => !isDone(task))
    .filter((task) => !onlyHighPriority || task.priority === "urgent" || task.priority === "high")
    .filter((task) => {
      const priority = task.priority || "none";
      const inProgress = task.status?.category === "in_progress";
      const highPriority = priority === "urgent" || priority === "high";
      if (inProgress || highPriority) return true;

      const dueStr = taskDueDateStr(task);
      const startStr = taskStartDateStr(task);
      const dueInWindow = dueStr != null && dueStr <= windowEndStr;
      const startsInWindow = startStr != null && startStr <= windowEndStr;
      return dueInWindow || startsInWindow;
    })
    .sort((a, b) => {
      const byUrgency = urgencyRank(a, todayStr, tomorrowStr) - urgencyRank(b, todayStr, tomorrowStr);
      if (byUrgency !== 0) return byUrgency;
      const byPriority = priorityRank(a) - priorityRank(b);
      if (byPriority !== 0) return byPriority;
      const aDate = taskDueDateStr(a) ?? taskStartDateStr(a);
      const bDate = taskDueDateStr(b) ?? taskStartDateStr(b);
      if (aDate && bDate && aDate !== bDate) return aDate.localeCompare(bDate);
      if (aDate && !bDate) return -1;
      if (!aDate && bDate) return 1;
      return a.id - b.id;
    })
    .slice(0, 12);

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Tiles}
      actions={error ? <SetupActionPanel primary="configure" /> : <MyTasksCardActions />}
    >
      {tasks.map((task) => {
        const accessories: Widget.Accessory[] = [];
        const dateAccessory = taskDateAccessory(task, todayStr, tomorrowStr);
        const statusAcc = statusAccessory(task);
        const partialAcc = errorAccessory(error);
        if (showDate && dateAccessory) accessories.push(dateAccessory);
        if (showStatus && statusAcc) accessories.push(statusAcc);
        if (partialAcc) accessories.push(partialAcc);
        const priority = task.priority || "none";

        return (
          <Widget.List.Item
            key={task.id}
            id={String(task.id)}
            title={task.title}
            subtitle={showTaskId && data ? taskRef(task, data.slugMap) : undefined}
            icon={{ value: priorityIcon(task), tooltip: `Priority: ${PRIORITY_LABELS[priority] ?? "No priority"}` }}
            accessories={accessories}
            actions={<TaskActionPanel task={task} slugMap={data?.slugMap ?? new Map()} apiKey={apiKey} />}
          />
        );
      })}
      <Widget.EmptyState
        title={
          error
            ? "Couldn't load your tasks"
            : onlyHighPriority
              ? "Nothing urgent or high priority"
              : "Nothing actionable right now"
        }
        subtitle={
          error ??
          (onlyHighPriority
            ? "Turn off Focus Mode in this widget's settings to see every priority."
            : "No overdue, upcoming, urgent, or in-progress tasks. Undated backlog stays in the My Tasks command.")
        }
      />
    </Widget.List>
  );
}
