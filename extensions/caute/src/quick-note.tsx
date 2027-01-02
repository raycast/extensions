import { randomUUID } from "node:crypto";
import { Action, ActionPanel, Form, type LaunchProps, popToRoot, showToast, Toast } from "@raycast/api";
import { useRef, useState } from "react";
import { keyKeeper, writeNote } from "./lib/save";
import { inWords, openAction } from "./lib/say";
import { api } from "./lib/session";
import { SpaceField } from "./lib/SpaceField";

interface Values {
  body: string;
  space: string;
}

export default function QuickNote(props: LaunchProps<{ draftValues: Values }>) {
  const [saving, setSaving] = useState(false);
  const keyFor = useRef(keyKeeper(randomUUID)).current;

  async function submit({ body, space }: Values) {
    if (saving) return;
    if (!body.trim()) {
      await showToast({ style: Toast.Style.Failure, title: "Write something first" });
      return;
    }
    setSaving(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Saving your note" });
    try {
      const note = await writeNote(api, body, { spaceId: space || undefined }, keyFor(body, space));
      toast.style = Toast.Style.Success;
      toast.title = "Note saved to Caute";
      toast.primaryAction = openAction(note.id);
      await popToRoot();
    } catch (error) {
      setSaving(false);
      toast.style = Toast.Style.Failure;
      toast.title = "Your note wasn't saved";
      toast.message = inWords(error);
    }
  }

  return (
    <Form
      enableDrafts
      isLoading={saving}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Note" onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="body"
        title="Note"
        placeholder="Write your note"
        enableMarkdown
        autoFocus
        defaultValue={props.draftValues?.body ?? props.fallbackText}
      />
      <SpaceField chosen={props.draftValues?.space} />
    </Form>
  );
}
