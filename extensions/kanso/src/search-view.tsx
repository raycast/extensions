// Search Notes and Open Note share one list: Search Notes searches as you
// type and shows a preview pane; Open Note lists recent notes and filters
// them in Raycast.

import { Action, ActionPanel, Icon, Keyboard, List, open } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useState } from "react";
import { TaskForm } from "./add-task";
import { Notebook, notebookChoices } from "./capture-logic";
import { KansoError } from "./client";
import { Gate, Session, useKansoRead } from "./gate";
import { listNotebooks, readNote, searchNotes } from "./kanso";
import { env } from "./session";
import {
  FullNote,
  NoteRow,
  hasTasks,
  noteActions,
  noteRows,
  previewMarkdown,
  readBody,
  searchRequest,
  subtitleFor,
  unavailableMarkdown,
  updatedLabel,
} from "./search-logic";

/** A note read for the preview pane, or why it couldn't be read. */
type Preview = FullNote | { failed: string };

export function SearchView({ live }: { live: boolean }) {
  return <Gate>{(session) => <Notes session={session} live={live} />}</Gate>;
}

function Notes({ session, live }: { session: Session; live: boolean }) {
  const [query, setQuery] = useState("");
  const [full, setFull] = useState<Record<string, Preview>>({});
  const books: Notebook[] = notebookChoices(
    useKansoRead(session, "Couldn't load your notebooks", listNotebooks).data ?? [],
  );
  // `throttle` on the List spaces out keystrokes; usePromise keeps only the newest answer.
  const search = usePromise(
    (p: number, k: string, q: string) => searchNotes(env, p, k, searchRequest(q)),
    [session.port, session.key, live ? query : ""],
    { onError: (e) => void session.reconnect(e) },
  );
  const rows: NoteRow[] = noteRows(search.data ?? []);

  function load(id: string | null) {
    // A failed read is tried again when the note is selected again.
    const known = id ? full[id] : undefined;
    if (!id || (known && !("failed" in known))) return;
    readNote(env, session.port, session.key, id)
      .then((doc) => {
        const read = readBody(doc);
        setFull((prev) => ({ ...prev, [id]: read ?? { failed: "Kanso sent back something that isn't a note." } }));
      })
      .catch(async (e) => {
        if (await session.reconnect(e)) return;
        setFull((prev) => ({ ...prev, [id]: { failed: e instanceof Error ? e.message : String(e) } }));
        await showFailureToast(e, { title: "Couldn't load the note" });
      });
  }

  return (
    <List
      isLoading={search.isLoading}
      isShowingDetail={live}
      filtering={!live}
      throttle
      searchBarPlaceholder={live ? "Search your notes" : "Open a note"}
      onSearchTextChange={live ? setQuery : undefined}
      onSelectionChange={live ? load : undefined}
    >
      {search.error && !isUnauthorized(search.error) ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Couldn't reach Kanso"
          description={search.error.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={search.revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView title={query ? "No notes match" : "No notes yet"} />
      )}
      {rows.map((row) => (
        <Row key={row.id} row={row} books={books} live={live} preview={full[row.id]} session={session} />
      ))}
    </List>
  );
}

function isUnauthorized(e: Error): boolean {
  return e instanceof KansoError && e.kind === "unauthorized";
}

function Row(props: {
  row: NoteRow;
  books: Notebook[];
  live: boolean;
  preview: Preview | undefined;
  session: Session;
}) {
  const { row, books, live, preview, session } = props;
  const full = preview && "body" in preview ? preview : undefined;
  const act = noteActions(row);
  const updated = updatedLabel(row.updatedAt);
  const book = subtitleFor(row, books);
  return (
    <List.Item
      id={row.id}
      title={row.title}
      subtitle={live ? undefined : book}
      icon={row.locked ? Icon.Lock : Icon.Document}
      accessories={!live && updated ? [{ text: updated }] : []}
      detail={
        live ? (
          <List.Item.Detail
            markdown={
              preview && "failed" in preview ? unavailableMarkdown(row, preview.failed) : previewMarkdown(row, full)
            }
            metadata={
              <List.Item.Detail.Metadata>
                <List.Item.Detail.Metadata.Label title="Notebook" text={book || "Unknown"} />
                {updated && <List.Item.Detail.Metadata.Label title="Updated" text={updated} />}
              </List.Item.Detail.Metadata>
            }
          />
        ) : undefined
      }
      actions={
        <ActionPanel>
          <Action title="Open in Kanso" icon={Icon.AppWindow} onAction={() => void open(act.open)} />
          <Action.CopyToClipboard title="Copy Link" content={act.link} />
          <Action.CopyToClipboard title="Copy Title" content={act.title} shortcut={Keyboard.Shortcut.Common.Copy} />
          {hasTasks(row, full) && (
            <Action.Push
              title="Add Task Here"
              icon={Icon.Checkmark}
              target={<TaskForm session={session} note={{ id: row.id, title: row.title }} />}
            />
          )}
        </ActionPanel>
      }
    />
  );
}
