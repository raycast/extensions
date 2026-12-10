import { Action, ActionPanel, Clipboard, Form, Icon, Keyboard, List, showHUD, useNavigation } from "@raycast/api";
import { useState } from "react";
import { DroppyGate } from "./components/DroppyGate";
import { asDroppyError, openDroppy, openDroppyLink, tool } from "./lib/droppy";
import { showDroppyFailure, withToast } from "./lib/feedback";
import { useDroppyTool } from "./lib/hooks";
import { formatFullDate, parseDate, plural, relativeTime } from "./lib/format";
import { DroppyIcon, Glyph, tinted } from "./lib/theme";

type NoteSummary = {
  id: string;
  title: string;
  preview: string;
  created: string | null;
  updated: string | null;
  pinned: boolean;
  length: number;
};

type NotesPage = { total: number; notes: NoteSummary[] };

type Note = Omit<NoteSummary, "preview"> & { content: string; clipped: boolean };

const NOTES_DROPLET_ID = "notes";

function isDropletOff(error: unknown): boolean {
  if (!error) return false;
  const droppyError = asDroppyError(error);
  return droppyError.kind === "unavailable" || /droplet is off/i.test(droppyError.message);
}

/** The note's full text; Droppy's notes are Markdown. */
async function fetchNote(id: string): Promise<Note> {
  return tool<Note>("note_get", { id, max_chars: 200_000 });
}

function openNotesDroplet() {
  return openDroppyLink(`store/${NOTES_DROPLET_ID}`).catch(() => openDroppy());
}

export default function Command() {
  return (
    <DroppyGate scopes={["calendar"]} kind="list">
      <NoteList />
    </DroppyGate>
  );
}

function NoteList() {
  const [searchText, setSearchText] = useState("");
  const [selectedID, setSelectedID] = useState<string | null>(null);
  const query = searchText.trim();
  const { data, isLoading, error, revalidate, mutate } = useDroppyTool<NotesPage>(
    "notes_search",
    query ? { query, limit: 100 } : { limit: 100 },
    { quiet: true },
  );
  const notes = data?.notes ?? [];
  const activeID = selectedID ?? notes[0]?.id ?? null;
  const detail = useDroppyTool<Note>("note_get", { id: activeID ?? "" }, { execute: activeID !== null, quiet: true });
  const current = detail.data && detail.data.id === activeID ? detail.data : undefined;

  if (isDropletOff(error) && notes.length === 0) {
    return (
      <List searchBarPlaceholder="Search notes">
        <List.EmptyView
          icon={DroppyIcon}
          title="Turn On the Notes Droplet"
          description="Your notes live in Droppy's Notes droplet. Turn it on, then come back here."
          actions={
            <ActionPanel>
              <Action title="Open Notes Droplet" icon={DroppyIcon} onAction={() => openNotesDroplet()} />
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => revalidate()}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  async function contentOf(note: NoteSummary): Promise<string | undefined> {
    if (current?.id === note.id && !current.clipped) return current.content;
    try {
      return (await fetchNote(note.id)).content;
    } catch (failure) {
      await showDroppyFailure(failure, "Couldn't Read the Note");
      return undefined;
    }
  }

  async function deleteNote(note: NoteSummary) {
    await withToast({ working: "Deleting Note", done: "Deleted Note", asksInDroppy: true }, () =>
      mutate(tool("note_delete", { id: note.id }), {
        optimisticUpdate: (page) =>
          page && { ...page, total: page.total - 1, notes: page.notes.filter((item) => item.id !== note.id) },
      }),
    );
  }

  const pinned = notes.filter((note) => note.pinned);
  const others = notes.filter((note) => !note.pinned);
  const createAction = (
    <Action.Push
      title="Create Note"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<NoteForm initialTitle={query} onSaved={() => revalidate()} />}
    />
  );
  const refreshAction = (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={() => {
        revalidate();
        detail.revalidate();
      }}
    />
  );

  function renderNote(note: NoteSummary) {
    const updated = parseDate(note.updated);
    const created = parseDate(note.created);
    const loadedNote = current?.id === note.id ? current : undefined;
    const isCurrent = loadedNote !== undefined;
    const markdown = loadedNote
      ? loadedNote.content + (loadedNote.clipped ? "\n\n*The rest of this note is in Droppy.*" : "")
      : note.preview;
    return (
      <List.Item
        key={note.id}
        id={note.id}
        title={note.title || "Untitled Note"}
        icon={note.pinned ? Glyph.pinned : tinted(Icon.TextDocument)}
        accessories={updated ? [{ text: relativeTime(updated), tooltip: `Edited ${formatFullDate(updated)}` }] : []}
        detail={
          <List.Item.Detail
            isLoading={!isCurrent && detail.isLoading}
            markdown={markdown}
            metadata={
              <List.Item.Detail.Metadata>
                <List.Item.Detail.Metadata.Label title="Title" text={note.title || "Untitled Note"} />
                {created ? <List.Item.Detail.Metadata.Label title="Created" text={formatFullDate(created)} /> : null}
                {updated ? <List.Item.Detail.Metadata.Label title="Edited" text={formatFullDate(updated)} /> : null}
                <List.Item.Detail.Metadata.Label title="Length" text={plural(note.length, "character")} />
                {note.pinned ? <List.Item.Detail.Metadata.Label title="Pinned" icon={Glyph.pinned} text="Yes" /> : null}
              </List.Item.Detail.Metadata>
            }
          />
        }
        actions={
          <ActionPanel>
            <ActionPanel.Section>
              <Action
                title="Copy Text"
                icon={Icon.Clipboard}
                onAction={async () => {
                  const text = await contentOf(note);
                  if (text === undefined) return;
                  await Clipboard.copy(text);
                  await showHUD("Copied note text");
                }}
              />
              <Action
                title="Paste to Active App"
                icon={Icon.AppWindow}
                shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
                onAction={async () => {
                  const text = await contentOf(note);
                  if (text !== undefined) await Clipboard.paste(text);
                }}
              />
              <Action.Push
                title="Edit Note"
                icon={Icon.Pencil}
                shortcut={Keyboard.Shortcut.Common.Edit}
                target={
                  <NoteEditor
                    note={note}
                    initialContent={loadedNote && !loadedNote.clipped ? loadedNote.content : undefined}
                    onSaved={() => {
                      revalidate();
                      detail.revalidate();
                    }}
                  />
                }
              />
            </ActionPanel.Section>
            <ActionPanel.Section>
              {createAction}
              <Action
                title="Copy Title"
                icon={Icon.Clipboard}
                shortcut={Keyboard.Shortcut.Common.Copy}
                onAction={async () => {
                  await Clipboard.copy(note.title);
                  await showHUD("Copied note title");
                }}
              />
              {refreshAction}
              <Action
                title="Open Notes Droplet"
                icon={DroppyIcon}
                shortcut={Keyboard.Shortcut.Common.Open}
                onAction={() => openNotesDroplet()}
              />
            </ActionPanel.Section>
            <ActionPanel.Section>
              <Action
                title="Delete Note"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={() => deleteNote(note)}
              />
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  }

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={notes.length > 0}
      filtering={false}
      throttle
      searchText={searchText}
      onSearchTextChange={setSearchText}
      onSelectionChange={(id) => setSelectedID(id)}
      searchBarPlaceholder="Search notes"
    >
      {pinned.length > 0 ? <List.Section title="Pinned">{pinned.map(renderNote)}</List.Section> : null}
      <List.Section title={pinned.length > 0 ? "Notes" : undefined}>{others.map(renderNote)}</List.Section>
      {query ? (
        <List.EmptyView
          icon={tinted(Icon.MagnifyingGlass)}
          title="No Matching Notes"
          description="Create a note with this text instead."
          actions={<ActionPanel>{createAction}</ActionPanel>}
        />
      ) : (
        <List.EmptyView
          icon={DroppyIcon}
          title="No Notes Yet"
          description="Write your first note. Markdown works."
          actions={
            <ActionPanel>
              {createAction}
              {refreshAction}
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}

function NoteForm({ initialTitle, onSaved }: { initialTitle?: string; onSaved: () => void }) {
  const { pop } = useNavigation();
  const [titleError, setTitleError] = useState<string | undefined>();

  async function submit(values: { title: string; body: string }) {
    const title = values.title.trim();
    const body = values.body.trim();
    if (!title && !body) {
      setTitleError("Write a title or some text");
      return;
    }
    // Droppy makes the note's first line its title.
    const content = title && body ? `${title}\n\n${body}` : title || body;
    const created = await withToast({ working: "Creating Note", done: "Created Note" }, () =>
      tool<NoteSummary>("note_create", { content }),
    );
    if (created) {
      onSaved();
      pop();
    }
  }

  return (
    <Form
      navigationTitle="Create Note"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Note" icon={Icon.Plus} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="title"
        title="Title"
        placeholder="Note title"
        defaultValue={initialTitle}
        error={titleError}
        onChange={() => setTitleError(undefined)}
      />
      <Form.TextArea id="body" title="Text" placeholder="Write something. Markdown works." enableMarkdown />
    </Form>
  );
}

function NoteEditor({
  note,
  initialContent,
  onSaved,
}: {
  note: NoteSummary;
  initialContent?: string;
  onSaved: () => void;
}) {
  const { pop } = useNavigation();
  const loaded = useDroppyTool<Note>(
    "note_get",
    { id: note.id, max_chars: 200_000 },
    { execute: initialContent === undefined, quiet: true },
  );
  const content = initialContent ?? (loaded.data?.id === note.id ? loaded.data.content : undefined);
  const [contentError, setContentError] = useState<string | undefined>();

  async function submit(values: { content: string }) {
    if (!values.content.trim()) {
      setContentError("A note needs some text");
      return;
    }
    if (values.content === content) {
      pop();
      return;
    }
    const updated = await withToast({ working: "Saving Note", done: "Saved Note", asksInDroppy: true }, () =>
      tool<NoteSummary>("note_update", { id: note.id, content: values.content }),
    );
    if (updated) {
      onSaved();
      pop();
    }
  }

  // Saving a clipped copy would cut the note short, so a very long note is edited in Droppy instead.
  const tooLong = initialContent === undefined && loaded.data?.id === note.id && loaded.data.clipped;

  return (
    <Form
      navigationTitle="Edit Note"
      isLoading={content === undefined}
      actions={
        <ActionPanel>
          {content !== undefined && !tooLong ? (
            <Action.SubmitForm title="Save Note" icon={Icon.Check} onSubmit={submit} />
          ) : null}
          {tooLong ? <Action title="Open Notes Droplet" icon={DroppyIcon} onAction={() => openNotesDroplet()} /> : null}
        </ActionPanel>
      }
    >
      {tooLong ? (
        <Form.Description title="Too Long" text="This note is too long to edit here. Edit it in Droppy instead." />
      ) : content !== undefined ? (
        <Form.TextArea
          id="content"
          title="Text"
          placeholder="Write something. Markdown works."
          defaultValue={content}
          enableMarkdown
          error={contentError}
          onChange={() => setContentError(undefined)}
        />
      ) : null}
    </Form>
  );
}
