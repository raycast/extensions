import { Color, Icon, Widget, getPreferenceValues } from "@raycast/api";
import { showInNow, useNowCard } from "./now-card";

export default function DueSoon() {
  const { showTaskTitles } = getPreferenceValues<Preferences.Widgets.DueSoon>();
  const { now, isLoading, actions, empty } = useNowCard("todo", "No tasks due soon");

  return (
    <Widget.List layout={now?.due_soon.todos.length === 1 ? "tiles" : "rows"} isLoading={isLoading} actions={actions}>
      {empty}
      {[...(now?.due_soon.todos ?? [])]
        .sort((a, b) => Number(Boolean(b.todo.overdue)) - Number(Boolean(a.todo.overdue)))
        .map(({ todo }) => (
          <Widget.List.Item
            key={todo.id}
            id={todo.id}
            icon={
              todo.overdue
                ? { source: Icon.Alarm, tintColor: Color.Red }
                : { source: Icon.Calendar, tintColor: Color.Green }
            }
            title={showTaskTitles ? todo.title : todo.when_label.charAt(0).toUpperCase() + todo.when_label.slice(1)}
            subtitle={showTaskTitles ? todo.when_label : undefined}
            actions={showInNow(todo.id)}
          />
        ))}
    </Widget.List>
  );
}
