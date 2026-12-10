import { LaunchProps, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import { createTask, NewTask } from "./api";
import { addDays, dateOnlyDue, localDayKey } from "./dates";
import { parseQuickAdd } from "./quick-add-parse";

export default async function Command(props: LaunchProps<{ arguments: Arguments.QuickAdd }>) {
  const parsed = parseQuickAdd(props.arguments.title);
  if (!parsed.title) {
    await showFailureToast("Add some words besides tags, priority and date", { title: "Task title is empty" });
    return;
  }
  const task: NewTask = { id: randomUUID(), title: parsed.title, status: "TODO" };
  if (parsed.tags.length) task.tags = parsed.tags;
  if (parsed.priority) task.priority = parsed.priority;
  if (parsed.dueInDays !== undefined) {
    task.due_date = dateOnlyDue(addDays(localDayKey(new Date()), parsed.dueInDays));
    task.due_date_has_time = false;
  }
  try {
    await createTask(task);
    await showHUD(`Added: ${parsed.title}`);
  } catch (e) {
    await showFailureToast(e, { title: "Could not add task" });
  }
}
