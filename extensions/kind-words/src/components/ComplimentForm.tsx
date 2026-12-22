import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { useRef } from "react";
import { SETTING_LABEL, TONE_LABEL } from "../lib/compliments";
import type { CustomCompliment } from "../lib/storage";
import { SETTINGS, TONES, type Setting, type Tone } from "../types";

interface ComplimentFormProps {
  existing?: Pick<CustomCompliment, "id" | "text" | "tone" | "setting">;
  onSave: (entry: { id?: string; text: string; tone: Tone; setting: Setting }) => Promise<unknown>;
}

const MAX_LENGTH = 280;

const oneLine = (text: string | undefined) => (text ?? "").replace(/\s+/g, " ").trim();

export function ComplimentForm({ existing, onSave }: ComplimentFormProps) {
  const { pop } = useNavigation();
  const isSaving = useRef(false);
  const { handleSubmit, itemProps } = useForm<{ text: string; tone: string; setting: string }>({
    initialValues: {
      text: existing?.text ?? "",
      tone: existing?.tone ?? "warm",
      setting: existing?.setting ?? "work",
    },
    validation: {
      text: (value) => {
        const { length } = oneLine(value);
        if (length === 0) return "Write the compliment first";
        if (length > MAX_LENGTH) return `Keep it to ${MAX_LENGTH} characters`;
      },
    },
    async onSubmit({ text, tone, setting }) {
      if (isSaving.current) return false;
      isSaving.current = true;
      try {
        await onSave({ id: existing?.id, text: oneLine(text), tone: tone as Tone, setting: setting as Setting });
      } catch (error) {
        isSaving.current = false;
        await showFailureToast(error, { title: "Couldn't save the compliment" });
        return false;
      }
      await showToast({ style: Toast.Style.Success, title: existing ? "Compliment updated" : "Compliment added" });
      pop();
    },
  });

  return (
    <Form
      navigationTitle={existing ? "Edit Compliment" : "Add Compliment"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={existing ? "Save Changes" : "Add Compliment"}
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextArea
        {...itemProps.text}
        title="Compliment"
        placeholder="Your reviews make my code easier to read a month later"
        info="Write it the way you'd send it. It shows up in Random and Quick Compliment."
      />
      <Form.Dropdown {...itemProps.tone} title="Tone">
        {TONES.map((t) => (
          <Form.Dropdown.Item key={t} value={t} title={TONE_LABEL[t]} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown
        {...itemProps.setting}
        title="For"
        info="Random and Quick Compliment only pick it when the Compliments For preference includes it."
      >
        {SETTINGS.map((s) => (
          <Form.Dropdown.Item key={s} value={s} title={SETTING_LABEL[s]} />
        ))}
      </Form.Dropdown>
    </Form>
  );
}
