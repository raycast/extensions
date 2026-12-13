import { Action, confirmAlert, Icon, LocalStorage, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useRef } from "react";
import { convertDates, DateFormat } from "../../api/dateMarkers";
import { TaskRoot } from "../../api/taskRoot";
import { convertAllDates, MarkdownTask } from "../../api/tasks.service";
import { TaskSettings } from "../../api/taskSettings";
import { runUndoable } from "./undoUi";

const FORMAT_NAMES: Record<DateFormat, string> = { emoji: "Emoji", dataview: "Dataview" };
// The Date Format the user was last offered a conversion for.
const OFFERED_KEY = "offeredDateFormat";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Asks, then rewrites every task's dates in the Date Format preference, as one undoable change. */
export async function convertAllTaskDates(root: TaskRoot, settings: TaskSettings, reload: () => Promise<void>) {
  const format = settings.dateFormat;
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
    message: `This rewrites dates in ${plural(found.notes, "note")}. You can undo it from this list.`,
    primaryAction: { title: "Convert" },
  });
  if (!confirmed) return;
  const ok = await runUndoable({
    work: async () => {
      await convertAllDates(root.path, format, settings.excludedFolders);
    },
    success: `Converted dates to ${name}`,
    message: plural(found.tasks, "task"),
    reload,
  });
  if (ok) await reload();
}

export function ConvertDatesAction(props: { root: TaskRoot; settings: TaskSettings; reload: () => Promise<void> }) {
  return (
    <Action
      title={`Convert All Dates to ${FORMAT_NAMES[props.settings.dateFormat]}`}
      icon={Icon.Calendar}
      onAction={() => convertAllTaskDates(props.root, props.settings, props.reload)}
    />
  );
}

/**
 * After the Date Format preference changes, offers once to convert tasks still in the other format.
 * Raycast has no hook for a preference change, so this compares against the format last offered.
 */
export function useDateFormatOffer(data: {
  root?: TaskRoot;
  settings: TaskSettings;
  tasks: MarkdownTask[];
  loading: boolean;
  reload: () => Promise<void>;
}) {
  const done = useRef(false);
  const { root, settings, tasks, loading, reload } = data;
  useEffect(() => {
    if (done.current || loading || !root) return;
    done.current = true;
    const format = settings.dateFormat;
    (async () => {
      const offered = await LocalStorage.getItem<string>(OFFERED_KEY);
      if (offered === format) return;
      await LocalStorage.setItem(OFFERED_KEY, format);
      // Emoji is the default: on first run there was no switch to offer for.
      if (offered === undefined && format === "emoji") return;
      const other = tasks.filter((t) => convertDates(t.raw, format) !== t.raw).length;
      if (!other) return;
      await showToast({
        style: Toast.Style.Success,
        title: `${plural(other, "task")} use${other === 1 ? "s" : ""} the other date format`,
        message: `Date Format is set to ${FORMAT_NAMES[format]}`,
        primaryAction: {
          title: `Convert to ${FORMAT_NAMES[format]}`,
          onAction: (toast) => {
            toast.hide();
            convertAllTaskDates(root, settings, reload);
          },
        },
      });
    })();
  }, [loading, root]);
}
