import { Action, ActionPanel, Form, Toast, open, popToRoot, showToast } from "@raycast/api";
import { useState } from "react";
import {
  INBOX_ID,
  Notebook,
  createdId,
  errorCopy,
  noteArgs,
  noteLink,
  notebookChoices,
  notebookName,
} from "./capture-logic";
import { Gate, Session, useKansoRead } from "./gate";
import { createNote, listNotebooks } from "./kanso";
import { env } from "./session";

export default function Command() {
  return <Gate>{(session) => <CaptureForm session={session} />}</Gate>;
}

const TEXT = "capture.text";
const BOOK = "capture.book";

function CaptureForm({ session }: { session: Session }) {
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  // The Inbox is always offered, so a failed read still leaves a usable form.
  const { data, isLoading } = useKansoRead(session, "Couldn't load your notebooks", listNotebooks);
  const books: Notebook[] = notebookChoices(data ?? []);

  async function submit(values: { text: string; book: string }) {
    if (values.text.trim() === "") {
      setError("Type something to capture.");
      return;
    }
    setSaving(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Saving…" });
    try {
      const made = await createNote(env, session.port, session.key, noteArgs(values.text, values.book));
      const id = createdId(made);
      toast.style = Toast.Style.Success;
      toast.title = `Saved to ${notebookName(books, values.book)}`;
      if (id) toast.primaryAction = { title: "Open in Kanso", onAction: () => void open(noteLink(id)) };
      session.drafts.delete(TEXT);
      session.drafts.delete(BOOK);
      await popToRoot({ clearSearchBar: true });
    } catch (e) {
      if (await session.reconnect(e)) {
        toast.hide();
        return;
      }
      const { title, message } = errorCopy(e);
      toast.style = Toast.Style.Failure;
      toast.title = title;
      toast.message = message;
    } finally {
      setSaving(false);
    }
  }

  return (
    <Form
      isLoading={isLoading || saving}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save to Kanso" onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="text"
        title="Note"
        placeholder="First line is the title. The rest is the note."
        error={error}
        defaultValue={session.drafts.get(TEXT)}
        onChange={(value) => {
          session.drafts.set(TEXT, value);
          setError(undefined);
        }}
        autoFocus
      />
      <Form.Dropdown
        id="book"
        title="Notebook"
        defaultValue={session.drafts.get(BOOK) ?? INBOX_ID}
        onChange={(value) => session.drafts.set(BOOK, value)}
      >
        {books.map((b) => (
          <Form.Dropdown.Item key={b.id} value={b.id} title={b.name} />
        ))}
      </Form.Dropdown>
    </Form>
  );
}
