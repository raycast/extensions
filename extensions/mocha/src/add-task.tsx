import {
  Action,
  ActionPanel,
  Form,
  Detail,
  Toast,
  showToast,
  showHUD,
  popToRoot,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useRef, useState } from "react";
import { liveTasksEnabled } from "./release";
import { create } from "./api";
import { draft, splitSelection } from "./tasks";
import { explain } from "./feedback";

export default function Command() {
  return liveTasksEnabled ? <TaskForm /> : <InstallMocha />;
}
export function InstallMocha() {
  return (
    <Detail markdown="Install Mocha from the Raycast Store to use tasks." />
  );
}
export function TaskForm({ selection = "" }: { selection?: string }) {
  const { title, notes } = splitSelection(selection);
  const submitting = useRef(false);
  const [error, setError] = useState<string>();
  async function submit(values: {
    title: string;
    notes: string;
    due?: Date | null;
  }) {
    if (submitting.current) return;
    if (!values.title.trim()) return setError("Enter a task title.");
    submitting.current = true;
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Saving task…",
    });
    try {
      await create(draft(values.title, values.notes, values.due));
    } catch (e) {
      submitting.current = false;
      await toast.hide();
      await showFailureToast(new Error(explain(e)), {
        title: "Couldn’t save task",
      });
      return;
    }
    await toast.hide();
    await popToRoot();
    await showHUD("Task added to Mocha");
  }
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Task to Mocha" onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="title"
        title="Task"
        defaultValue={title}
        placeholder="What needs doing?"
        error={error}
        onChange={() => setError(undefined)}
      />
      <Form.TextArea
        id="notes"
        title="Notes"
        defaultValue={notes}
        placeholder="Add context or paste a source link"
      />
      <Form.DatePicker
        id="due"
        title="Due"
        type={Form.DatePicker.Type.DateTime}
      />
    </Form>
  );
}
