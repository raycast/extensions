import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { useState } from "react";
import { SETTING_LABEL, TONE_LABEL } from "../lib/compliments";
import type { CustomCompliment } from "../lib/storage";
import { SETTINGS, TONES, type Setting, type Tone } from "../types";

interface ComplimentFormProps {
  existing?: Pick<CustomCompliment, "id" | "text" | "tone" | "setting">;
  onSave: (entry: { id?: string; text: string; tone: Tone; setting: Setting }) => Promise<unknown>;
}

const MAX_LENGTH = 280;

export function ComplimentForm({ existing, onSave }: ComplimentFormProps) {
  const { pop } = useNavigation();
  const [textError, setTextError] = useState<string | undefined>();

  async function submit(values: { text: string; tone: string; setting: string }) {
    const text = values.text.replace(/\s+/g, " ").trim();
    if (!text) return setTextError("Write the compliment first");
    if (text.length > MAX_LENGTH) return setTextError(`Keep it under ${MAX_LENGTH} characters`);
    try {
      await onSave({ id: existing?.id, text, tone: values.tone as Tone, setting: values.setting as Setting });
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Couldn't save the compliment",
        message: error instanceof Error ? error.message : String(error),
      });
      return;
    }
    await showToast({ style: Toast.Style.Success, title: existing ? "Compliment updated" : "Compliment added" });
    pop();
  }

  return (
    <Form
      navigationTitle={existing ? "Edit Compliment" : "Add Compliment"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={existing ? "Save Changes" : "Add Compliment"} icon={Icon.Check} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="text"
        title="Compliment"
        placeholder="Your reviews make my code easier to read a month later"
        defaultValue={existing?.text}
        error={textError}
        onChange={() => textError && setTextError(undefined)}
        info="Write it the way you'd send it. It shows up in Random and Quick Compliment."
      />
      <Form.Dropdown id="tone" title="Tone" defaultValue={existing?.tone ?? "warm"}>
        {TONES.map((t) => (
          <Form.Dropdown.Item key={t} value={t} title={TONE_LABEL[t]} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown
        id="setting"
        title="For"
        defaultValue={existing?.setting ?? "work"}
        info="Your own compliments always appear, whatever the Compliments For preference says."
      >
        {SETTINGS.map((s) => (
          <Form.Dropdown.Item key={s} value={s} title={SETTING_LABEL[s]} />
        ))}
      </Form.Dropdown>
    </Form>
  );
}
