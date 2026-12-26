import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { basename } from "node:path";
import { useState } from "react";
import type { Capture } from "./history-store";
import { saveCaptures } from "./save-captures";

export function SaveCapturesForm({ captures }: { captures: Capture[] }) {
  const { pop } = useNavigation();
  // Trying again only saves what failed, so the others aren't saved twice.
  const [unsaved, setUnsaved] = useState(captures);
  const [error, setError] = useState<string>();
  const [isSaving, setIsSaving] = useState(false);

  async function handleSubmit({ folder: [folder] }: { folder: string[] }) {
    if (isSaving) {
      return;
    }
    if (!folder) {
      setError("Choose a folder");
      return;
    }

    setIsSaving(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: `Saving ${countCaptures(unsaved.length)}` });
    const { failed, reason } = await saveCaptures(unsaved, folder);
    setIsSaving(false);

    if (failed.length > 0) {
      setUnsaved(failed);
      toast.style = Toast.Style.Failure;
      toast.title = `Could not save ${failed.length} of ${countCaptures(unsaved.length)}`;
      toast.message = reason;
      return;
    }

    toast.style = Toast.Style.Success;
    toast.title = `Saved ${countCaptures(unsaved.length)}`;
    toast.message = `to ${basename(folder)}`;
    pop();
  }

  return (
    <Form
      isLoading={isSaving}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={`Save ${countCaptures(unsaved.length, true)}`}
            icon={Icon.SaveDocument}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        id="folder"
        title="Folder"
        info="Existing files are never overwritten."
        allowMultipleSelection={false}
        canChooseDirectories
        canChooseFiles={false}
        storeValue
        error={error}
        onChange={() => setError(undefined)}
      />
    </Form>
  );
}

function countCaptures(count: number, titleCase = false): string {
  const noun = titleCase ? "Capture" : "capture";
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}
