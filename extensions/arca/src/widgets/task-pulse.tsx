import { Color, Widget } from "@raycast/api";
import { isDone, taskDueDateStr } from "../shared";
import { itemActionLaunch, SetupActionPanel, TaskListCardActions, todayStrings, useArcaTasks } from "../widget-shared";

export default function TaskPulseWidget() {
  const { data, error, isLoading } = useArcaTasks();
  const { todayStr } = todayStrings();

  const openTasks = (data?.tasks ?? []).filter((task) => !isDone(task));
  const totalOpen = openTasks.length;

  const overdue = openTasks.filter((task) => {
    const dueStr = taskDueDateStr(task);
    return dueStr != null && dueStr < todayStr;
  }).length;
  const dueToday = openTasks.filter((task) => taskDueDateStr(task) === todayStr).length;
  const inProgress = openTasks.filter((task) => task.status?.category === "in_progress").length;
  const highPriority = openTasks.filter((task) => task.priority === "urgent" || task.priority === "high").length;

  const fraction = (count: number) => (totalOpen > 0 ? count / totalOpen : undefined);
  const tooltip = (count: number, label: string) =>
    `${count} of ${totalOpen} open task${totalOpen === 1 ? "" : "s"} ${label}`;

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={error ? <SetupActionPanel primary="configure" /> : <TaskListCardActions />}
    >
      {error ? (
        <Widget.EmptyState title="Couldn't load task pulse" subtitle={error} />
      ) : totalOpen === 0 ? (
        <Widget.EmptyState title="All caught up" subtitle="No open tasks assigned to you." />
      ) : (
        <>
          <Widget.Stats.Item
            id="overdue"
            title="Overdue"
            value={String(overdue)}
            fraction={fraction(overdue)}
            color={Color.Red}
            tooltip={tooltip(overdue, "are overdue")}
            actions={itemActionLaunch("planned")}
          />
          <Widget.Stats.Item
            id="due-today"
            title="Due Today"
            value={String(dueToday)}
            fraction={fraction(dueToday)}
            color={Color.Orange}
            tooltip={tooltip(dueToday, "are due today")}
            actions={itemActionLaunch("planned")}
          />
          <Widget.Stats.Item
            id="in-progress"
            title="In Progress"
            value={String(inProgress)}
            fraction={fraction(inProgress)}
            color={Color.Blue}
            tooltip={tooltip(inProgress, "are in progress")}
            actions={itemActionLaunch("my-tasks")}
          />
          <Widget.Stats.Item
            id="high-priority"
            title="High Priority"
            value={String(highPriority)}
            fraction={fraction(highPriority)}
            color={Color.Purple}
            tooltip={tooltip(highPriority, "are urgent or high priority")}
            actions={itemActionLaunch("my-tasks")}
          />
        </>
      )}
    </Widget.Stats>
  );
}
