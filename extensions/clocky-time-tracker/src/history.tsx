import {
  Action,
  ActionPanel,
  Alert,
  Form,
  Icon,
  Keyboard,
  List,
  confirmAlert,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useMemo, useState } from "react";
import { showFailureToast, usePromise } from "@raycast/utils";
import { saveEdit, useNow } from "./use-clocky";
import { getSessions, getLeave, withDataLock, setLeave, stopTrackingToday } from "./storage";
import { LeaveActions } from "./leave-actions";
import { Pause, Session } from "./types";
import {
  allPausesWithinSession,
  dayKeyFromIso,
  formatDayLabel,
  formatTime,
  getWorkAndBreak,
  hasAnotherOpenSession,
  hasOverlappingPause,
  hasOverlappingSession,
  isClosedWithFutureEnd,
  isOpenWithFutureStart,
  isPauseWithinSession,
  msBetween,
  msToClock,
  newSessionId,
} from "./utils";

type SessionFormValues = {
  start: Date;
  end?: Date;
};

type PauseFormValues = {
  start: Date;
  end?: Date;
};

async function loadHistory() {
  return withDataLock(async () => {
    const [sessions, leave] = await Promise.all([getSessions(), getLeave()]);
    return { sessions, leave };
  });
}

function HistoryLoadState({
  records,
  isLoading,
  retry,
}: {
  records: "sessions" | "pauses";
  isLoading: boolean;
  retry: () => Promise<unknown>;
}) {
  return (
    <List isLoading={isLoading} searchBarPlaceholder={`Filter ${records}`}>
      <List.EmptyView
        title={isLoading ? `Loading ${records}…` : `Could not load ${records}`}
        icon={isLoading ? Icon.Clock : Icon.ExclamationMark}
        description={isLoading ? undefined : "Clocky could not read your local records. Try loading them again."}
        actions={
          isLoading ? undefined : (
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={async () => {
                  await retry();
                }}
              />
            </ActionPanel>
          )
        }
      />
    </List>
  );
}

export default function Command() {
  const { data, error, isLoading, revalidate } = usePromise(loadHistory);
  const refresh = async () => {
    await revalidate();
  };

  const groups = useMemo(() => {
    if (!data) return [];
    const { sessions, leave } = data;
    const map = new Map<string, { sessions: Session[]; date: Date }>();
    for (const session of sessions) {
      const key = dayKeyFromIso(session.start);
      const entry = map.get(key) ?? { sessions: [], date: new Date(session.start) };
      entry.sessions.push(session);
      if (!entry.date) entry.date = new Date(session.start);
      map.set(key, entry);
    }
    for (const key of Object.keys(leave)) {
      const entry = map.get(key) ?? { sessions: [], date: dayFromKey(key) };
      map.set(key, entry);
    }
    const list = Array.from(map.entries()).map(([key, entry]) => {
      const sorted = [...entry.sessions].sort((a, b) => new Date(b.start).getTime() - new Date(a.start).getTime());
      const date = sorted[0] ? new Date(sorted[0].start) : entry.date;
      return { key, date, sessions: sorted, leave: leave[key] };
    });
    list.sort((a, b) => b.date.getTime() - a.date.getTime());
    return list;
  }, [data]);

  if (error || !data) return <HistoryLoadState records="sessions" isLoading={isLoading} retry={revalidate} />;

  const addSession = async (values: SessionFormValues): Promise<boolean> => {
    const saved = await saveEdit(async ({ saveSessions }) => {
      const updated = await getSessions();
      if (!values.end && hasAnotherOpenSession(updated)) {
        await showToast(Toast.Style.Failure, "Another session is already open");
        return false;
      }
      if (hasOverlappingSession(updated, values.start, values.end ?? null)) {
        await showToast(Toast.Style.Failure, "Session overlaps another session");
        return false;
      }
      updated.push({
        id: newSessionId(),
        start: values.start.toISOString(),
        end: values.end?.toISOString(),
        pauses: [],
      });
      updated.sort((a, b) => new Date(b.start).getTime() - new Date(a.start).getTime());
      await saveSessions(updated);
      return true;
    });
    if (saved) {
      await refresh();
      await showToast(Toast.Style.Success, "Session added");
    }
    return saved;
  };

  const updateSession = async (original: Session, values: SessionFormValues): Promise<boolean> => {
    const { id } = original;
    const saved = await saveEdit(async ({ saveSessions }) => {
      const updated = await getSessions();
      const session = updated.find((s) => s.id === id);
      if (!session) {
        await showToast(Toast.Style.Failure, "Session not found");
        return false;
      }
      if (session.start !== original.start || session.end !== original.end) {
        await showToast(Toast.Style.Failure, "Session changed. Reopen it before editing");
        return false;
      }
      if (!values.end && hasAnotherOpenSession(updated, id)) {
        await showToast(Toast.Style.Failure, "Another session is already open");
        return false;
      }
      if (hasOverlappingSession(updated, values.start, values.end ?? null, id)) {
        await showToast(Toast.Style.Failure, "Session overlaps another session");
        return false;
      }
      if (!allPausesWithinSession(session.pauses, values.start, values.end ?? null)) {
        await showToast(
          Toast.Style.Failure,
          "Pause would fall outside the session",
          "Adjust or delete the pause first",
        );
        return false;
      }
      const wasOpen = !session.end;
      // Manual edits take ownership of an open Session. Do not trim the user's changes on the next tick.
      if (!values.end) delete session.automatic;
      delete session.lastActivity;
      session.start = values.start.toISOString();
      session.end = values.end ? values.end.toISOString() : undefined;
      session.pauses = session.pauses ?? [];
      updated.sort((a, b) => new Date(b.start).getTime() - new Date(a.start).getTime());
      await saveSessions(updated);
      if (wasOpen && values.end) await stopTrackingToday();
      return true;
    });
    if (saved) {
      await refresh();
      await showToast(Toast.Style.Success, "Session updated");
    }
    return saved;
  };

  const deleteSession = async (id: string) => {
    const confirmed = await confirmAlert({
      title: "Delete session?",
      message: "This will remove the session and its pauses.",
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    const saved = await saveEdit(async ({ saveSessions }) => {
      const all = await getSessions();
      const updated = all.filter((session) => session.id !== id);
      if (all.some((session) => session.id === id && !session.end)) await stopTrackingToday();
      await saveSessions(updated);
      return true;
    });
    if (!saved) return;
    await refresh();
    await showToast(Toast.Style.Success, "Session deleted");
  };

  const addSessionAction = (
    <Action.Push
      title="Add Session"
      icon={Icon.Plus}
      target={<SessionForm title="Add Session" onSave={addSession} />}
    />
  );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter sessions">
      {groups.map((group) => (
        <List.Section
          key={group.key}
          title={formatDayLabel(group.date)}
          subtitle={`${group.sessions.length} session(s)${group.leave ? " | " + group.leave : ""}`}
        >
          {group.leave ? (
            <List.Item
              key={`${group.key}-leave`}
              icon={Icon.Calendar}
              title={group.leave}
              actions={
                <ActionPanel>
                  <Action
                    title="Clear Day Type"
                    icon={Icon.Circle}
                    onAction={async () => {
                      try {
                        await setLeave(group.key);
                      } catch (error) {
                        await showFailureToast(error, { title: "Could not clear day type" });
                        return;
                      }
                      await refresh();
                    }}
                  />
                  <LeaveActions date={group.key} current={group.leave} refresh={refresh} />
                  {addSessionAction}
                </ActionPanel>
              }
            />
          ) : null}
          {group.sessions.map((session) => {
            const totals = getWorkAndBreak(session);
            const title = `${formatTime(session.start)} - ${session.end ? formatTime(session.end) : "Open"}`;
            const subtitle = `Net ${msToClock(totals.net)} | Breaks ${msToClock(totals.breaks)}`;
            return (
              <List.Item
                key={session.id}
                icon={Icon.Clock}
                title={title}
                subtitle={subtitle}
                accessories={session.automatic ? [{ text: "Automatic" }] : []}
                actions={
                  <ActionPanel>
                    <Action.Push
                      title="Edit Session"
                      icon={Icon.Pencil}
                      target={
                        <SessionForm
                          title="Edit Session"
                          initial={session}
                          onSave={(values) => updateSession(session, values)}
                        />
                      }
                    />
                    <Action.Push
                      title="Manage Pauses"
                      icon={Icon.Pause}
                      target={<PauseList sessionId={session.id} onRefresh={refresh} />}
                    />
                    {addSessionAction}
                    <LeaveActions date={group.key} current={group.leave} refresh={refresh} />
                    <Action
                      title="Delete Session"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      onAction={() => deleteSession(session.id)}
                    />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      ))}
      <List.EmptyView
        title="No sessions yet"
        icon={Icon.Clock}
        actions={<ActionPanel>{addSessionAction}</ActionPanel>}
      />
    </List>
  );
}

function dayFromKey(key: string) {
  return new Date(`${key}T00:00:00`);
}

function SessionForm({
  title,
  initial,
  onSave,
}: {
  title: string;
  initial?: Session;
  onSave: (values: SessionFormValues) => Promise<boolean>;
}) {
  const { pop } = useNavigation();
  const [start, setStart] = useState<Date>(initial ? new Date(initial.start) : new Date());
  const [hasEnd, setHasEnd] = useState(!!initial?.end);
  const [end, setEnd] = useState<Date>(initial?.end ? new Date(initial.end) : new Date());

  const handleSubmit = async () => {
    if (hasEnd && end.getTime() < start.getTime()) {
      await showToast(Toast.Style.Failure, "End time must be after start time");
      return;
    }
    if (isOpenWithFutureStart(start, hasEnd ? end : null)) {
      await showToast(
        Toast.Style.Failure,
        "An open session can't start in the future",
        "Set an end time or pick an earlier start",
      );
      return;
    }
    if (isClosedWithFutureEnd(hasEnd ? end : null)) {
      await showToast(Toast.Style.Failure, "A session can't end in the future", "Leave it open or pick an earlier end");
      return;
    }
    const success = await onSave({ start, end: hasEnd ? end : undefined });
    if (success) pop();
  };

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Session" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title={title} text="Adjust the session start and end times." />
      <Form.DatePicker
        id="start"
        title="Start"
        type={Form.DatePicker.Type.DateTime}
        value={start}
        onChange={(value) => value && setStart(value)}
      />
      <Form.Checkbox id="hasEnd" label="Has End" value={hasEnd} onChange={setHasEnd} />
      {hasEnd ? (
        <Form.DatePicker
          id="end"
          title="End"
          type={Form.DatePicker.Type.DateTime}
          value={end}
          onChange={(value) => value && setEnd(value)}
        />
      ) : null}
    </Form>
  );
}

function PauseList({ sessionId, onRefresh }: { sessionId: string; onRefresh: () => Promise<void> }) {
  const { data: sessions, error, isLoading, revalidate } = usePromise(getSessions);
  const now = useNow();
  if (error || !sessions) return <HistoryLoadState records="pauses" isLoading={isLoading} retry={revalidate} />;
  const session = sessions.find((item) => item.id === sessionId);

  // Every edit is checked and applied against freshly loaded data, so a Pause started or ended
  // elsewhere (Toggle Pause, Status) or a Session changed meanwhile is never overwritten.
  const editPauses = async (edit: (target: Session) => Pause[] | string): Promise<boolean> => {
    const saved = await saveEdit(async ({ saveSessions }) => {
      const sessions = await getSessions();
      const target = sessions.find((s) => s.id === sessionId);
      if (!target) {
        await showToast(Toast.Style.Failure, "Session not found");
        return false;
      }
      const result = edit(target);
      if (typeof result === "string") {
        await showToast(Toast.Style.Failure, result);
        return false;
      }
      if (!target.end) {
        delete target.automatic;
        delete target.lastActivity;
      }
      target.pauses = result.sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
      await saveSessions(sessions);
      return true;
    });
    if (saved) await onRefresh();
    await revalidate();
    return saved;
  };

  const validatePause = (target: Session, values: PauseFormValues, excludeIndex?: number) => {
    const sessionEnd = target.end ? new Date(target.end) : null;
    const pauseEnd = values.end ?? null;
    if (!isPauseWithinSession(new Date(target.start), sessionEnd, values.start, pauseEnd)) {
      return "Pause must be within the session's time span";
    }
    if (hasOverlappingPause(target.pauses ?? [], values.start, pauseEnd, excludeIndex)) {
      return "Pause overlaps another pause";
    }
    return null;
  };

  const findPauseIndex = (target: Session, pause: Pause) =>
    (target.pauses ?? []).findIndex((p) => p.start === pause.start && p.end === pause.end);

  const toPause = (values: PauseFormValues): Pause => ({
    start: values.start.toISOString(),
    end: values.end?.toISOString(),
  });

  const addPause = async (values: PauseFormValues): Promise<boolean> => {
    const saved = await editPauses(
      (target) => validatePause(target, values) ?? [...(target.pauses ?? []), toPause(values)],
    );
    if (saved) await showToast(Toast.Style.Success, "Pause added");
    return saved;
  };

  const updatePause = async (original: Pause, values: PauseFormValues): Promise<boolean> => {
    const saved = await editPauses((target) => {
      const index = findPauseIndex(target, original);
      if (index < 0) return "Pause was changed elsewhere";
      const error = validatePause(target, values, index);
      if (error) return error;
      const next = [...(target.pauses ?? [])];
      next[index] = toPause(values);
      return next;
    });
    if (saved) await showToast(Toast.Style.Success, "Pause updated");
    return saved;
  };

  const deletePause = async (pause: Pause) => {
    const confirmed = await confirmAlert({
      title: "Delete pause?",
      message: "This will remove the pause entry.",
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    const saved = await editPauses((target) => {
      const index = findPauseIndex(target, pause);
      if (index < 0) return "Pause was changed elsewhere";
      return (target.pauses ?? []).filter((_, i) => i !== index);
    });
    if (saved) await showToast(Toast.Style.Success, "Pause deleted");
  };

  const pauses = session?.pauses ?? [];
  const nowIso = now.toISOString();

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter pauses">
      <List.Section title="Pauses" subtitle={`${pauses.length} pause(s)`}>
        {pauses.map((pause, index) => {
          const endIso = pause.end ?? nowIso;
          const duration = msBetween(pause.start, endIso);
          const title = `${formatTime(pause.start)} - ${pause.end ? formatTime(pause.end) : "Open"}`;
          const subtitle = `Duration ${msToClock(duration)}${pause.automatic ? " · Automatic" : ""}`;
          return (
            <List.Item
              key={`${pause.start}-${index}`}
              icon={Icon.Pause}
              title={title}
              subtitle={subtitle}
              accessories={[{ text: msToClock(duration) }]}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="Edit Pause"
                    icon={Icon.Pencil}
                    target={
                      <PauseForm title="Edit Pause" initial={pause} onSave={(values) => updatePause(pause, values)} />
                    }
                  />
                  <Action.Push
                    title="Add Pause"
                    icon={Icon.Plus}
                    target={<PauseForm title="Add Pause" onSave={addPause} />}
                  />
                  <Action
                    title="Delete Pause"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    onAction={() => deletePause(pause)}
                  />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
      <List.EmptyView
        title={session ? "No pauses" : "Session not found"}
        icon={Icon.Pause}
        actions={
          <ActionPanel>
            {session ? (
              <Action.Push
                title="Add Pause"
                icon={Icon.Plus}
                target={<PauseForm title="Add Pause" onSave={addPause} />}
              />
            ) : null}
          </ActionPanel>
        }
      />
    </List>
  );
}

function PauseForm({
  title,
  initial,
  onSave,
}: {
  title: string;
  initial?: Pause;
  onSave: (values: PauseFormValues) => Promise<boolean>;
}) {
  const { pop } = useNavigation();
  const [start, setStart] = useState<Date>(initial ? new Date(initial.start) : new Date());
  const [hasEnd, setHasEnd] = useState(!!initial?.end);
  const [end, setEnd] = useState<Date>(initial?.end ? new Date(initial.end) : new Date());

  const handleSubmit = async () => {
    if (hasEnd && end.getTime() < start.getTime()) {
      await showToast(Toast.Style.Failure, "End time must be after start time");
      return;
    }
    if (isOpenWithFutureStart(start, hasEnd ? end : null)) {
      await showToast(
        Toast.Style.Failure,
        "An open pause can't start in the future",
        "Set an end time or pick an earlier start",
      );
      return;
    }
    const success = await onSave({ start, end: hasEnd ? end : undefined });
    if (success) pop();
  };

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Pause" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title={title} text="Adjust the pause start and end times." />
      <Form.DatePicker
        id="start"
        title="Start"
        type={Form.DatePicker.Type.DateTime}
        value={start}
        onChange={(value) => value && setStart(value)}
      />
      <Form.Checkbox id="hasEnd" label="Has End" value={hasEnd} onChange={setHasEnd} />
      {hasEnd ? (
        <Form.DatePicker
          id="end"
          title="End"
          type={Form.DatePicker.Type.DateTime}
          value={end}
          onChange={(value) => value && setEnd(value)}
        />
      ) : null}
    </Form>
  );
}
