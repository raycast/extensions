import { Action, ActionPanel, Color, getPreferenceValues, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { inbox, letGo, makeNote, makeTask, openTasks, timeAgo, toggleDone, useThoughts } from "../store";

// An error thrown by a widget action already shows a failure toast, so no extra handling is needed here.
const openInbox = (selectId?: string) =>
  launchCommand({ name: "inbox", type: LaunchType.UserInitiated, context: selectId ? { selectId } : undefined });

export default function ThoughtsWidget() {
  // Display only: the widget never adds starter thoughts or writes anything unless the user clicks an action.
  const { thoughts, isLoading, error, revalidate, act, last, undo } = useThoughts();
  const { layout } = getPreferenceValues<Preferences.Widgets.Thoughts>();
  const cards = layout !== "rows";
  const waiting = inbox(thoughts);
  const todo = openTasks(thoughts);
  const room = last ? 11 : 12;

  return (
    <Widget.List
      isLoading={isLoading}
      layout={cards ? "tiles" : "rows"}
      actions={
        error ? (
          <ActionPanel>
            <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={() => revalidate()} />
            <Action title="Open Thoughts Inbox" icon={Icon.List} onAction={() => openInbox()} />
          </ActionPanel>
        ) : (
          <ActionPanel>
            <Action title="Open Thoughts Inbox" icon={Icon.List} onAction={() => openInbox()} />
            <Action title="Reload" icon={Icon.ArrowClockwise} onAction={() => revalidate()} />
          </ActionPanel>
        )
      }
    >
      {error ? (
        <Widget.EmptyState title="Couldn't load your thoughts" subtitle="Click to try again" />
      ) : (
        <Widget.EmptyState title="Your mind is clear" subtitle="Type “dump” in Raycast, press Tab, type a thought" />
      )}
      {last && (
        <Widget.List.Item
          id="undo"
          title={last.text}
          icon={Icon.Undo}
          subtitle={{ value: `${last.title} · click to undo`, color: Color.Orange }}
          actions={
            <ActionPanel>
              <Action title="Undo" icon={Icon.Undo} onAction={() => undo()} />
            </ActionPanel>
          }
        />
      )}
      {waiting.slice(0, room).map((t) => (
        <Widget.List.Item
          key={t.id}
          id={t.id}
          title={t.text}
          icon={{ source: Icon.Dot, tintColor: Color.SecondaryText }}
          subtitle={cards ? { value: timeAgo(t.timestamp), color: Color.SecondaryText } : undefined}
          actions={
            <ActionPanel>
              <Action title="Process in Inbox" icon={Icon.ArrowRight} onAction={() => openInbox(t.id)} />
              <Action title="Let Go" icon={Icon.Wind} onAction={() => act("Let go", () => letGo(t.id))} />
              <Action
                title="Make Task"
                icon={Icon.CheckCircle}
                onAction={() => act("Made a task", () => makeTask(t.id))}
              />
              <Action
                title="Keep as Note"
                icon={Icon.Document}
                onAction={() => act("Kept as a note", () => makeNote(t.id))}
              />
            </ActionPanel>
          }
        />
      ))}
      {todo.slice(0, Math.max(0, room - waiting.length)).map((t) => (
        <Widget.List.Item
          key={t.id}
          id={t.id}
          title={t.text}
          icon={Icon.Circle}
          subtitle={{ value: "Today", color: Color.Blue }}
          actions={
            <ActionPanel>
              <Action
                title="Check off"
                icon={Icon.Checkmark}
                onAction={() => act("Checked off", () => toggleDone(t.id))}
              />
              <Action title="Open in Inbox" icon={Icon.List} onAction={() => openInbox(t.id)} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
