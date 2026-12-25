import { Action, ActionPanel, Form, Icon, popToRoot, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useState } from "react";

import { pinnu } from "./lib/pinnu";

type Values = { title: string; content: string; checklist: boolean };

export default function AddNote() {
  const [busy, setBusy] = useState(false);

  async function submit(values: Values) {
    setBusy(true);
    try {
      await pinnu.addNote(values);
      await showHUD("Note added to Pinnu");
      await popToRoot();
    } catch (error) {
      await showFailureToast(error, { title: "Could not add the note" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Form
      isLoading={busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Note" icon={Icon.Plus} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField id="title" title="Title" placeholder="Title" />
      <Form.TextArea id="content" title="Content" placeholder="Markdown" enableMarkdown />
      <Form.Checkbox id="checklist" label="Make each line a checklist item" />
    </Form>
  );
}
