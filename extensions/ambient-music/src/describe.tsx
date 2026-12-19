import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { useState } from "react";
import { PROVIDER_NAME, provider, writeStyle } from "./ai";
import { addCustom, refreshMenuBar } from "./lib";

export default function Describe() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const who = provider();
  const { pop } = useNavigation();

  async function submit(values: { describe: string }) {
    const text = values.describe.trim();
    if (!text) {
      setError("Describe the music you want");
      return;
    }
    setBusy(true);
    try {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Writing your style" });
      try {
        const made = addCustom(await writeStyle(text));
        await refreshMenuBar();
        toast.style = Toast.Style.Success;
        toast.title = "Playing " + made.style.label;
        toast.message = made.style.desc;
        pop();
      } catch (e) {
        toast.style = Toast.Style.Failure;
        toast.title = "Could not write the style";
        toast.message = e instanceof Error ? e.message : String(e);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Form
      isLoading={busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Write It" icon={Icon.Wand} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Describe the music you want. It is written as a style for the same instruments and listed under Yours." />
      <Form.TextArea
        id="describe"
        title="Your Music"
        placeholder="Rain on a greenhouse roof, a slow Rhodes, no drums…"
        error={error}
        onChange={() => setError(undefined)}
      />
      <Form.Description
        title="Written By"
        text={
          who
            ? PROVIDER_NAME[who]
            : "No AI found. Use Raycast Pro, or pick Claude Code or Codex in the extension preferences."
        }
      />
    </Form>
  );
}
