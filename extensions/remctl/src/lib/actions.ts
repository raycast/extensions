import { Alert, Color, confirmAlert, Icon, showToast, Toast } from "@raycast/api";
import { editArgs, opt, type ReminderFields } from "./argv";
import { dueLabel, toRemctlDue } from "./dates";
import { PRIORITY_TITLES } from "./format";
import { remctl, RemctlError } from "./remctl";
import { mutate, type Patch } from "./store";
import type { Priority, Reminder, ReminderList } from "./types";

const patchOne =
  (id: number, change: Partial<Reminder> | null): Patch =>
  (item) =>
    item.id === id ? (change === null ? null : { ...item, ...change }) : item;

type ToastTitles = { progress: string; success: string; failure?: string };

/** Show progress, then success or RemCTL's own error message. Resolves to undefined on failure. */
export async function withToast<T>(
  titles: ToastTitles,
  work: () => Promise<T>,
  undo?: () => Promise<unknown>,
): Promise<T | undefined> {
  try {
    return await runWithToast(titles, work, undo);
  } catch {
    return undefined;
  }
}

/** Like withToast, but rethrows after showing the failure, so a form can stay open with its input. */
export async function runWithToast<T>(
  titles: ToastTitles,
  work: () => Promise<T>,
  undo?: () => Promise<unknown>,
): Promise<T> {
  const toast = await showToast({ style: Toast.Style.Animated, title: titles.progress });
  try {
    const result = await work();
    toast.style = Toast.Style.Success;
    toast.title = titles.success;
    if (undo) {
      toast.primaryAction = {
        title: "Undo",
        shortcut: { modifiers: ["cmd"], key: "z" },
        onAction: (t) => {
          t.hide();
          undo();
        },
      };
    }
    return result;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = titles.failure ?? "RemCTL couldn't do that";
    toast.message = error instanceof Error ? error.message : String(error);
    throw error;
  }
}

/** Run `remctl edit` (plus `flag`/`unflag` when private features are off). */
export async function editReminder(id: number, fields: ReminderFields) {
  const { args, flagCommand } = editArgs(id, fields);
  let result: unknown;
  if (args) result = await remctl(args);
  if (flagCommand) await remctl(flagCommand);
  return result as { status?: string; id?: number; method?: string } | undefined;
}

export function setCompleted(reminder: Reminder, completed: boolean): Promise<unknown> {
  return withToast(
    {
      progress: completed ? "Completing…" : "Reopening…",
      success: completed ? `Completed “${reminder.title}”` : `Reopened “${reminder.title}”`,
    },
    // A repeating reminder advances instead of completing, so only hide it.
    () =>
      mutate(() => remctl([completed ? "done" : "undone", String(reminder.id)]), patchOne(reminder.id, { completed })),
    () => setCompleted(reminder, !completed),
  );
}

export function setFlagged(reminder: Reminder, flagged: boolean): Promise<unknown> {
  return withToast(
    { progress: flagged ? "Flagging…" : "Unflagging…", success: flagged ? "Flagged" : "Unflagged" },
    () => mutate(() => remctl([flagged ? "flag" : "unflag", String(reminder.id)]), patchOne(reminder.id, { flagged })),
    () => setFlagged(reminder, !flagged),
  );
}

export function setUrgent(reminder: Reminder, urgent: boolean): Promise<unknown> {
  return withToast(
    {
      progress: urgent ? "Marking urgent…" : "Clearing urgent…",
      success: urgent ? "Marked urgent" : "No longer urgent",
    },
    () => mutate(() => editReminder(reminder.id, { urgent }), patchOne(reminder.id, { urgent })),
    () => setUrgent(reminder, !urgent),
  );
}

export function setPriority(reminder: Reminder, priority: Priority): Promise<unknown> {
  const previous = reminder.priority;
  return withToast(
    { progress: "Setting priority…", success: `Priority: ${PRIORITY_TITLES[priority]}` },
    () => mutate(() => editReminder(reminder.id, { priority }), patchOne(reminder.id, { priority })),
    () => setPriority({ ...reminder, priority }, previous),
  );
}

/** Reschedule; `null` clears the due date. */
export function setDue(reminder: Reminder, date: Date | null, allDay: boolean) {
  const due = date ? toRemctlDue(date, allDay) : "clear";
  const local = date ? due.replace(" ", "T") + (allDay ? "T00:00:00" : ":00") : undefined;
  const label = date ? dueLabel({ ...reminder, dueDate: local, displayDate: undefined, allDay }) : undefined;
  return withToast({ progress: "Rescheduling…", success: label ? `Due ${label}` : "Due date removed" }, () =>
    mutate(
      () => editReminder(reminder.id, { due }),
      patchOne(reminder.id, { dueDate: local, displayDate: undefined, allDay }),
    ),
  );
}

export function moveToList(reminder: Reminder, list: ReminderList) {
  return withToast({ progress: `Moving to ${list.title}…`, success: `Moved to ${list.title}` }, () =>
    mutate(
      () => editReminder(reminder.id, { listId: list.id }),
      patchOne(reminder.id, { list: list.title, listId: list.id, section: undefined }),
    ),
  );
}

export function moveToSection(reminder: Reminder, section: { name: string; id?: string } | null) {
  return withToast(
    { progress: "Moving…", success: section ? `Moved to ${section.name}` : "Removed from section" },
    () =>
      mutate(
        () =>
          editReminder(
            reminder.id,
            section ? (section.id ? { sectionId: section.id } : { section: section.name }) : { noSection: true },
          ),
        patchOne(reminder.id, { section: section?.name }),
      ),
  );
}

export async function deleteReminder(reminder: Reminder, options: { confirm?: boolean } = {}) {
  if (
    options.confirm !== false &&
    !(await confirmAlert({
      title: `Delete “${reminder.title}”?`,
      message:
        reminder.subtaskCount > 0
          ? `Its ${reminder.subtaskCount} subtasks go too. You can recover them from Recently Deleted for 30 days.`
          : "You can recover it from Recently Deleted for 30 days.",
      icon: { source: Icon.Trash, tintColor: Color.Red },
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    }))
  ) {
    return;
  }
  return withToast({ progress: "Deleting…", success: `Deleted “${reminder.title}”` }, () =>
    mutate(() => remctl(["delete", String(reminder.id), "--force"]), patchOne(reminder.id, null)),
  );
}

/** `reminder-move`: reorder, nest, or un-nest. Private: Reminders stores order in ReminderKit. */
export function reorder(
  reminder: Reminder,
  placement: { before?: number; after?: number; first?: boolean; last?: boolean; parent?: number; topLevel?: boolean },
  success: string,
) {
  const args = [
    "reminder-move",
    String(reminder.id),
    ...opt("--before", placement.before),
    ...opt("--after", placement.after),
    ...(placement.first ? ["--first"] : []),
    ...(placement.last ? ["--last"] : []),
    ...opt("--parent", placement.parent),
    ...(placement.topLevel ? ["--top-level"] : []),
    "--private",
  ];
  return withToast({ progress: "Moving…", success }, () => mutate(() => remctl(args)));
}

/** Rejects on failure (after its toast), so the subtask form keeps what was typed. */
export function addSubtasks(parent: Reminder, titles: string[]) {
  return runWithToast(
    { progress: `Adding ${titles.length} subtasks…`, success: `Added ${titles.length} subtasks` },
    () =>
      mutate(
        () => editReminder(parent.id, { subtasks: titles }),
        patchOne(parent.id, { subtaskCount: parent.subtaskCount + titles.length }),
      ),
  );
}

export function errorMessage(error: unknown) {
  if (error instanceof RemctlError) return error.message;
  return error instanceof Error ? error.message : String(error);
}
