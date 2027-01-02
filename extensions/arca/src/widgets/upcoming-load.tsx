import { Color, Widget } from "@raycast/api";
import { isDone, taskDueDateStr, taskStartDateStr, toDateStr } from "../shared";
import {
  errorAccessory,
  itemActionLaunch,
  SetupActionPanel,
  TaskListCardActions,
  todayStrings,
  useArcaTasks,
} from "../widget-shared";

function addDays(dateStr: string, days: number): string {
  const date = new Date(dateStr + "T00:00:00");
  date.setDate(date.getDate() + days);
  return toDateStr(date);
}

const WEEKS = [
  { id: "week-1", title: "Next 7 days", offset: 0 },
  { id: "week-2", title: "Days 8–14", offset: 7 },
  { id: "week-3", title: "Days 15–21", offset: 14 },
  { id: "week-4", title: "Days 22–28", offset: 21 },
];

export default function UpcomingLoadWidget() {
  const { data, error, isLoading } = useArcaTasks();
  const { todayStr } = todayStrings();

  const openTasks = (data?.tasks ?? []).filter((task) => !isDone(task));
  const countsByDate = new Map<string, number>();
  const addEvent = (dateStr: string | null) => {
    if (!dateStr) return;
    countsByDate.set(dateStr, (countsByDate.get(dateStr) ?? 0) + 1);
  };
  for (const task of openTasks) {
    const dueStr = taskDueDateStr(task);
    const startStr = taskStartDateStr(task);
    addEvent(dueStr);
    if (startStr && startStr !== dueStr) addEvent(startStr);
  }

  const overdue = openTasks.filter((task) => {
    const dueStr = taskDueDateStr(task);
    return dueStr != null && dueStr < todayStr;
  }).length;
  const weeks = WEEKS.map(({ id, title, offset }) => {
    const dayKeys = Array.from({ length: 7 }, (_, i) => addDays(todayStr, offset + i));
    const daySet = new Set(dayKeys);
    const counts = dayKeys.map((day) => countsByDate.get(day) ?? 0);
    const taskKeys = new Set<string>();
    for (const task of openTasks) {
      const dueStr = taskDueDateStr(task);
      const startStr = taskStartDateStr(task);
      if ((dueStr && daySet.has(dueStr)) || (startStr && daySet.has(startStr))) {
        taskKeys.add(`${task.workspace_id}:${task.id}`);
      }
    }
    return { id, title, counts, total: taskKeys.size };
  });
  const hasUpcoming = weeks.some((week) => week.total > 0);

  return (
    <Widget.Charts
      isLoading={isLoading}
      actions={error ? <SetupActionPanel primary="configure" /> : <TaskListCardActions />}
    >
      {hasUpcoming &&
        weeks.map(({ id, title, counts, total }) => {
          const partialAcc = errorAccessory(error);
          return (
            <Widget.Charts.Item
              key={id}
              id={id}
              title={title}
              accessories={[{ text: `${total} task${total === 1 ? "" : "s"}` }, ...(partialAcc ? [partialAcc] : [])]}
              color={Color.Blue}
              points={counts}
              min={0}
              actions={itemActionLaunch("planned")}
            />
          );
        })}
      <Widget.EmptyState
        title={error ? "Couldn't load upcoming load" : "Nothing planned"}
        subtitle={
          error ??
          (overdue > 0
            ? `${overdue} overdue task${overdue === 1 ? "" : "s"} need attention.`
            : "No tasks due or starting in the next 4 weeks.")
        }
      />
    </Widget.Charts>
  );
}
