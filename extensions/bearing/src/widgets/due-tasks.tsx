import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { useDay } from "../day";
import { act, call, tint } from "../bearing";

/** Open tasks due today or overdue. Click one to complete it. */
export default function DueTasks() {
  const { data, isLoading, empty, actions, revalidate } = useDay();
  return (
    <Widget.List isLoading={isLoading} actions={actions} layout={Widget.List.Layout.Rows}>
      <Widget.EmptyState {...(empty ?? { title: "All Clear", subtitle: "Nothing due today" })} />
      {(data?.due ?? []).slice(0, 12).map((t) => (
        <Widget.List.Item
          key={t.id}
          id={t.id}
          title={t.title}
          icon={{ source: Icon.Circle, tintColor: tint(t.priority) }}
          accessories={
            t.due && t.due < (data?.today ?? "") ? [{ text: { value: "Overdue", color: Color.Red } }] : undefined
          }
          actions={
            <ActionPanel>
              <Action
                title="Complete"
                icon={Icon.CheckCircle}
                onAction={async () => {
                  if (await act("Completing", () => call("complete_task", { id: t.id }), `Completed ${t.title}`))
                    revalidate();
                }}
              />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
