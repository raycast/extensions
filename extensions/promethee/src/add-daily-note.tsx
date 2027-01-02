import { Action, ActionPanel, Alert, Form, confirmAlert, popToRoot, showToast, Toast } from "@raycast/api";
import { useState } from "react";

import { NOTE_TEXT_MAX } from "./api/config";
import { needsSignIn } from "./api/errors";
import { addDailyNote, fetchProfile } from "./api/promethee";
import { ErrorList, showError } from "./components/feedback";
import { dateToIso, isoToLocalNoon, todayIso } from "./lib/dates";
import { useAsyncData } from "./lib/use-async";

export default function Command() {
  const [nonce, setNonce] = useState(0);
  const profile = useAsyncData(`me:${nonce}`, () => fetchProfile());
  const today = todayIso(profile.data?.timezone);
  const [text, setText] = useState("");
  const [date, setDate] = useState<Date | null>(null);
  const [mode, setMode] = useState<"append" | "replace">("append");
  const [busy, setBusy] = useState(false);
  const selected = date ?? isoToLocalNoon(today);

  if (profile.error && needsSignIn(profile.error)) {
    return <ErrorList error={profile.error} onRetry={() => setNonce((value) => value + 1)} />;
  }

  async function submit() {
    const trimmed = text.trim();
    if (!trimmed) {
      await showToast({ style: Toast.Style.Failure, title: "Enter a note" });
      return;
    }
    if (trimmed.length > NOTE_TEXT_MAX) {
      await showToast({ style: Toast.Style.Failure, title: "Keep the note to 4,000 characters or fewer" });
      return;
    }
    if (mode === "replace") {
      const confirmed = await confirmAlert({
        title: "Replace Daily Note?",
        message: "Replace overwrites the note for this day.",
        primaryAction: { title: "Replace", style: Alert.ActionStyle.Destructive },
        dismissAction: { title: "Cancel" },
      });
      if (!confirmed) return;
    }
    const iso = dateToIso(selected);
    if (!iso) return;
    setBusy(true);
    try {
      await addDailyNote(trimmed, iso, mode);
      await showToast({ style: Toast.Style.Success, title: mode === "replace" ? "Note replaced" : "Note added" });
      await popToRoot();
    } catch (error) {
      await showError(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Form
      isLoading={profile.isLoading || busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={mode === "replace" ? "Replace Note" : "Add Note"} onSubmit={() => submit()} />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="text"
        title="Note"
        placeholder="What do you want to remember?"
        value={text}
        onChange={setText}
        autoFocus
      />
      <Form.DatePicker id="date" title="Date" type={Form.DatePicker.Type.Date} value={selected} onChange={setDate} />
      <Form.Dropdown id="mode" title="Mode" value={mode} onChange={(value) => setMode(value as "append" | "replace")}>
        <Form.Dropdown.Item value="append" title="Append" />
        <Form.Dropdown.Item value="replace" title="Replace" />
      </Form.Dropdown>
      <Form.Description
        title="Replace"
        text="Replace asks you to confirm before it overwrites the note for that day."
      />
    </Form>
  );
}
