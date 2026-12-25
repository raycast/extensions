import { Action, ActionPanel, Form, List, popToRoot, showToast, Toast, useNavigation } from "@raycast/api";
import { useState } from "react";

import { NOTE_TEXT_MAX } from "./api/config";
import { addSessionNote, fetchProfile, fetchSessions } from "./api/promethee";
import type { FocusSession } from "./api/types";
import { ErrorList, showError } from "./components/feedback";
import { addCalendarDays, startOfZonedDay, todayIso } from "./lib/dates";
import { isActiveSession } from "./lib/format";
import { openPromethee } from "./lib/open-promethee";
import { useAsyncData } from "./lib/use-async";

export default function Command() {
  const [nonce, setNonce] = useState(0);
  const state = useAsyncData(`sessions:${nonce}`, loadSessionChoices);
  if (state.isLoading && !state.data) return <List isLoading />;
  if (state.error) return <ErrorList error={state.error} onRetry={() => setNonce((value) => value + 1)} />;
  if ((state.data?.length ?? 0) === 0) {
    return (
      <List>
        <List.EmptyView
          title="No focus session running"
          description="There is no active or recent session to attach a note to."
          actions={
            <ActionPanel>
              <Action title="Open Promethee" onAction={() => openPromethee()} />
              <Action title="Retry" onAction={() => setNonce((value) => value + 1)} />
            </ActionPanel>
          }
        />
      </List>
    );
  }
  return <AddSessionNoteForm sessions={state.data ?? []} loading={state.isLoading} />;
}

export function AddSessionNoteForm({
  sessions = [],
  sessionId,
  loading = false,
  embedded = false,
}: {
  sessions?: FocusSession[];
  sessionId?: string;
  loading?: boolean;
  embedded?: boolean;
}) {
  const navigation = useNavigation();
  const [selected, setSelected] = useState(sessionId ?? sessions[0]?.id ?? "");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    const trimmed = text.trim();
    if (!selected) {
      await showToast({ style: Toast.Style.Failure, title: "Choose a session" });
      return;
    }
    if (!trimmed) {
      await showToast({ style: Toast.Style.Failure, title: "Enter a note" });
      return;
    }
    if (trimmed.length > NOTE_TEXT_MAX) {
      await showToast({ style: Toast.Style.Failure, title: "Keep the note to 4,000 characters or fewer" });
      return;
    }
    setBusy(true);
    try {
      await addSessionNote(selected, trimmed);
      await showToast({ style: Toast.Style.Success, title: "Note added" });
      if (embedded) navigation.pop();
      else await popToRoot();
    } catch (error) {
      await showError(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Form
      isLoading={loading || busy}
      navigationTitle={embedded ? "Add Session Note" : undefined}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Note" onSubmit={() => submit()} />
        </ActionPanel>
      }
    >
      <Form.Dropdown id="session" title="Session" value={selected} onChange={setSelected}>
        {sessions.map((session) => (
          <Form.Dropdown.Item key={session.id} value={session.id ?? ""} title={session.taskText || "Focus session"} />
        ))}
        {sessionId && !sessions.some((session) => session.id === sessionId) ? (
          <Form.Dropdown.Item value={sessionId} title="Current Session" />
        ) : null}
      </Form.Dropdown>
      <Form.TextArea
        id="text"
        title="Note"
        placeholder="Note for this session"
        value={text}
        onChange={setText}
        autoFocus
      />
    </Form>
  );
}

async function loadSessionChoices(): Promise<FocusSession[]> {
  const profile = await fetchProfile();
  const timezone = profile.timezone ?? "UTC";
  const today = todayIso(timezone);
  const from = startOfZonedDay(addCalendarDays(today, -6), timezone);
  const recent = await fetchSessions(from, Date.now());
  const active = isActiveSession(profile.session) && profile.session.id ? [profile.session] : [];
  const seen = new Set(active.map((session) => session.id));
  return [...active, ...recent.filter((session) => session.id && !seen.has(session.id))];
}
