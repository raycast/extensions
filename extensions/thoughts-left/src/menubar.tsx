import { Icon, launchCommand, LaunchType, MenuBarExtra, showHUD } from "@raycast/api";
import { inbox, letGo, makeNote, makeTask, openTasks, Thought, toggleDone, useThoughts } from "./store";

export default function Command() {
  const { thoughts, isLoading, act, last, undo } = useThoughts();
  const waiting = inbox(thoughts);
  const todo = openTasks(thoughts);
  const short = (s: string) => (s.length > 40 ? s.slice(0, 39) + "…" : s);
  const run = (message: string, change: () => Promise<Thought | undefined>) => async () => {
    await act(message, change, { silent: true });
    await showHUD(message);
  };
  const openInbox = (selectId?: string) =>
    launchCommand({ name: "inbox", type: LaunchType.UserInitiated, context: selectId ? { selectId } : undefined });

  return (
    <MenuBarExtra
      icon={Icon.SpeechBubble}
      title={waiting.length ? String(waiting.length) : undefined}
      tooltip="Thoughts Left"
      isLoading={isLoading}
    >
      <MenuBarExtra.Section title={waiting.length ? `Inbox · ${waiting.length} waiting` : "Your mind is clear"}>
        {waiting.slice(0, 8).map((t) => (
          <MenuBarExtra.Submenu key={t.id} title={short(t.text)}>
            <MenuBarExtra.Item title="Let Go" icon={Icon.Wind} onAction={run("Let go", () => letGo(t.id))} />
            <MenuBarExtra.Item
              title="Make Task"
              icon={Icon.CheckCircle}
              onAction={run("Made a task", () => makeTask(t.id))}
            />
            <MenuBarExtra.Item
              title="Keep as Note"
              icon={Icon.Document}
              onAction={run("Kept as a note", () => makeNote(t.id))}
            />
            <MenuBarExtra.Item title="Open in Inbox" icon={Icon.List} onAction={() => openInbox(t.id)} />
          </MenuBarExtra.Submenu>
        ))}
        {waiting.length > 8 && (
          <MenuBarExtra.Item
            title={`${waiting.length - 8} more in your inbox…`}
            icon={Icon.Ellipsis}
            onAction={() => openInbox()}
          />
        )}
      </MenuBarExtra.Section>
      {todo.length > 0 && (
        <MenuBarExtra.Section title="Today">
          {todo.slice(0, 8).map((t) => (
            <MenuBarExtra.Item
              key={t.id}
              title={short(t.text)}
              icon={Icon.Circle}
              onAction={run("Checked off", () => toggleDone(t.id))}
            />
          ))}
          {todo.length > 8 && (
            <MenuBarExtra.Item
              title={`${todo.length - 8} more tasks…`}
              icon={Icon.Ellipsis}
              onAction={() => openInbox()}
            />
          )}
        </MenuBarExtra.Section>
      )}
      {last && (
        <MenuBarExtra.Section>
          <MenuBarExtra.Item
            title={`Undo: ${last.title}`}
            subtitle={short(last.text)}
            icon={Icon.Undo}
            onAction={async () => {
              await undo();
              await showHUD("Undone");
            }}
          />
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Open Thoughts Inbox" icon={Icon.List} onAction={() => openInbox()} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
