import { draftLink } from "./link";
import {
  Action,
  ActionPanel,
  Form,
  Toast,
  closeMainWindow,
  getApplications,
  open,
  showToast,
  popToRoot,
} from "@raycast/api";
import { useState } from "react";

export default function Command() {
  return <TaskForm />;
}

export function TaskForm({ selection = "" }: { selection?: string }) {
  const [error, setError] = useState<string>();
  const lines = selection.trim().split(/\r?\n/);
  const long = lines[0].length > 120;
  async function submit({ title, notes }: { title: string; notes: string }) {
    if (!title.trim()) return setError("Enter a task title.");
    const url = draftLink(title, notes);
    if (url.length > 8192)
      return setError("Shorten the title or notes before opening Mocha.");
    try {
      const app = (await getApplications("mocha://new-task")).find(
        (a) => a.bundleId === "com.studiothm.mocha",
      );
      if (!app) throw new Error("Missing Mocha");
      await open(url, app);
    } catch {
      await showToast({
        style: Toast.Style.Failure,
        title: "Couldn’t open Mocha",
        message: "Install and launch the latest Mocha Mac app first.",
      });
      return;
    }
    await closeMainWindow();
    await popToRoot();
  }
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Open Draft in Mocha" onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="title"
        title="Task"
        defaultValue={long ? "" : lines[0]}
        placeholder="What needs doing?"
        error={error}
        onChange={() => setError(undefined)}
      />
      <Form.TextArea
        id="notes"
        title="Notes"
        defaultValue={long ? selection : lines.slice(1).join("\n")}
        placeholder="Add context or paste a source link"
        onChange={() => setError(undefined)}
      />
      <Form.Description text="Review and save the draft in the Mocha Mac app." />
    </Form>
  );
}
