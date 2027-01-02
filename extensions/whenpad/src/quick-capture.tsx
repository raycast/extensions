import {
  Action,
  ActionPanel,
  Form,
  Icon,
  launchCommand,
  LaunchType,
  openExtensionPreferences,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { failureMessage, horizons, request, UnconfirmedWrite, usePad } from "./whenpad";

export default function QuickCapture({ returnToToday }: { returnToToday?: () => void }) {
  const { pop } = useNavigation();
  const [text, setText] = useState("");
  const [bucket, setBucket] = useState("auto");
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const edits = useRef(0);
  const { result, error, loading } = usePad("preview", text, bucket === "auto" ? "" : bucket);

  // Leaving the form while a write is pending must not reopen the list later.
  useEffect(() => {
    return () => {
      edits.current++;
    };
  }, []);

  async function save(values: { text: string; bucket: string }) {
    if (pending.current) return;
    if (!values.text.trim()) {
      await showToast({ style: Toast.Style.Failure, title: "Enter a task first" });
      return;
    }
    pending.current = true;
    setSaving(true);
    const submitted = edits.current;
    try {
      let saved;
      try {
        saved = await request({
          op: "add",
          text: values.text,
          bucket: values.bucket === "auto" ? undefined : values.bucket,
        });
      } catch (error) {
        await showFailureToast(failureMessage(error), {
          title: error instanceof UnconfirmedWrite ? "Couldn’t confirm save" : "Task not saved",
        });
        return;
      }
      const title = `Added to ${saved.destination}`;
      if (submitted !== edits.current) {
        await showToast({ style: Toast.Style.Success, title });
        return;
      }
      setText("");
      if (returnToToday) {
        returnToToday();
        pop();
        return;
      }
      try {
        await launchCommand({ name: "show-today", type: LaunchType.UserInitiated });
      } catch {
        // The write already succeeded, even if the list command is disabled.
        await showToast({
          style: Toast.Style.Success,
          title,
          message: "Couldn’t open Show Today and Echoes.",
        });
      }
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return (
    <Form
      isLoading={loading || saving}
      enableDrafts={false}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={result ? `Add to ${result.destination}` : "Add Task"}
            icon={Icon.Plus}
            onSubmit={save}
          />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="text"
        title="Task"
        autoFocus
        value={text}
        onChange={(value) => {
          edits.current++;
          setText(value);
        }}
        placeholder="Water the ferns tomorrow"
        error={error}
        storeValue={false}
      />
      <Form.Dropdown
        id="bucket"
        title="Horizon"
        value={bucket}
        onChange={(value) => {
          edits.current++;
          setBucket(value);
        }}
        storeValue={false}
      >
        <Form.Dropdown.Item
          value="auto"
          title={bucket === "auto" && result ? `Automatic · ${result.destination}` : "Automatic"}
        />
        {horizons.map(([value, title]) => (
          <Form.Dropdown.Item key={value} value={value} title={title} />
        ))}
      </Form.Dropdown>
      {result ? (
        <Form.Description title="Preview" text={result.title ?? ""} />
      ) : (
        <Form.Description
          title="WhenPad"
          text="Type a date or horizon, like “Call Sam tomorrow”. Without a date, Automatic uses Today."
        />
      )}
    </Form>
  );
}
