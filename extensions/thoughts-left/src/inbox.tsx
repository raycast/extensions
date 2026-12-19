import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Form,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  useNavigation,
} from "@raycast/api";
import { useState } from "react";
import { ThoughtsLeftActions } from "./links";
import {
  backToInbox,
  clearDone,
  editText,
  inbox,
  letGo,
  letGoThisWeek,
  makeNote,
  makeTask,
  notes,
  remove,
  tasks,
  Thought,
  timeAgo,
  setDone,
  useThoughts,
} from "./store";

type Act = ReturnType<typeof useThoughts>["act"];

const SHORTCUTS = {
  letGo: { modifiers: ["cmd"], key: "l" },
  task: { modifiers: ["cmd"], key: "t" },
  note: { modifiers: ["cmd", "shift"], key: "n" },
  undo: { modifiers: ["cmd"], key: "z" },
} satisfies Record<string, Keyboard.Shortcut>;

// A text form that only closes once the save worked, so nothing typed is lost.
function TextForm(props: { title: string; initial?: string; onSave: (text: string) => Promise<boolean> }) {
  const { pop } = useNavigation();
  return (
    <Form
      navigationTitle={props.title}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save"
            icon={Icon.Check}
            onSubmit={async (values: { text: string }) => {
              if (!values.text.trim()) return pop();
              if (await props.onSave(values.text)) pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextArea id="text" title="Thought" defaultValue={props.initial} placeholder="What's on your mind?" />
    </Form>
  );
}

function ProcessThought(props: { thought: Thought; act: Act }) {
  const { pop } = useNavigation();
  const { thought, act } = props;
  // Close the screen only after the change is saved.
  const choose = (title: string, change: () => Promise<Thought | undefined>) => async () => {
    if (await act(title, change)) pop();
  };
  const choices = [
    {
      id: "letgo",
      title: "Let Go",
      subtitle: "You don't need to carry this",
      icon: Icon.Wind,
      done: "Let go",
      change: () => letGo(thought.id),
    },
    {
      id: "task",
      title: "Make Task",
      subtitle: "Something to do today",
      icon: Icon.CheckCircle,
      done: "Made a task",
      change: () => makeTask(thought.id),
    },
    {
      id: "note",
      title: "Keep as Note",
      subtitle: "Worth keeping, nothing to do",
      icon: Icon.Document,
      done: "Kept as a note",
      change: () => makeNote(thought.id),
    },
  ];
  return (
    <List navigationTitle="Process Thought" searchBarPlaceholder="Let go, make a task or keep a note">
      <List.Section title={thought.text}>
        {choices.map((c) => (
          <List.Item
            key={c.id}
            title={c.title}
            subtitle={c.subtitle}
            icon={c.icon}
            actions={
              <ActionPanel>
                <Action title={c.title} icon={c.icon} onAction={choose(c.done, c.change)} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}

export default function Command(props: LaunchProps<{ launchContext?: { selectId?: string } }>) {
  const { thoughts, isLoading, error, revalidate, act, add, last, undo } = useThoughts({ addStarters: true });
  const [searchText, setSearchText] = useState("");
  const typed = searchText.trim();
  const addTyped = async (text: string) => {
    const saved = await add(text);
    if (saved) setSearchText("");
    return saved;
  };
  const waiting = inbox(thoughts);
  const taskList = tasks(thoughts);
  const doneCount = taskList.filter((t) => t.completed).length;
  const noteList = notes(thoughts);
  const letGoCount = letGoThisWeek(thoughts).length;
  const short = (text: string) => (text.length > 28 ? text.slice(0, 27) + "…" : text);

  const dumpAction = (
    <Action.Push
      title="Dump Thought"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<TextForm title="Dump Thought" initial={typed || undefined} onSave={addTyped} />}
    />
  );

  const undoAction = last ? (
    <Action title="Undo Last Change" icon={Icon.Undo} shortcut={SHORTCUTS.undo} onAction={() => undo()} />
  ) : null;

  const editAction = (t: Thought) => (
    <Action.Push
      title="Edit"
      icon={Icon.Pencil}
      shortcut={Keyboard.Shortcut.Common.Edit}
      target={<TextForm title="Edit" initial={t.text} onSave={(text) => act("Saved", () => editText(t.id, text))} />}
    />
  );

  const copyAction = (t: Thought) => (
    <Action.CopyToClipboard title="Copy Text" icon={Icon.Clipboard} content={t.text} />
  );

  const deleteAction = (t: Thought) => (
    <Action
      title="Delete"
      icon={Icon.Trash}
      style={Action.Style.Destructive}
      shortcut={Keyboard.Shortcut.Common.Remove}
      onAction={async () => {
        if (
          await confirmAlert({
            title: "Delete this thought?",
            message: t.text,
            primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
          })
        ) {
          await act("Deleted", () => remove(t.id));
        }
      }}
    />
  );

  const moreActions = (t: Thought, withCopy = true) => (
    <>
      <ActionPanel.Section>
        {undoAction}
        {dumpAction}
        {withCopy ? copyAction(t) : null}
        {deleteAction(t)}
      </ActionPanel.Section>
      <ThoughtsLeftActions />
    </>
  );

  return (
    <List
      isLoading={isLoading}
      selectedItemId={props.launchContext?.selectId}
      searchBarPlaceholder="Search your thoughts, or type a new one"
      searchText={searchText}
      onSearchTextChange={setSearchText}
      filtering={{ keepSectionOrder: true }}
    >
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't load your thoughts"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={() => revalidate()} />
            </ActionPanel>
          }
        />
      ) : (
        !isLoading && (
          <List.EmptyView
            icon={typed ? Icon.Plus : Icon.SpeechBubble}
            title={typed ? "No thoughts match" : "Your mind is clear"}
            description={
              typed
                ? `Press Enter to add “${typed}” to your inbox, or ⌘N to edit it first.`
                : "Type “dump” anywhere in Raycast, press Tab and type your thought. Or press ⌘N here."
            }
            actions={
              <ActionPanel>
                {typed ? <Action title="Add to Inbox" icon={Icon.Plus} onAction={() => addTyped(typed)} /> : null}
                {dumpAction}
                {undoAction}
                <ThoughtsLeftActions />
              </ActionPanel>
            }
          />
        )
      )}
      <List.Section
        title="Inbox"
        subtitle={
          last
            ? `${waiting.length} waiting · ${last.title} “${short(last.text)}” · ⌘Z to undo`
            : waiting.length > 0
              ? `${waiting.length} waiting · ↵ process · ⌘L let go · ⌘T task · ⌘⇧N note`
              : `Nothing waiting${letGoCount ? ` · ${letGoCount} let go this week` : ""}`
        }
      >
        {waiting.map((t) => (
          <List.Item
            key={t.id}
            id={t.id}
            title={t.text}
            icon={{ source: Icon.Dot, tintColor: Color.SecondaryText }}
            accessories={[{ text: timeAgo(t.timestamp) }]}
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <Action.Push
                    title="Process Thought"
                    icon={Icon.ArrowRight}
                    target={<ProcessThought thought={t} act={act} />}
                  />
                  {editAction(t)}
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action
                    title="Let Go"
                    icon={Icon.Wind}
                    shortcut={SHORTCUTS.letGo}
                    onAction={() => act("Let go", () => letGo(t.id))}
                  />
                  <Action
                    title="Make Task"
                    icon={Icon.CheckCircle}
                    shortcut={SHORTCUTS.task}
                    onAction={() => act("Made a task", () => makeTask(t.id))}
                  />
                  <Action
                    title="Keep as Note"
                    icon={Icon.Document}
                    shortcut={SHORTCUTS.note}
                    onAction={() => act("Kept as a note", () => makeNote(t.id))}
                  />
                </ActionPanel.Section>
                {moreActions(t)}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Tasks" subtitle={`${taskList.length - doneCount} to do`}>
        {taskList.map((t) => (
          <List.Item
            key={t.id}
            id={t.id}
            title={t.text}
            icon={t.completed ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.Circle}
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <Action
                    title={t.completed ? "Reopen" : "Check off"}
                    icon={Icon.Checkmark}
                    onAction={() => act(t.completed ? "Reopened" : "Checked off", () => setDone(t.id, !t.completed))}
                  />
                  {editAction(t)}
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action
                    title="Back to Inbox"
                    icon={Icon.ArrowCounterClockwise}
                    onAction={() => act("Back in your inbox", () => backToInbox(t.id))}
                  />
                  {doneCount > 0 && (
                    <Action
                      title="Clear Done Tasks"
                      icon={Icon.XMarkCircle}
                      style={Action.Style.Destructive}
                      onAction={() => act("Cleared done tasks", () => clearDone())}
                    />
                  )}
                </ActionPanel.Section>
                {moreActions(t)}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Notes" subtitle={`${noteList.length}`}>
        {noteList.map((t) => (
          <List.Item
            key={t.id}
            id={t.id}
            title={t.text}
            icon={Icon.Document}
            accessories={[{ text: timeAgo(t.timestamp) }]}
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  {editAction(t)}
                  {copyAction(t)}
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action
                    title="Back to Inbox"
                    icon={Icon.ArrowCounterClockwise}
                    onAction={() => act("Back in your inbox", () => backToInbox(t.id))}
                  />
                </ActionPanel.Section>
                {moreActions(t, false)}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
