import { Action, ActionPanel, Color, getPreferenceValues, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getWidgetSections, TickTickAccessError } from "../service/osScript";
import { getPriorityColor, getTaskUrl, Section, Task, TaskKind } from "../service/task";

function getRows(sections: Section[]) {
  const rows: { task: Task; date: string }[] = [];
  const seen = new Set<string>();
  for (const section of sections) {
    if (section.id === "note") continue;
    for (const task of section.children) {
      if (!task.id || task.kind === TaskKind.Note || seen.has(task.id)) continue;
      seen.add(task.id);
      rows.push({ task, date: section.name });
      if (rows.length === 12) return rows;
    }
  }
  return rows;
}

export default function TasksWidget() {
  const { list } = getPreferenceValues<Preferences.Widgets.Tasks>();
  const today = list === "today";
  const { data, isLoading, error, revalidate } = usePromise(getWidgetSections, [list]);

  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title={today ? "Open Today" : "Open Next 7 Days"}
            icon={Icon.List}
            onAction={() => launchCommand({ name: today ? "index" : "next7Days", type: LaunchType.UserInitiated })}
          />
          <Action title="Refresh Tasks" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "Couldn’t Load Tasks" : today ? "No Tasks Today" : "No Tasks in the Next 7 Days"}
        subtitle={
          error instanceof TickTickAccessError ? error.message : error ? "Open TickTick and try again" : undefined
        }
      />
      {getRows(data ?? []).map(({ task, date }) => (
        <Widget.List.Item
          key={task.id}
          id={task.id}
          title={task.title || "Untitled"}
          icon={{ source: Icon.Circle, tintColor: getPriorityColor(task.priority) }}
          subtitle={date === "Overdue" ? { value: date, color: Color.Red } : today ? undefined : date}
          actions={
            <ActionPanel>
              <Action.Open title="Open Task" target={getTaskUrl(today ? "today" : "week", task)} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
