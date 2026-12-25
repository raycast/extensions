import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useState } from "react";

import { noteTitle, type Note } from "../lib/core";
import { pinnu } from "../lib/pinnu";

export function AddItemsForm({ note, onAdded }: { note: Note; onAdded?: () => void }) {
  const { pop } = useNavigation();
  const [busy, setBusy] = useState(false);

  async function submit({ items }: { items: string }) {
    setBusy(true);
    try {
      await pinnu.addToChecklist(note.id, items);
      await showToast({ style: Toast.Style.Success, title: "Added to checklist" });
      onAdded?.();
      pop();
    } catch (error) {
      await showFailureToast(error, { title: "Could not add to the checklist" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Form
      isLoading={busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add to Checklist" icon={Icon.Plus} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Checklist" text={noteTitle(note)} />
      <Form.TextArea id="items" title="Items" placeholder="One item per line" />
    </Form>
  );
}
