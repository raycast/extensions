import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { FormValidation, useForm } from "@raycast/utils";
import { basename } from "node:path";
import { useState } from "react";
import type { Capture } from "./history-store";
import { saveCaptures } from "./save-captures";

export function SaveCapturesForm({ captures }: { captures: Capture[] }) {
  const { pop } = useNavigation();
  // Trying again only saves what failed, so the others aren't saved twice.
  const [unsaved, setUnsaved] = useState(captures);
  const [isSaving, setIsSaving] = useState(false);

  const { handleSubmit, itemProps } = useForm<{ folder: string[] }>({
    onSubmit: ({ folder: [folder] }) => save(folder),
    validation: { folder: FormValidation.Required },
  });

  async function save(folder: string) {
    if (isSaving) {
      return false;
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
      return false;
    }

    toast.style = Toast.Style.Success;
    toast.title = `Saved ${countCaptures(unsaved.length)}`;
    toast.message = `to ${basename(folder)}`;
    pop();
    return true;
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
        title="Folder"
        info="Existing files are never overwritten."
        allowMultipleSelection={false}
        canChooseDirectories
        canChooseFiles={false}
        storeValue
        {...itemProps.folder}
      />
    </Form>
  );
}

function countCaptures(count: number, titleCase = false): string {
  const noun = titleCase ? "Capture" : "capture";
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}
