import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Icon,
  Keyboard,
  List,
} from "@raycast/api";
import { useEffect, useState } from "react";
import {
  completeSubtask,
  convertSubtaskToTask,
  deleteSubtask,
  getActiveTimers,
  getTask,
  startTimer,
  stopTimer,
  uncompleteSubtask,
  withActiveTimers,
} from "../lib/sunsama-client";
import { AuthRequiredError, reportError, runWithToast } from "../lib/errors";
import { shownSession } from "../lib/mcp";
import { elapsedSeconds, formatElapsed } from "../lib/time";
import { xShortcut } from "../lib/shortcuts";
import { Subtask, Task } from "../lib/types";
import { EditSubtaskForm } from "./edit-subtask-form";
import { AddSubtasksForm } from "./add-subtasks-form";
import { SetTimeForm } from "./set-time-form";
import { TrackTimeForm } from "./track-time-form";
import { useAccountPromise } from "../lib/use-account-promise";

interface Props {
  task: Task;
  /** Refresh the parent list when subtasks change. */
  onChanged: () => void;
}

function accessories(subtask: Subtask, now: number): List.Item.Accessory[] {
  const items: List.Item.Accessory[] = [];
  if (subtask.isRunning) {
    items.push({
      tag: {
        value: subtask.timerStart
          ? formatElapsed(elapsedSeconds(subtask.timerStart, now))
          : "running",
        color: Color.Green,
      },
      icon: { source: Icon.Stopwatch, tintColor: Color.Green },
      tooltip: "Timer running",
    });
  }
  if (typeof subtask.timeEstimate === "number" && subtask.timeEstimate > 0) {
    items.push({ icon: Icon.Clock, text: `${subtask.timeEstimate}m` });
  }
  return items;
}

export function SubtasksList({ task, onChanged }: Props) {
  const { data, isLoading, error, revalidate } = useAccountPromise(
    (id: string) => getTask(id),
    [task.id],
    {
      initialData: task,
      onError: (error) => reportError(error, "Failed to load subtasks"),
    },
  );
  // Fetched separately so the subtask list isn't gated on it.
  const { data: timers, revalidate: revalidateTimer } = useAccountPromise(
    getActiveTimers,
    [],
    { onError: () => undefined },
  );

  const current = withActiveTimers([data ?? task], timers ?? [])[0];
  // Signed out while this was open: they may not be the next account's. Until
  // the task loads under a new sign-in, all there is to show is the old one.
  const [openedIn] = useState(shownSession);
  const signedOut =
    error instanceof AuthRequiredError ||
    (shownSession() !== openedIn && (!data || data === task));
  const subtasks = signedOut ? [] : current.subtasks;

  const [now, setNow] = useState(() => Date.now());
  const hasRunningTimer = subtasks.some((s) => s.timerStart);
  useEffect(() => {
    if (!hasRunningTimer) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hasRunningTimer]);

  function refresh() {
    revalidate();
    revalidateTimer();
    onChanged();
  }

  /** Run a mutation behind a toast and refresh both views when it succeeds. */
  async function run(
    labels: { pending: string; success: string; failure: string },
    action: () => Promise<unknown>,
  ) {
    if (await runWithToast(labels, action)) refresh();
  }

  async function onToggle(subtask: Subtask) {
    await run(
      {
        pending: subtask.completed ? "Marking incomplete…" : "Completing…",
        success: subtask.completed ? "Marked incomplete" : "Subtask completed",
        failure: "Failed to update subtask",
      },
      () =>
        subtask.completed
          ? uncompleteSubtask(task.id, subtask.id)
          : completeSubtask(task.id, subtask.id),
    );
  }

  async function onStartTimer(subtask: Subtask) {
    await run(
      {
        pending: "Starting timer…",
        success: "Timer started",
        failure: "Failed to start timer",
      },
      () => startTimer(task.id, subtask.id),
    );
  }

  async function onStopTimer(subtask: Subtask) {
    await run(
      {
        pending: "Stopping timer…",
        success: "Timer stopped",
        failure: "Failed to stop timer",
      },
      () => stopTimer(task.id, subtask.id),
    );
  }

  async function onConvert(subtask: Subtask) {
    await run(
      {
        pending: "Converting…",
        success: "Converted to a task",
        failure: "Failed to convert subtask",
      },
      () => convertSubtaskToTask(task.id, subtask.id),
    );
  }

  async function onDelete(subtask: Subtask) {
    const confirmed = await confirmAlert({
      title: "Delete subtask?",
      message: subtask.title,
      icon: { source: Icon.Trash, tintColor: Color.Red },
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;

    await run(
      {
        pending: "Deleting…",
        success: "Subtask deleted",
        failure: "Failed to delete subtask",
      },
      () => deleteSubtask(task.id, subtask.id),
    );
  }

  const doneCount = subtasks.filter((s) => s.completed).length;

  return (
    <List
      isLoading={isLoading}
      navigationTitle={current.title}
      searchBarPlaceholder={`${doneCount}/${subtasks.length} subtasks complete`}
    >
      <List.EmptyView
        icon={Icon.PlusCircle}
        title="No subtasks"
        description="Add one to break this task into steps."
        actions={
          <ActionPanel>
            <Action.Push
              title="Add Subtasks"
              icon={Icon.PlusCircle}
              shortcut={Keyboard.Shortcut.Common.New}
              target={<AddSubtasksForm task={current} onSaved={refresh} />}
            />
          </ActionPanel>
        }
      />
      {subtasks.map((subtask) => (
        <List.Item
          key={subtask.id}
          icon={
            subtask.isRunning
              ? { source: Icon.Stopwatch, tintColor: Color.Green }
              : subtask.completed
                ? { source: Icon.CheckCircle, tintColor: Color.Green }
                : { source: Icon.Circle, tintColor: Color.SecondaryText }
          }
          title={subtask.title}
          accessories={accessories(subtask, now)}
          actions={
            <ActionPanel>
              <ActionPanel.Section>
                {subtask.isRunning ? (
                  <Action
                    title="Stop Timer"
                    icon={Icon.Stop}
                    onAction={() => onStopTimer(subtask)}
                  />
                ) : (
                  <Action
                    title="Start Timer"
                    icon={Icon.Stopwatch}
                    onAction={() => onStartTimer(subtask)}
                  />
                )}
                <Action
                  title={
                    subtask.completed
                      ? "Mark as Incomplete"
                      : "Mark as Completed"
                  }
                  icon={subtask.completed ? Icon.Circle : Icon.Check}
                  // Second in the section, so Raycast gives it ⌘↩ itself;
                  // setting that shortcut explicitly is stripped as reserved.
                  onAction={() => onToggle(subtask)}
                />
              </ActionPanel.Section>
              <ActionPanel.Section>
                <Action.Push
                  title="Edit Subtask"
                  icon={Icon.Pencil}
                  shortcut={Keyboard.Shortcut.Common.Edit}
                  target={
                    <EditSubtaskForm
                      taskId={task.id}
                      subtask={subtask}
                      onSaved={refresh}
                    />
                  }
                />
                <Action.Push
                  title="Add Subtasks"
                  icon={Icon.PlusCircle}
                  shortcut={Keyboard.Shortcut.Common.New}
                  target={<AddSubtasksForm task={current} onSaved={refresh} />}
                />
                <Action.Push
                  title="Set Planned Time"
                  icon={Icon.Clock}
                  shortcut={xShortcut("p", "shift")}
                  target={
                    <SetTimeForm
                      taskId={task.id}
                      subtaskId={subtask.id}
                      title={subtask.title}
                      currentMinutes={subtask.timeEstimate ?? 0}
                      onSaved={refresh}
                    />
                  }
                />
                <Action.Push
                  title="Add Tracked Time"
                  icon={Icon.Stopwatch}
                  shortcut={xShortcut("t", "shift")}
                  target={
                    <TrackTimeForm
                      task={current}
                      subtaskId={subtask.id}
                      onSaved={refresh}
                    />
                  }
                />
                <Action
                  title="Convert to Task"
                  icon={Icon.ArrowUpCircle}
                  onAction={() => onConvert(subtask)}
                />
                <Action
                  title="Delete Subtask"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => onDelete(subtask)}
                />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
