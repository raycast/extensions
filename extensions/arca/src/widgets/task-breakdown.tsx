import { Color, Widget } from "@raycast/api";
import { isDone, taskCompletedDateStr, taskDueDateStr } from "../shared";
import { itemActionLaunch, SetupActionPanel, TaskListCardActions, todayStrings, useArcaTasks } from "../widget-shared";

const COMPLETED_CATEGORIES = new Set(["done", "completed"]);

export default function TaskBreakdownWidget() {
  const { data, error, isLoading } = useArcaTasks();
  const { todayStr } = todayStrings();

  const allTasks = data?.tasks ?? [];
  const openTasks = allTasks.filter((task) => !isDone(task));
  const totalOpen = openTasks.length;

  const overdue = openTasks.filter((task) => {
    const dueStr = taskDueDateStr(task);
    return dueStr != null && dueStr < todayStr;
  }).length;
  const todayTasks = allTasks.filter(
    (task) => taskDueDateStr(task) === todayStr && task.status?.category !== "cancelled",
  );
  const doneToday = todayTasks.filter(
    (task) => COMPLETED_CATEGORIES.has(task.status?.category ?? "") && taskCompletedDateStr(task) != null,
  ).length;
  const inProgress = openTasks.filter((task) => task.status?.category === "in_progress").length;
  const highPriority = openTasks.filter((task) => task.priority === "urgent" || task.priority === "high").length;

  const todayTotal = todayTasks.length;
  const fraction = (count: number, total: number) => (total > 0 ? Math.min(1, count / total) : undefined);
  const percent = (count: number, total: number) => (total > 0 ? `${Math.round((count / total) * 100)}%` : "0%");
  const partialSuffix = error ? ` · ${error}` : "";

  return (
    <Widget.Gauges
      isLoading={isLoading}
      variant="ring"
      actions={error ? <SetupActionPanel primary="configure" /> : <TaskListCardActions />}
    >
      <>
        {totalOpen > 0 && (
          <Widget.Gauges.Item
            id="overdue"
            title="Overdue"
            value={String(overdue)}
            subtitle={`${percent(overdue, totalOpen)} of open`}
            fraction={fraction(overdue, totalOpen)}
            color={Color.Red}
            isStale={Boolean(error)}
            tooltip={`${overdue} of ${totalOpen} open tasks are overdue${partialSuffix}`}
            actions={itemActionLaunch("planned")}
          />
        )}
        {todayTotal > 0 && (
          <Widget.Gauges.Item
            id="today-progress"
            title="Today Progress"
            value={`${doneToday}/${todayTotal}`}
            subtitle={`${percent(doneToday, todayTotal)} complete`}
            fraction={fraction(doneToday, todayTotal)}
            color={Color.Green}
            isStale={Boolean(error)}
            tooltip={`${doneToday} of ${todayTotal} tasks due today are done${partialSuffix}`}
            actions={itemActionLaunch("planned")}
          />
        )}
        {totalOpen > 0 && (
          <>
            <Widget.Gauges.Item
              id="in-progress"
              title="In Progress"
              value={String(inProgress)}
              subtitle={`${percent(inProgress, totalOpen)} of open`}
              fraction={fraction(inProgress, totalOpen)}
              color={Color.Blue}
              isStale={Boolean(error)}
              tooltip={`${inProgress} of ${totalOpen} open tasks are in progress${partialSuffix}`}
              actions={itemActionLaunch("my-tasks")}
            />
            <Widget.Gauges.Item
              id="high-priority"
              title="High Priority"
              value={String(highPriority)}
              subtitle={`${percent(highPriority, totalOpen)} of open`}
              fraction={fraction(highPriority, totalOpen)}
              color={Color.Purple}
              isStale={Boolean(error)}
              tooltip={`${highPriority} of ${totalOpen} open tasks are urgent or high priority${partialSuffix}`}
              actions={itemActionLaunch("my-tasks")}
            />
          </>
        )}
      </>
      <Widget.EmptyState
        title={error ? "Couldn't load task breakdown" : "All caught up"}
        subtitle={error ?? "No open tasks assigned to you."}
      />
    </Widget.Gauges>
  );
}
