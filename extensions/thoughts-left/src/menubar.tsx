import { Icon, launchCommand, LaunchType, MenuBarExtra } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { inbox, letGo, makeNote, makeTask, openTasks, Thought, toggleDone, useThoughts } from "./store";

const short = (s: string) => (s.length > 40 ? s.slice(0, 39) + "…" : s);

// Identical menu items at the same level don't work properly, so repeated titles get a number.
function distinctTitles(items: Thought[]): Map<string, string> {
  const seen = new Map<string, number>();
  const titles = new Map<string, string>();
  for (const t of items) {
    const base = short(t.text);
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    titles.set(t.id, n === 1 ? base : `${base} (${n})`);
  }
  return titles;
}

async function openInbox(selectId?: string) {
  try {
    await launchCommand({
      name: "inbox",
      type: LaunchType.UserInitiated,
      context: selectId ? { selectId } : undefined,
    });
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't open Thoughts Inbox" });
  }
}

export default function Command() {
  const { thoughts, isLoading, error, act, last, undo } = useThoughts();
  const waiting = inbox(thoughts);
  const todo = openTasks(thoughts);
  const shownWaiting = waiting.slice(0, 8);
  const shownTodo = todo.slice(0, 8);
  const titles = distinctTitles([...shownWaiting, ...shownTodo]);
  const run = (message: string, change: () => Promise<Thought | undefined>) => () =>
    act(message, change, { hud: true });

  return (
    <MenuBarExtra
      icon={Icon.SpeechBubble}
      title={waiting.length ? String(waiting.length) : undefined}
      tooltip="Thoughts Left"
      isLoading={isLoading}
    >
      {error ? (
        <MenuBarExtra.Item title="Couldn't load your thoughts" subtitle={error.message} icon={Icon.Warning} />
      ) : null}
      <MenuBarExtra.Section title={waiting.length ? `Inbox · ${waiting.length} waiting` : "Your mind is clear"}>
        {shownWaiting.map((t) => (
          <MenuBarExtra.Submenu key={t.id} title={titles.get(t.id) ?? short(t.text)}>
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
          {shownTodo.map((t) => (
            <MenuBarExtra.Item
              key={t.id}
              title={titles.get(t.id) ?? short(t.text)}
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
            onAction={() => undo({ hud: true })}
          />
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Open Thoughts Inbox" icon={Icon.List} onAction={() => openInbox()} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
