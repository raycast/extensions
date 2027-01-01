import type { Task, TaskPatchInput } from "../api/types";
import { changedText } from "./e2ee";

type TaskEdits = Required<
  Pick<
    TaskPatchInput,
    | "title"
    | "description"
    | "priority"
    | "due"
    | "deadline"
    | "start"
    | "start_time"
    | "evening"
    | "day_part"
    | "energy"
    | "sector"
    | "estimate_minutes"
    | "recurrence"
    | "labels"
    | "billable"
  >
>;

// body_version covers only the description. Compare with the values the
// editor opened with so a refresh cannot turn another device's changes into
// local edits. Null, missing fields and form defaults often mean the same thing.
export function taskEditPatch(original: Task, edit: TaskEdits): TaskPatchInput {
  const patch: TaskPatchInput = changedText(
    original,
    edit.title,
    edit.description,
  );
  if (edit.priority !== (original.priority ?? 4))
    patch.priority = edit.priority;
  if (
    edit.due?.date !== original.due?.date ||
    (edit.due?.time || null) !== (original.due?.time || null)
  ) {
    patch.due = edit.due;
  }
  if (edit.deadline !== (original.deadline || null))
    patch.deadline = edit.deadline;
  if (edit.start !== (original.start || null)) {
    patch.start = edit.start;
    if (!edit.start || edit.start === "someday") patch.start_time = null;
  }
  if (
    edit.start &&
    edit.start !== "someday" &&
    edit.start_time !== (original.start_time || null)
  ) {
    patch.start_time = edit.start_time;
  }
  if (
    edit.evening !== Boolean(original.evening) ||
    edit.day_part !== (original.evening ? null : original.day_part || null)
  ) {
    patch.evening = edit.evening;
    patch.day_part = edit.day_part;
  }
  if (edit.energy !== (original.energy || null)) patch.energy = edit.energy;
  if (edit.sector !== (original.sector || null)) patch.sector = edit.sector;
  if (edit.estimate_minutes !== (original.estimate_minutes || null)) {
    patch.estimate_minutes = edit.estimate_minutes;
  }
  if (edit.recurrence !== (original.recurrence?.trim() || null))
    patch.recurrence = edit.recurrence;
  const labels = new Set(original.labels);
  if (
    edit.labels.length !== labels.size ||
    edit.labels.some((id) => !labels.has(id))
  ) {
    patch.labels = edit.labels;
  }
  if (edit.billable !== Boolean(original.billable))
    patch.billable = edit.billable;
  return patch;
}
