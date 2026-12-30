import { Action, ActionPanel, Color, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { complete, openTask } from "../actions";
import { dayLabel, isoDay, loadToday } from "../data";

export default function TodayWidget() {
  const { data, isLoading, error, revalidate } = useCachedPromise(loadToday);
  const rows = (data ?? []).flatMap((section) => section.rows);
  const today = isoDay();

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action
            title="Open Today"
            icon={Icon.List}
            onAction={() => launchCommand({ name: "today", type: LaunchType.UserInitiated })}
          />
          <Action
            title="Add Task"
            icon={Icon.Plus}
            onAction={() => launchCommand({ name: "add-task", type: LaunchType.UserInitiated })}
          />
        </ActionPanel>
      }
    >
      {error && !data ? (
        <Widget.EmptyState title="Couldn't load today's tasks" subtitle={error.message} />
      ) : (
        <Widget.EmptyState title="Nothing left for today" />
      )}
      {rows.slice(0, 12).map((row) => {
        const late = Boolean(row.todo.deadline && row.todo.deadline < today);
        return (
          <Widget.List.Item
            key={row.key}
            id={row.key}
            title={row.todo.title}
            icon={{ source: Icon.Circle, tintColor: late ? Color.Red : Color.SecondaryText }}
            accessories={
              row.todo.deadline
                ? [
                    {
                      icon: Icon.Flag,
                      text: { value: dayLabel(row.todo.deadline, today), color: late ? Color.Red : undefined },
                    },
                  ]
                : row.todo.whenTime
                  ? [{ text: row.todo.whenTime }]
                  : []
            }
            actions={
              <ActionPanel>
                <Action title="Open Task" icon={Icon.AppWindow} onAction={() => openTask(row)} />
                <Action title="Complete" icon={Icon.CheckCircle} onAction={() => complete(row, revalidate)} />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
