import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Icon,
  Keyboard,
  launchCommand,
  LaunchType,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { Note, profile, request } from "./api";
import { WEB_URL } from "./actions";
import NoteForm, { NoteValues } from "./components/NoteForm";
import { containerPath, containersById, loadContainers } from "./data";

type Page = { data: Note[] };

async function loadNotes(search: string): Promise<Note[]> {
  const page = await request<Page>("GET", "/notes", {
    query: { order: "edited", limit: "100", q: search.trim() || undefined, profile: profile() },
  });
  return page.data;
}

export default function Command() {
  const [search, setSearch] = useState("");
  const { data, isLoading, revalidate, error } = useCachedPromise(loadNotes, [search], { keepPreviousData: true });
  const { data: containers } = useCachedPromise(loadContainers);
  const map = containersById(containers);
  const notes = data ?? [];

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={notes.length > 0}
      searchBarPlaceholder="Search notes"
      onSearchTextChange={setSearch}
      throttle
    >
      {error && notes.length === 0 ? (
        <List.EmptyView icon={Icon.Warning} title="Couldn't load your notes" description={error.message} />
      ) : (
        <List.EmptyView
          icon={search.trim() ? Icon.MagnifyingGlass : Icon.Document}
          title={search.trim() ? "No matching notes" : "No notes yet"}
          actions={
            <ActionPanel>
              <AddNoteAction />
            </ActionPanel>
          }
        />
      )}
      {notes.map((note) => {
        const place = containerPath(note.parentId, map);
        return (
          <List.Item
            key={note.id}
            title={noteTitle(note)}
            icon={note.pinned ? Icon.Tack : Icon.Document}
            keywords={note.tags}
            accessories={[{ date: new Date(note.editedAt ?? note.updatedAt), tooltip: "Edited" }]}
            detail={<List.Item.Detail markdown={noteMarkdown(note, place)} />}
            actions={<NoteActions note={note} onChange={revalidate} />}
          />
        );
      })}
    </List>
  );
}

function NoteActions({ note, onChange }: { note: Note; onChange: () => void }) {
  const { push } = useNavigation();
  const url = `${WEB_URL}/note/${encodeURIComponent(note.id)}`;

  async function write(title: string, done: string, run: () => Promise<unknown>) {
    const toast = await showToast({ style: Toast.Style.Animated, title });
    try {
      await run();
      toast.style = Toast.Style.Success;
      toast.title = done;
      onChange();
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't do that";
      toast.message = error instanceof Error ? error.message : String(error);
    }
  }

  return (
    <ActionPanel title={noteTitle(note)}>
      <ActionPanel.Section>
        <Action.OpenInBrowser title="Open Note" url={url} />
        <Action
          title="Edit Note"
          icon={Icon.Pencil}
          shortcut={Keyboard.Shortcut.Common.Edit}
          onAction={() => push(<EditNote note={note} onChange={onChange} />)}
        />
        <Action
          title={note.pinned ? "Unpin" : "Pin"}
          icon={note.pinned ? Icon.TackDisabled : Icon.Tack}
          shortcut={Keyboard.Shortcut.Common.Pin}
          onAction={() =>
            write(note.pinned ? "Unpinning…" : "Pinning…", note.pinned ? "Unpinned" : "Pinned", () =>
              request("PATCH", `/notes/${encodeURIComponent(note.id)}`, { body: { pinned: !note.pinned } }),
            )
          }
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.CopyToClipboard
          title="Copy Text"
          content={note.body ?? note.title ?? ""}
          shortcut={Keyboard.Shortcut.Common.Copy}
        />
        <Action.CopyToClipboard title="Copy Link" content={url} shortcut={Keyboard.Shortcut.Common.CopyName} />
        <AddNoteAction />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title="Move to Trash"
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          shortcut={Keyboard.Shortcut.Common.Remove}
          onAction={async () => {
            const ok = await confirmAlert({
              title: "Move this note to the trash?",
              message: "You can restore it from the trash in init.Tasks for 30 days.",
              primaryAction: { title: "Move to Trash", style: Alert.ActionStyle.Destructive },
            });
            if (ok) {
              await write("Moving to the trash…", "Moved to the trash", () =>
                request("POST", `/notes/${encodeURIComponent(note.id)}/trash`),
              );
            }
          }}
        />
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={onChange}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}

function EditNote({ note, onChange }: { note: Note; onChange: () => void }) {
  const { pop } = useNavigation();

  async function save(values: NoteValues) {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Saving…" });
    try {
      await request("PATCH", `/notes/${encodeURIComponent(note.id)}`, {
        body: { title: values.title || null, body: values.body, tags: values.tags },
      });
      toast.style = Toast.Style.Success;
      toast.title = "Saved";
      onChange();
      pop();
      return true;
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't save the note";
      toast.message = error instanceof Error ? error.message : String(error);
      return false;
    }
  }

  return (
    <NoteForm
      navigationTitle="Edit Note"
      submitTitle="Save"
      showProject={false}
      initial={{ title: note.title ?? "", body: note.body ?? "", tags: note.tags }}
      onSubmit={save}
    />
  );
}

function AddNoteAction() {
  return (
    <Action
      title="Add Note"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      onAction={() => launchCommand({ name: "add-note", type: LaunchType.UserInitiated })}
    />
  );
}

function noteTitle(note: Note): string {
  const first = (note.title || note.body || "").split("\n").find((line) => line.trim()) ?? "";
  return first.replace(/^#+\s*/, "").slice(0, 200) || "Empty note";
}

/** The note as Markdown, with the app's links to tasks and notes shown as plain text. */
function noteMarkdown(note: Note, place?: string): string {
  const body = (note.body ?? "").replace(/\[([^\]]*)\]\((?:note|task|container):[^)]*\)/g, "$1");
  const about = [place, ...note.tags.map((tag) => `#${tag}`)].filter(Boolean).join(", ");
  const text = note.title ? `# ${note.title}\n\n${body}` : body;
  return about ? `${text}\n\n---\n\n*${about}*` : text;
}
