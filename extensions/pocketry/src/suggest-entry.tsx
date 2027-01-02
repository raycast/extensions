import { Action, ActionPanel, Form, popToRoot, showToast, Toast } from "@raycast/api";
import { useState } from "react";
import { cli, reportError } from "./pocketry";

/** Sends text to Pocketry as a suggestion. Nothing is saved until you choose Add in the Pocketry window. */
export default function Command() {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);

  async function submit() {
    if (!text.trim()) {
      await showToast({ style: Toast.Style.Failure, title: "Type the text to suggest first" });
      return;
    }
    setSending(true);
    try {
      await cli(["propose", text]);
      await showToast({
        style: Toast.Style.Success,
        title: "Sent to Pocketry",
        message: "Choose Add in the Pocketry window to save it",
      });
      await popToRoot();
    } catch (error) {
      await reportError(error);
    } finally {
      setSending(false);
    }
  }

  return (
    <Form
      isLoading={sending}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Suggest to Pocketry" onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Pocketry shows the suggestion in its window. It is saved only when you choose Add there." />
      <Form.TextArea
        id="text"
        title="Text"
        placeholder="What to add to your clipboard history"
        value={text}
        onChange={setText}
      />
    </Form>
  );
}
