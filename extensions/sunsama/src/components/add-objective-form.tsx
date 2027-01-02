import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { FormValidation, useForm } from "@raycast/utils";
import { useRef, useState } from "react";
import { useFormSession } from "../lib/use-form-session";
import { createObjective } from "../lib/sunsama-client";
import { runWithToast } from "../lib/errors";
import {
  ChannelDropdown,
  RefreshChannelsAction,
  useChannels,
} from "./channel-dropdown";

interface Props {
  /** First day of the week the objective belongs to (YYYY-MM-DD). */
  weekStartDay: string;
  onSaved: () => void;
}

interface FormValues {
  title: string;
  notes: string;
  channel: string;
}

export function AddObjectiveForm({ weekStartDay, onSaved }: Props) {
  const { pop } = useNavigation();
  const [saving, setSaving] = useState(false);
  // A second submit would add the objective twice.
  const inFlight = useRef(false);
  const channels = useChannels();

  const { handleSubmit, itemProps, setValue } = useForm<FormValues>({
    async onSubmit(values) {
      if (inFlight.current) return;
      inFlight.current = true;
      setSaving(true);
      const ok = await runWithToast(
        {
          pending: "Adding objective…",
          success: "Objective added",
          failure: "Failed to add objective",
        },
        async () => {
          await submitSession(Boolean(values.channel));
          await createObjective({
            title: values.title.trim(),
            weekStartDay,
            notes: values.notes.trim() || undefined,
            channel: values.channel || undefined,
          });
        },
      );
      setSaving(false);
      inFlight.current = false;
      if (ok) {
        onSaved();
        pop();
      }
    },
    initialValues: { title: "", notes: "", channel: "" },
    validation: { title: FormValidation.Required },
  });
  const submitSession = useFormSession(() => setValue("channel", ""));

  return (
    <Form
      isLoading={saving}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Add Objective"
            icon={Icon.BullsEye}
            onSubmit={handleSubmit}
          />
          <RefreshChannelsAction channels={channels} />
        </ActionPanel>
      }
    >
      <Form.TextField
        {...itemProps.title}
        title="Objective"
        placeholder="What should be true by the end of the week"
        autoFocus
      />
      <Form.TextArea
        {...itemProps.notes}
        title="Notes"
        placeholder="Optional details (Markdown supported)"
        enableMarkdown
      />
      <ChannelDropdown {...itemProps.channel} channels={channels} />
    </Form>
  );
}
