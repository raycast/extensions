import { confirmAlert, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { DateFormat } from "../../api/dateMarkers";
import { TaskRoot } from "../../api/taskRoot";
import { convertAllDates } from "../../api/tasks.service";
import { TaskSettings } from "../../api/taskSettings";
import { runUndoable } from "./undoUi";

export const FORMAT_NAMES: Record<DateFormat, string> = { emoji: "Emoji", dataview: "Inline Fields" };

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Rewrites every task's dates in `format` as one undoable change. */
export function runConversion(
  root: TaskRoot,
  settings: TaskSettings,
  format: DateFormat,
  tasks: number,
  reload: () => Promise<void>
): Promise<boolean> {
  return runUndoable({
    work: async () => {
      await convertAllDates(root.path, format, settings.excludedFolders);
    },
    success: `Converted dates to ${FORMAT_NAMES[format]}`,
    message: plural(tasks, "task"),
    reload,
  });
}

/** Counts the tasks to convert, asks, then converts. */
export async function convertAllTaskDates(
  root: TaskRoot,
  settings: TaskSettings,
  reload: () => Promise<void>,
  format: DateFormat = settings.dateFormat
): Promise<void> {
  const name = FORMAT_NAMES[format];
  let found: { tasks: number; notes: number };
  try {
    found = await convertAllDates(root.path, format, settings.excludedFolders, true);
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't read tasks" });
    return;
  }
  if (!found.tasks) {
    await showToast({ style: Toast.Style.Success, title: `All dates already use the ${name} format` });
    return;
  }
  const confirmed = await confirmAlert({
    title: `Convert ${plural(found.tasks, "task")} to ${name} dates?`,
    message: `This rewrites dates in ${plural(found.notes, "note")}. You can undo it.`,
    primaryAction: { title: "Convert" },
  });
  if (confirmed && (await runConversion(root, settings, format, found.tasks, reload))) await reload();
}
