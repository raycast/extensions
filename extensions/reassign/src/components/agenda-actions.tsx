import { Action, ActionPanel, Alert, confirmAlert, Icon, Keyboard, showToast, Toast } from "@raycast/api";
import { signOut } from "../lib/oauth";
import { crossShortcut } from "../lib/shortcuts";
import type { MutatePromise } from "@raycast/utils";
import type { ReactNode } from "react";
import { useRef, useState } from "react";
import { ApiError, ApiResult, writeEvents, WriteOp } from "../lib/api";
import { batchFailure, BatchReceipt, receiptGroupNote, receiptNotice, rowError } from "../lib/envelope";
import { applyUndoToast, failToast } from "../lib/feedback";
import { datePart } from "../lib/format";
import { openCommand } from "../lib/launch";
import {
  isGroupEvent,
  isRecurring,
  isReflected,
  splitOccurrenceId,
  ActivityType,
  allDaySpanOf,
  Area,
  canDeleteTask,
  eventMeeting,
  ScheduleEvent,
  ScheduleResponse,
} from "../lib/schedule-model";
import { WEB_BASE, webDayUrl } from "../lib/wire";
import { sourceLabel } from "./agenda-item";
import { AskPreview } from "./ask-preview";
import { CopiesForm } from "./copies-form";
import { EditForm } from "./edit-form";
import { FeedbackForm } from "./feedback-form";
import { MoveForm } from "./move-form";

/** The day-view cache shape. Other views pass their own cache type to the hook. */
export type ScheduleData = ApiResult<ScheduleResponse> | undefined;
export type OptimisticForOps<T> = (ops: WriteOp[]) => ((data: T) => T) | undefined;

interface AgendaMutationOptions<T> {
  revalidate: () => void | Promise<unknown>;
  // When set, the list updates instantly (via `mutate`) and rolls back on error.
  // Without it, the list revalidates after the call.
  optimistic?: { mutate: MutatePromise<T>; forOps: OptimisticForOps<T> };
}

/** List-level mutation + undo state shared by the agenda commands. */
export function useAgendaMutations<T = ScheduleData>(options: AgendaMutationOptions<T>) {
  const { revalidate, optimistic } = options;
  const [lastUndoToken, setLastUndoToken] = useState<string | null>(null);

  const lastUndoAction = useRef<{ token: string; run: () => Promise<void> } | null>(null);

  function attachUndo(toast: Toast, token: string): void {
    setLastUndoToken(token);
    // An older toast must not discard a more recent mutation's undo.
    const forget = () => {
      setLastUndoToken((current) => (current === token ? null : current));
      if (lastUndoAction.current?.token === token) lastUndoAction.current = null;
    };
    const run = applyUndoToast(toast, token, {
      onUndone: async () => {
        forget();
        await revalidate();
      },
      onSpent: forget,
    });
    lastUndoAction.current = { token, run };
  }

  async function apply(loading: string, success: string, ops: WriteOp[]): Promise<boolean> {
    const toast = await showToast({ style: Toast.Style.Animated, title: loading });
    try {
      let receipt: BatchReceipt;
      if (optimistic) {
        // Show the change now; `rollbackOnError` restores it if the call fails.
        receipt = await optimistic.mutate(callBatch(ops), {
          optimisticUpdate: optimistic.forOps(ops),
          rollbackOnError: true,
          shouldRevalidateAfter: true,
        });
      } else {
        receipt = await callBatch(ops);
        revalidate();
      }
      toast.style = Toast.Style.Success;
      toast.title = success;
      const notice = receiptNotice(receipt) ?? receiptGroupNote(receipt);
      if (notice) toast.message = notice;
      const token = receipt.undoToken ?? null;
      if (token) {
        attachUndo(toast, token);
      }
      return true;
    } catch (error) {
      if (isApiError(error)) failToast(toast, error);
      else {
        toast.style = Toast.Style.Failure;
        toast.title = "Something went wrong";
      }
      if (!optimistic) revalidate();
      return false;
    }
  }

  async function runUndo(): Promise<void> {
    await lastUndoAction.current?.run();
  }

  return { mutate: apply, lastUndoToken, runUndo };
}

/** Run a batch, throwing the refusal so `mutate` can roll back. */
async function callBatch(ops: WriteOp[]): Promise<BatchReceipt> {
  const result = await writeEvents(ops);
  if (!result.ok) throw result;
  // A 2xx can still carry a rejected row. It is a failure only when no write
  // landed. The contract marks a failed read-back of a landed row as `internal`,
  // and a receipt with an `undoToken` or an `ok` row represents a landed write.
  const failed = batchFailure(result.data);
  if (failed) {
    const landed =
      !!result.data.undoToken ||
      !!result.data.results?.some((row) => row.status === "ok" || row.error?.code === "internal");
    if (!landed) throw rowError(failed);
  }
  return result.data;
}

function isApiError(error: unknown): error is ApiError {
  return typeof error === "object" && error !== null && (error as ApiError).ok === false;
}

/** The detail-toggle + refresh pair shared by every agenda command's Navigate section. */
export function AgendaNavActions(props: { showingDetail: boolean; onToggleDetail: () => void; onRefresh: () => void }) {
  return (
    <>
      <Action
        title={props.showingDetail ? "Hide Details" : "Show Details"}
        icon={props.showingDetail ? Icon.EyeDisabled : Icon.Eye}
        shortcut={crossShortcut({ modifiers: ["cmd"], key: "i" })}
        onAction={props.onToggleDetail}
      />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={props.onRefresh}
      />
      <Action
        title="Log out"
        icon={Icon.Logout}
        style={Action.Style.Destructive}
        onAction={async () => {
          const ok = await confirmAlert({
            title: "Log out of Reassign?",
            message: "You will need to sign in again to use the extension.",
            primaryAction: { title: "Log Out", style: Alert.ActionStyle.Destructive },
          });
          if (ok) {
            await signOut();
            props.onRefresh();
          }
        }}
      />
    </>
  );
}

/**
 * The day that the server checks for a reflect: the original date of an
 * occurrence id, else the date part of the start.
 */
export function reflectDay(event: Pick<ScheduleEvent, "id" | "start">): string {
  return splitOccurrenceId(event.id)?.date ?? datePart(event.start);
}

/**
 * The per-event action panel shared by `today` and `upcoming`. `nav` is the
 * command-specific navigation section (day step, detail toggle, refresh).
 * `todayIso` is the account day; the server refuses a reflect on it or later.
 */
export function AgendaActions(props: {
  event: ScheduleEvent;
  date: string;
  todayIso: string;
  areas: Area[];
  activityTypes: ActivityType[];
  mutate: (loading: string, success: string, ops: WriteOp[]) => Promise<boolean>;
  lastUndoToken: string | null;
  runUndo: () => Promise<void>;
  nav: ReactNode;
  /** Runs after a Break Down preview writes or undoes, so the Agenda list reads the day again. */
  onChanged?: () => void;
}) {
  const { event, date, todayIso, areas, activityTypes, mutate, lastUndoToken, runUndo, nav } = props;
  const editable = !event.readOnly;
  // A group takes no review mark: the server refuses a reflect on it (reassign#1969).
  const group = isGroupEvent(event);
  const reflectable = editable && !group && reflectDay(event) < todayIso;
  const meeting = eventMeeting(event);
  // The server locks the hours of a linked all-day event (422), and turns an
  // unlinked one into a timed block. So an all-day row has no Move and no Shift.
  const allDay = allDaySpanOf(event);
  const days = allDay?.days ?? 1;
  // A breakdown is about one timed block that the user can still change.
  // The server finds the block by its bare series id on the day of the block, so an
  // overnight block uses its start day. A series day gets the steps on that day only.
  const breakdownOccurrence = splitOccurrenceId(event.id);
  // A moved occurrence is not on its original day, so the server cannot find it there.
  const moved = breakdownOccurrence !== null && breakdownOccurrence.date !== datePart(event.start);
  const breakable = editable && !group && !allDay && !isReflected(event) && !moved;
  const breakdownRequest = {
    input: "",
    mode: "breakdown" as const,
    breakdown: {
      eventId: breakdownOccurrence?.seriesId ?? event.id,
      ...(breakdownOccurrence || isRecurring(event) ? { scope: "occurrence" as const } : {}),
    },
    date: reflectDay(event),
  };
  async function deleteBlock(): Promise<void> {
    // A delete removes every day of the event, not only the viewed day.
    if (days > 1) {
      const ok = await confirmAlert({
        title: `Delete all ${days} days?`,
        message: `“${event.name || "(untitled)"}” is one all-day activity on ${days} days. The delete removes every day.`,
        primaryAction: { title: `Delete all ${days} days`, style: Alert.ActionStyle.Destructive },
      });
      if (!ok) return;
    }
    // A group is only a layer, so its delete keeps the blocks inside it.
    const done = group
      ? "Deleted the group. Its activities stay."
      : days > 1
        ? `Deleted all ${days} days`
        : "Deleted the activity";
    await mutate("Deleting…", done, [{ op: "delete", id: event.id }]);
  }
  async function ungroup(): Promise<void> {
    // The group flag belongs to the whole series, so Ungroup on a group that repeats changes every day.
    const occurrence = splitOccurrenceId(event.id);
    if (isRecurring(event)) {
      const ok = await confirmAlert({
        title: "Ungroup every activity of the series?",
        message: `“${event.name || "(untitled)"}” repeats. Ungroup turns off the group on every day.`,
        primaryAction: { title: "Ungroup All" },
      });
      if (!ok) return;
    }
    await mutate("Ungrouping…", "Ungrouped the activity", [
      { op: "update", id: occurrence?.seriesId ?? event.id, isGroup: false },
    ]);
  }
  const taskApp = canDeleteTask(event) ? sourceLabel(event.source!) : null;
  async function deleteTask(app: string): Promise<void> {
    // Delete Activity only completes the task. This removes it from the app, so ask first.
    const ok = await confirmAlert({
      title: `Delete the task in ${app}?`,
      message: `Reassign deletes “${event.name || "(untitled)"}” here and in ${app}. Undo works until the delete reaches ${app}.`,
      primaryAction: { title: "Delete Task", style: Alert.ActionStyle.Destructive },
    });
    if (!ok) return;
    // The server moves a Linear issue to the Linear trash, and deletes the other tasks.
    const done = event.source === "linear" ? "Moved the task to the Linear trash" : `Deleted the task in ${app}`;
    await mutate("Deleting…", done, [{ op: "delete", id: event.id, mode: "delete" }]);
  }
  return (
    <ActionPanel>
      <ActionPanel.Section>
        {meeting && (
          <Action.OpenInBrowser
            title={meeting.label ? `Join ${meeting.label}` : "Join Meeting"}
            icon={Icon.Video}
            shortcut={crossShortcut({ modifiers: ["cmd"], key: "j" })}
            url={meeting.url}
          />
        )}
        <Action.OpenInBrowser title="Open Activity in Reassign" url={webDayUrl(date, event.id)} />
        {reflectable && (
          <>
            <Action
              title="Check off Kept"
              icon={Icon.CheckCircle}
              // On Windows, ctrl+d is Common.Remove (Delete Activity), so the pair uses alt.
              shortcut={crossShortcut({ modifiers: ["cmd"], key: "d" }, { modifiers: ["alt"], key: "d" })}
              onAction={() =>
                mutate("Marking as kept…", "Marked as kept", [{ op: "reflect", id: event.id, status: "kept" }])
              }
            />
            <Action
              title="Check off Skipped"
              icon={Icon.XMarkCircle}
              shortcut={crossShortcut(
                { modifiers: ["cmd", "shift"], key: "d" },
                { modifiers: ["alt", "shift"], key: "d" },
              )}
              onAction={() =>
                mutate("Marking as skipped…", "Marked as skipped", [{ op: "reflect", id: event.id, status: "skipped" }])
              }
            />
          </>
        )}
      </ActionPanel.Section>
      {!editable && (
        <ActionPanel.Section title="Adjust">
          {/* A read-only event keeps its home and fields, but its copies are the user's (reassign#1843). */}
          <Action.Push
            title="Edit Copies…"
            icon={Icon.Pencil}
            shortcut={Keyboard.Shortcut.Common.Edit}
            target={<CopiesForm event={event} onSubmit={(op) => mutate("Saving…", "Saved the copies", [op])} />}
          />
        </ActionPanel.Section>
      )}
      {editable && (
        <ActionPanel.Section title="Adjust">
          <Action.Push
            title="Edit Details…"
            icon={Icon.Pencil}
            shortcut={Keyboard.Shortcut.Common.Edit}
            target={
              <EditForm
                event={event}
                areas={areas}
                activityTypes={activityTypes}
                onSubmit={(op) => mutate("Saving…", "Saved changes", [op])}
              />
            }
          />
          {group && <Action title="Ungroup" icon={Icon.Layers} onAction={ungroup} />}
          {/* A group has no home calendar, but it can block time on other calendars (reassign#2056). */}
          {group && (
            <Action.Push
              title="Edit Copies…"
              icon={Icon.Calendar}
              target={<CopiesForm event={event} onSubmit={(op) => mutate("Saving…", "Saved the copies", [op])} />}
            />
          )}
          {/* A move of a group span does not move its tasks, so a group row has no Move and no Shift. */}
          {!allDay && !group && (
            <>
              <Action.Push
                title="Move to Another Time…"
                icon={Icon.Clock}
                shortcut={crossShortcut({ modifiers: ["cmd"], key: "m" })}
                target={<MoveForm event={event} onMove={(op) => mutate("Moving…", "Moved the activity", [op])} />}
              />
              <Action
                title="Shift 15 Min Later"
                icon={Icon.ChevronDown}
                shortcut={Keyboard.Shortcut.Common.MoveDown}
                onAction={() =>
                  mutate("Shifting…", "Shifted 15 min later", [{ op: "shift", id: event.id, byMinutes: 15 }])
                }
              />
              <Action
                title="Shift 15 Min Earlier"
                icon={Icon.ChevronUp}
                shortcut={Keyboard.Shortcut.Common.MoveUp}
                onAction={() =>
                  mutate("Shifting…", "Shifted 15 min earlier", [{ op: "shift", id: event.id, byMinutes: -15 }])
                }
              />
            </>
          )}
          {breakable && (
            <Action.Push
              title="Break Down with AI…"
              icon={Icon.Stars}
              target={
                <AskPreview
                  request={breakdownRequest}
                  onChanged={props.onChanged}
                  backSteps={1}
                  navigationTitle="Break Down with AI"
                />
              }
            />
          )}
          <Action
            title={group ? "Delete Group" : days > 1 ? `Delete All ${days} Days` : "Delete Activity"}
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={deleteBlock}
          />
          {taskApp && (
            <Action
              title={`Delete Task in ${taskApp}`}
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              shortcut={Keyboard.Shortcut.Common.RemoveAll}
              onAction={() => deleteTask(taskApp)}
            />
          )}
        </ActionPanel.Section>
      )}
      <ActionPanel.Section>
        <Action
          title="Add Activity…"
          icon={Icon.Plus}
          shortcut={Keyboard.Shortcut.Common.New}
          onAction={() => openCommand("add", "Add Activity", { date })}
        />
        {lastUndoToken && (
          <Action
            title="Undo Last Change"
            icon={Icon.ArrowCounterClockwise}
            shortcut={crossShortcut({ modifiers: ["cmd"], key: "z" })}
            onAction={runUndo}
          />
        )}
        <Action.OpenInBrowser title="Open Reassign" url={WEB_BASE} />
        <Action.Push title="Send Feedback" icon={Icon.Envelope} target={<FeedbackForm />} />
      </ActionPanel.Section>
      {nav}
    </ActionPanel>
  );
}
