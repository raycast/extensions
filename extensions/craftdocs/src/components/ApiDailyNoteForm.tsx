import {
  Action,
  ActionPanel,
  Form,
  Icon,
  openExtensionPreferences,
  popToRoot,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { useRef, useState } from "react";
import { DailyNoteInput, saveDailyNote } from "../lib/dailyNoteApi";

export function ApiDailyNoteForm({ preferences }: { preferences: Preferences }) {
  const submitting = useRef(false);
  const [saving, setSaving] = useState(false);

  if (!preferences.apiUrl?.trim()) {
    return (
      <Form
        actions={
          <ActionPanel>
            <Action title="Open Extension Preferences" onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      >
        <Form.Description
          title="Connect Craft"
          text="Set a Craft API URL with write access to Daily Notes in extension preferences."
        />
      </Form>
    );
  }

  async function submit(values: DailyNoteInput) {
    if (submitting.current) return;
    if (!values.content.trim()) {
      await showToast({ style: Toast.Style.Failure, title: "Enter Content" });
      return;
    }

    submitting.current = true;
    setSaving(true);
    try {
      await saveDailyNote(values, preferences);
    } catch {
      submitting.current = false;
      setSaving(false);
      await showToast({
        style: Toast.Style.Failure,
        title: "Could Not Confirm Daily Note Update",
        message: "Check today's note before retrying. Verify your connection has write access to Daily Notes.",
        primaryAction: { title: "Open Extension Preferences", onAction: openExtensionPreferences },
      });
      return;
    }

    await popToRoot();
    await showHUD("Saved to today's Daily Note and copied to clipboard");
  }

  return (
    <Form
      navigationTitle="Add to Daily Note"
      isLoading={saving}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add to Daily Note" icon={Icon.Plus} onSubmit={submit} />
          <Action title="Open Extension Preferences" onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="content"
        title="Content"
        placeholder="What would you like to add to today's Daily Note?"
        autoFocus
      />
      <Form.Checkbox id="asTask" label="Add as an unchecked task" defaultValue={false} />
      <Form.Description title="Destination" text="Today’s Daily Note in the Space linked to your Craft API URL" />
    </Form>
  );
}
